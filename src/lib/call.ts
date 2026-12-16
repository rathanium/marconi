import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase, notify } from './supabase'

/** One private realtime channel per friend pair, e.g. pair:<smallerId>:<largerId>. */
export function pairTopic(a: string, b: string) {
  return a < b ? `pair:${a}:${b}` : `pair:${b}:${a}`
}

export type Signal =
  | { kind: 'ring'; callId: string; video: boolean; from: string }
  | { kind: 'accept'; callId: string; from: string }
  | { kind: 'decline'; callId: string; from: string }
  | { kind: 'offer'; callId: string; sdp: RTCSessionDescriptionInit; from: string }
  | { kind: 'answer'; callId: string; sdp: RTCSessionDescriptionInit; from: string }
  | { kind: 'ice'; callId: string; candidate: RTCIceCandidateInit; from: string }
  | { kind: 'hangup'; callId: string; from: string }

export type CallState =
  | { status: 'idle' }
  | { status: 'outgoing'; peer: string; video: boolean; callId: string }
  | { status: 'incoming'; peer: string; video: boolean; callId: string }
  | { status: 'connecting' | 'connected'; peer: string; video: boolean; callId: string }

const FALLBACK_ICE: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]

export async function iceServers(): Promise<RTCIceServer[]> {
  try {
    const { data, error } = await supabase.functions.invoke('turn')
    if (!error && data?.iceServers) return data.iceServers
  } catch {
    /* fall through */
  }
  return FALLBACK_ICE
}

/**
 * Manages signaling channels for every friend and at most one active call.
 * Callers keep re-sending "ring" until the friend accepts, so a friend who opens
 * the app from a push alert a few seconds later still catches the call.
 */
export class CallManager {
  private me: string
  private channels = new Map<string, RealtimeChannel>()
  private pc: RTCPeerConnection | null = null
  private ringTimer: number | null = null
  private ringTimeout: number | null = null
  private incomingExpiry: number | null = null
  private pendingIce: RTCIceCandidateInit[] = []
  private answered = false
  state: CallState = { status: 'idle' }
  local: MediaStream | null = null
  remote: MediaStream | null = null
  onChange: () => void = () => {}

  constructor(me: string) {
    this.me = me
  }

  setFriends(ids: string[]) {
    for (const id of ids) {
      if (this.channels.has(id)) continue
      const ch = supabase.channel(pairTopic(this.me, id), { config: { private: true, broadcast: { self: false } } })
      ch.on('broadcast', { event: 'signal' }, ({ payload }) => this.handle(payload as Signal))
      ch.subscribe()
      this.channels.set(id, ch)
    }
  }

  dispose() {
    this.hangup()
    for (const ch of this.channels.values()) supabase.removeChannel(ch)
    this.channels.clear()
  }

  private send(peer: string, s: Signal) {
    this.channels.get(peer)?.send({ type: 'broadcast', event: 'signal', payload: s })
  }

  private set(s: CallState) {
    this.state = s
    this.onChange()
  }

  async start(peer: string, video: boolean) {
    if (this.state.status !== 'idle') return
    const callId = crypto.randomUUID()
    this.set({ status: 'outgoing', peer, video, callId })
    this.answered = false
    supabase.from('call_logs').insert({ id: callId, caller: this.me, callee: peer, video }).then(({ error }) => {
      if (error) console.warn('call log failed', error)
    })
    try {
      this.local = await navigator.mediaDevices.getUserMedia({ audio: true, video })
    } catch {
      this.set({ status: 'idle' })
      alert('Microphone/camera permission is needed to call.')
      return
    }
    const ring = () => this.send(peer, { kind: 'ring', callId, video, from: this.me })
    ring()
    this.ringTimer = window.setInterval(ring, 2500)
    this.ringTimeout = window.setTimeout(() => {
      this.send(peer, { kind: 'hangup', callId, from: this.me })
      this.log(callId, { status: 'missed', ended_at: new Date().toISOString() })
      this.cleanup()
    }, 45000)
    notify(peer, 'call', video ? 'Incoming video call' : 'Incoming voice call')
    this.onChange()
  }

  async accept() {
    const s = this.state
    if (s.status !== 'incoming') return
    try {
      this.local = await navigator.mediaDevices.getUserMedia({ audio: true, video: s.video })
    } catch {
      this.decline()
      alert('Microphone/camera permission is needed to answer.')
      return
    }
    this.stopRinging()
    await this.createPc(s.peer, s.callId)
    this.set({ ...s, status: 'connecting' })
    this.answered = true
    this.log(s.callId, { status: 'answered', answered_at: new Date().toISOString() })
    this.send(s.peer, { kind: 'accept', callId: s.callId, from: this.me })
  }

