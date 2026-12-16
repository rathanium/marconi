import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase, notify } from './supabase'
import { iceServers } from './call'

/**
 * Conference calls for a group: every participant connects directly to every other
 * participant (a "mesh"). Fine for small groups (up to about 6 people).
 * Signaling runs over the private realtime channel "group:<id>", members only.
 */
type Sig =
  | { kind: 'ring'; callId: string; video: boolean; from: string }
  | { kind: 'join'; callId: string; from: string }
  | { kind: 'leave'; callId: string; from: string }
  | { kind: 'offer'; callId: string; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { kind: 'answer'; callId: string; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { kind: 'ice'; callId: string; from: string; to: string; candidate: RTCIceCandidateInit }

export type ConfState =
  | { status: 'idle' }
  | { status: 'incoming'; group: string; callId: string; video: boolean; from: string }
  | { status: 'in-call'; group: string; callId: string; video: boolean }

type Peer = { pc: RTCPeerConnection; stream: MediaStream; pending: RTCIceCandidateInit[] }

export class ConferenceManager {
  private me: string
  private channels = new Map<string, RealtimeChannel>()
  private peers = new Map<string, Peer>()
  private ringTimer: number | null = null
  private ringStop: number | null = null
  private incomingExpiry: number | null = null
  private ice: RTCIceServer[] | null = null
  state: ConfState = { status: 'idle' }
  local: MediaStream | null = null
  onChange: () => void = () => {}

  constructor(me: string) {
    this.me = me
  }

  /** Participants other than me, with their incoming media. */
  get participants() {
    return [...this.peers.entries()].map(([id, p]) => ({ id, stream: p.stream, connected: p.pc.connectionState === 'connected' }))
  }

  setGroups(ids: string[]) {
    for (const id of ids) {
      if (this.channels.has(id)) continue
      const ch = supabase.channel(`group:${id}`, { config: { private: true, broadcast: { self: false } } })
      ch.on('broadcast', { event: 'signal' }, ({ payload }) => this.handle(id, payload as Sig))
      ch.subscribe()
      this.channels.set(id, ch)
    }
  }

  dispose() {
    this.leave()
    for (const ch of this.channels.values()) supabase.removeChannel(ch)
    this.channels.clear()
  }

  private send(group: string, s: Sig) {
    this.channels.get(group)?.send({ type: 'broadcast', event: 'signal', payload: s })
  }

  private set(s: ConfState) {
    this.state = s
    this.onChange()
  }

  private async media(video: boolean) {
    this.local = await navigator.mediaDevices.getUserMedia({ audio: true, video })
    this.ice ??= await iceServers()
  }

  /** Start a conference call in a group: join it yourself and ring everyone else. */
  async start(group: string, video: boolean) {
    if (this.state.status !== 'idle') return
    const callId = crypto.randomUUID()
    try {
      await this.media(video)
    } catch {
      alert('Microphone/camera permission is needed to call.')
      return
    }
    this.set({ status: 'in-call', group, callId, video })
    const ring = () => this.send(group, { kind: 'ring', callId, video, from: this.me })
    ring()
    this.ringTimer = window.setInterval(ring, 3000)
    this.ringStop = window.setTimeout(() => this.stopRinging(), 45000)
    notify(undefined, 'call', 'Conference call', group)
  }

  async accept() {
    const s = this.state
    if (s.status !== 'incoming') return
    this.clearIncoming()
    try {
      await this.media(s.video)
    } catch {
      this.set({ status: 'idle' })
      alert('Microphone/camera permission is needed to join.')
      return
    }
    this.set({ status: 'in-call', group: s.group, callId: s.callId, video: s.video })
    this.send(s.group, { kind: 'join', callId: s.callId, from: this.me })
  }

  decline() {
    this.clearIncoming()
    this.set({ status: 'idle' })
  }

  leave() {
    const s = this.state
    if (s.status === 'in-call') this.send(s.group, { kind: 'leave', callId: s.callId, from: this.me })
    this.stopRinging()
    this.clearIncoming()
    for (const p of this.peers.values()) p.pc.close()
    this.peers.clear()
    this.local?.getTracks().forEach((t) => t.stop())
    this.local = null
    this.set({ status: 'idle' })
  }

  toggleMute(): boolean {
    const t = this.local?.getAudioTracks()[0]
    if (!t) return false
    t.enabled = !t.enabled
    return !t.enabled
  }

  toggleCamera(): boolean {
    const t = this.local?.getVideoTracks()[0]
    if (!t) return false
    t.enabled = !t.enabled
    return !t.enabled
  }

  private stopRinging() {
    if (this.ringTimer) clearInterval(this.ringTimer)
    if (this.ringStop) clearTimeout(this.ringStop)
    this.ringTimer = this.ringStop = null
  }

  private clearIncoming() {
    if (this.incomingExpiry) clearTimeout(this.incomingExpiry)
    this.incomingExpiry = null
  }

  private peer(group: string, callId: string, id: string) {
    let p = this.peers.get(id)
    if (p) return p
    const pc = new RTCPeerConnection({ iceServers: this.ice ?? [] })
    p = { pc, stream: new MediaStream(), pending: [] }
    this.peers.set(id, p)
    this.local?.getTracks().forEach((t) => pc.addTrack(t, this.local!))
    pc.ontrack = (e) => {
      e.streams[0]?.getTracks().forEach((t) => p!.stream.addTrack(t))
      this.onChange()
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send(group, { kind: 'ice', callId, from: this.me, to: id, candidate: e.candidate.toJSON() })
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.drop(id)
      this.onChange()
    }
    return p
  }

  private drop(id: string) {
    const p = this.peers.get(id)
    if (!p) return
    p.pc.close()
    this.peers.delete(id)
    this.onChange()
  }

  private async handle(group: string, sig: Sig) {
    const s = this.state
    if (sig.kind === 'ring') {
      if (s.status === 'idle') this.set({ status: 'incoming', group, callId: sig.callId, video: sig.video, from: sig.from })
      if (this.state.status === 'incoming' && this.state.callId === sig.callId) {
        this.clearIncoming()
        this.incomingExpiry = window.setTimeout(() => this.state.status === 'incoming' && this.set({ status: 'idle' }), 9000)
      }
      return
    }
    if (s.status !== 'in-call' || s.group !== group || s.callId !== sig.callId) return
    if ('to' in sig && sig.to !== this.me) return
    switch (sig.kind) {
      case 'join': {
        // Someone new arrived: the people already in the call send them an offer.
        this.stopRinging()
        const p = this.peer(group, s.callId, sig.from)
        const offer = await p.pc.createOffer()
        await p.pc.setLocalDescription(offer)
        this.send(group, { kind: 'offer', callId: s.callId, from: this.me, to: sig.from, sdp: offer })
        return
      }
      case 'offer': {
        const p = this.peer(group, s.callId, sig.from)
        await p.pc.setRemoteDescription(sig.sdp)
        for (const c of p.pending.splice(0)) await p.pc.addIceCandidate(c).catch(() => {})
        const answer = await p.pc.createAnswer()
        await p.pc.setLocalDescription(answer)
        this.send(group, { kind: 'answer', callId: s.callId, from: this.me, to: sig.from, sdp: answer })
        return
      }
      case 'answer': {
        const p = this.peers.get(sig.from)
        if (!p) return
        await p.pc.setRemoteDescription(sig.sdp)
        for (const c of p.pending.splice(0)) await p.pc.addIceCandidate(c).catch(() => {})
        return
      }
      case 'ice': {
        const p = this.peers.get(sig.from) ?? this.peer(group, s.callId, sig.from)
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(sig.candidate).catch(() => {})
        else p.pending.push(sig.candidate)
        return
      }
      case 'leave':
        this.drop(sig.from)
        return
    }
  }
}
