import { useEffect, useState } from 'react'

/** Sparkle positions on the artwork (percent of width/height), with size and twinkle delay. */
const SPARKS: [number, number, number, number][] = [
  [50, 22.9, 9, 0],
  [30.8, 11.3, 7, 0.6],
  [69.2, 11.3, 7, 1.2],
  [19.8, 46.8, 7, 0.3],
  [80.2, 46.8, 7, 0.9],
  [38.3, 75.8, 7, 1.5],
  [61.7, 75.8, 7, 0.45],
]

const Star = ({ size }: { size: number }) => (
  <svg viewBox="-10 -10 20 20" width={`${size}%`}>
    <path d="M0-10 1.2-1.2 10 0 1.2 1.2 0 10-1.2 1.2-10 0-1.2-1.2Z" fill="#fff" />
  </svg>
)

function shuffle<T>(a: T[]) {
  const b = a.slice()
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

/** Animated centre graphic from the DAIMONION call screen. */
export function DaimonionArt() {
  return (
    <div className="dm-art" aria-hidden="true">
      <div className="dm-halo" />
      <img src="/daimonion.webp" alt="" />
      <div className="dm-sweep" />
      {SPARKS.map(([x, y, s, d], i) => (
        <span key={i} className="dm-spark" style={{ left: `${x}%`, top: `${y}%`, width: `${s * 2}%`, animationDelay: `${d}s` }}>
          <Star size={100} />
        </span>
      ))}
      <span className="dm-core" style={{ left: '50%', top: '43.2%' }}>
        <Star size={100} />
      </span>
    </div>
  )
}

/** Types out the owner's quick facts one by one, in random order, like a terminal, with a blinking cursor. */
export function QuickFacts({ facts }: { facts: string[] }) {
  const [order] = useState(() => shuffle(facts.filter((f) => f.trim())))
  const [i, setI] = useState(0)
  const [n, setN] = useState(0)
  const text = order[i] ?? ''
  useEffect(() => {
    if (!text) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (n < text.length) {
      const t = setTimeout(() => setN(reduce ? text.length : n + 1), 28 + Math.random() * 45)
      return () => clearTimeout(t)
    }
    if (order.length < 2) return
    // Hold the finished fact, then start typing the next one.
    const t = setTimeout(() => {
      setI((x) => (x + 1) % order.length)
      setN(0)
    }, 2800)
    return () => clearTimeout(t)
  }, [n, text, order.length])
  if (!order.length) return null
  return (
    <div className="dm-fact in" aria-live="polite">
      <b>DID YOU KNOW</b>
      <p aria-label={text}>
        <span aria-hidden="true">{text.slice(0, n)}</span>
        <span className="dm-caret" aria-hidden="true" />
      </p>
    </div>
  )
}