  decline() {
    const s = this.state
    if (s.status !== 'incoming') return
    this.send(s.peer, { kind: 'decline', callId: s.callId, from: this.me })
    this.log(s.callId, { status: 'declined', ended_at: new Date().toISOString() })
    this.cleanup()
  }

  hangup() {
    const s = this.state
    if (s.status !== 'idle') {
      this.send(s.peer, { kind: 'hangup', callId: s.callId, from: this.me })
      const end = new Date().toISOString()
      // Only answered calls count as talk time; a caller hanging up early is "cancelled".
      if (this.answered) this.log(s.callId, { ended_at: end })
      else if (s.status === 'outgoing') this.log(s.callId, { status: 'cancelled', ended_at: end }, 'ringing')
    }
    this.cleanup()
  }

  /** Update this call's log row. `onlyIf` skips the update unless the row is still in that status. */
  private log(callId: string, patch: Record<string, string>, onlyIf?: string) {
    let q = supabase.from('call_logs').update(patch).eq('id', callId)
    if (onlyIf) q = q.eq('status', onlyIf)
    q.then(({ error }) => {
      if (error) console.warn('call log update failed', error)
    })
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
    if (this.incomingExpiry) clearTimeout(this.incomingExpiry)
    this.incomingExpiry = null
    if (this.ringTimer) clearInterval(this.ringTimer)
    if (this.ringTimeout) clearTimeout(this.ringTimeout)
    this.ringTimer = this.ringTimeout = null
  }

  private cleanup() {
    this.stopRinging()
    this.pc?.close()
    this.pc = null
    this.local?.getTracks().forEach((t) => t.stop())
    this.local = null
    this.remote = null
    this.pendingIce = []
    this.set({ status: 'idle' })
  }

  private async createPc(peer: string, callId: string) {
    const pc = new RTCPeerConnection({ iceServers: await iceServers() })
    this.pc = pc
    this.remote = new MediaStream()
    this.local?.getTracks().forEach((t) => pc.addTrack(t, this.local!))
    pc.ontrack = (e) => {
      e.streams[0]?.getTracks().forEach((t) => this.remote!.addTrack(t))
      this.onChange()
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send(peer, { kind: 'ice', callId, candidate: e.candidate.toJSON(), from: this.me })
    }
    pc.onconnectionstatechange = () => {
      const s = this.state
      if (s.status === 'idle') return
      if (pc.connectionState === 'connected') this.set({ ...s, status: 'connected' })
      if (pc.connectionState === 'failed') this.hangup()
    }
    return pc
  }

  private async handle(sig: Signal) {
    const s = this.state
    switch (sig.kind) {
      case 'ring':
        if (s.status === 'idle') this.set({ status: 'incoming', peer: sig.from, video: sig.video, callId: sig.callId })
        if (this.state.status === 'incoming' && this.state.callId === sig.callId) {
          // Caller re-rings every 2.5s; if the rings stop (caller vanished), drop the call.
          if (this.incomingExpiry) clearTimeout(this.incomingExpiry)
          this.incomingExpiry = window.setTimeout(() => this.state.status === 'incoming' && this.cleanup(), 8000)
        }
        else if (s.status !== 'idle' && s.status !== 'incoming' && s.callId !== sig.callId) {
          // Already busy on another call.
          this.send(sig.from, { kind: 'decline', callId: sig.callId, from: this.me })
        }
        return
      default:
        if (s.status === 'idle' || s.callId !== sig.callId) return
    }
    switch (sig.kind) {
      case 'accept': {
        if (s.status !== 'outgoing') return
        this.stopRinging()
        this.answered = true
        const pc = await this.createPc(s.peer, s.callId)
        this.set({ ...s, status: 'connecting' })
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        this.send(s.peer, { kind: 'offer', callId: s.callId, sdp: offer, from: this.me })
        return
      }
      case 'offer': {
        if (!this.pc) return
        await this.pc.setRemoteDescription(sig.sdp)
        await this.flushIce()
        const answer = await this.pc.createAnswer()
        await this.pc.setLocalDescription(answer)
        this.send(s.peer, { kind: 'answer', callId: s.callId, sdp: answer, from: this.me })
        return
      }
      case 'answer':
        await this.pc?.setRemoteDescription(sig.sdp)
        await this.flushIce()
        return
      case 'ice':
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(sig.candidate).catch(() => {})
        else this.pendingIce.push(sig.candidate)
        return
      case 'hangup':
        // The other side ended an answered call: make sure the end time is recorded.
        if (this.answered) this.log(s.callId, { ended_at: new Date().toISOString() })
        this.cleanup()
        return
      case 'decline':
        this.cleanup()
        return
    }
  }

  private async flushIce() {
    for (const c of this.pendingIce) await this.pc?.addIceCandidate(c).catch(() => {})
    this.pendingIce = []
  }
}
