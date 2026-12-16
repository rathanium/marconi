/**
 * The DAIMONION dialling tone: a grey, mystic, acoustic loop made entirely in code
 * (no audio files). A low open-fifth drone breathes underneath, a singing bowl
 * strikes once per cycle, and two plucked-string notes answer it, all muffled
 * through a low-pass filter into a long, dark reverb.
 */

const CYCLE = 4.8 // seconds per ring cycle
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Karplus–Strong plucked string, rendered once into a buffer. */
function pluck(ctx: BaseAudioContext, freq: number, secs = 3.5) {
  const sr = ctx.sampleRate
  const buf = ctx.createBuffer(1, Math.floor(sr * secs), sr)
  const out = buf.getChannelData(0)
  const period = Math.round(sr / freq)
  const ring = new Float32Array(period)
  for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1
  let prev = 0
  for (let i = 0; i < out.length; i++) {
    const j = i % period
    const v = ring[j]
    // Averaging with a little loss = a soft, nylon-like decay.
    ring[j] = 0.4985 * (v + prev)
    prev = v
    out[i] = v * 0.5
  }
  return buf
}

/** Singing bowl: slightly inharmonic partials with slow beating and long decay. */
function bowl(ctx: BaseAudioContext, freq: number, secs = 6) {
  const sr = ctx.sampleRate
  const buf = ctx.createBuffer(1, Math.floor(sr * secs), sr)
  const out = buf.getChannelData(0)
  const partials: [number, number, number][] = [
    // ratio, amplitude, decay (s)
    [1, 1, 4.5],
    [1.004, 0.6, 4.5], // beating pair gives the "wah-wah" shimmer
    [2.71, 0.45, 2.6],
    [2.725, 0.3, 2.6],
    [5.12, 0.18, 1.3],
    [8.3, 0.07, 0.7],
  ]
  for (let i = 0; i < out.length; i++) {
    const t = i / sr
    let v = 0
    for (const [r, a, d] of partials) v += a * Math.sin(2 * Math.PI * freq * r * t) * Math.exp(-t / d)
    const attack = Math.min(1, t / 0.008)
    out[i] = v * attack * 0.22
  }
  return buf
}

/** A dark reverb tail made from decaying filtered noise. */
function impulse(ctx: BaseAudioContext, secs = 5) {
  const sr = ctx.sampleRate
  const buf = ctx.createBuffer(2, Math.floor(sr * secs), sr)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < d.length; i++) {
      lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.18 // darken
      d[i] = lp * (1 - i / d.length) ** 2.6
    }
  }
  return buf
}

export class DialTone {
  private ctx: AudioContext | null = null
  private timer: number | null = null
  private stopFns: (() => void)[] = []
  private master: GainNode | null = null

  /** Call from a click handler (browsers only allow audio after a tap). */
  start() {
    if (this.ctx) return
    const ctx = this.ctxFactory()
    this.ctx = ctx
    const master = ctx.createGain()
    master.gain.value = 0
    this.master = master
    master.gain.linearRampToValueAtTime(0.7, ctx.currentTime + 1.2)
    // "Grey": muffle everything above ~1.9 kHz.
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 1900
    tone.Q.value = 0.3
    const verb = ctx.createConvolver()
    verb.buffer = impulse(ctx)
    const wet = ctx.createGain()
    wet.gain.value = 0.55
    const dry = ctx.createGain()
    dry.gain.value = 0.7
    tone.connect(dry).connect(master)
    tone.connect(verb).connect(wet).connect(master)
    // Gentle limiter so the bowl strike never clips on phone speakers.
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -10
    limit.ratio.value = 8
    master.connect(limit).connect(ctx.destination)

    // Drone: D2 + A2 open fifth, breathing slowly.
    for (const [m, g] of [
      [38, 0.07],
      [45, 0.045],
      [50, 0.02],
    ] as const) {
      const o = ctx.createOscillator()
      o.type = 'triangle'
      o.frequency.value = hz(m)
      o.detune.value = Math.random() * 6 - 3
      const gain = ctx.createGain()
      gain.gain.value = g
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 0.11 + Math.random() * 0.05
      const depth = ctx.createGain()
      depth.gain.value = g * 0.6
      lfo.connect(depth).connect(gain.gain)
      o.connect(gain).connect(tone)
      o.start()
      lfo.start()
      this.stopFns.push(() => (o.stop(), lfo.stop()))
    }

    const bowlBuf = bowl(ctx, hz(62)) // D4
    // Phrygian colour: the flat second (E♭) makes it sound mysterious.
    const motifs = [
      [57, 63], // A3 → E♭4
      [57, 62], // A3 → D4
      [55, 63], // G3 → E♭4
    ].map((ns) => ns.map((n) => pluck(ctx, hz(n))))

    const play = (buf: AudioBuffer, at: number, gain: number) => {
      const s = ctx.createBufferSource()
      s.buffer = buf
      const g = ctx.createGain()
      g.gain.value = gain
      s.connect(g).connect(tone)
      s.start(at)
    }

    let n = 0
    const cycle = (t = ctx.currentTime + 0.05) => {
      play(bowlBuf, t, 1)
      const [a, b] = motifs[n++ % motifs.length]
      play(a, t + 1.1, 0.55)
      play(b, t + 1.55, 0.5)
    }
    if (this.offline) {
      for (let k = 0; k * CYCLE < this.offline; k++) cycle(0.05 + k * CYCLE)
      return
    }
    cycle()
    this.timer = window.setInterval(() => cycle(), CYCLE * 1000)
  }

  /** For rendering a preview file: schedule `secs` worth of cycles up front on the given context. */
  private offline = 0
  renderInto(ctx: AudioContext, secs: number) {
    this.offline = secs
    this.ctxFactory = () => ctx
    this.start()
  }
  private ctxFactory = () => new AudioContext()

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master) return
    this.ctx = this.master = null
    const fns = this.stopFns
    this.stopFns = []
    // Fade out instead of cutting off, then release the audio device.
    master.gain.cancelScheduledValues(ctx.currentTime)
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime)
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6)
    setTimeout(() => {
      for (const f of fns) {
        try {
          f()
        } catch {
          /* already stopped */
        }
      }
      ctx.close().catch(() => {})
    }, 700)
  }
}
