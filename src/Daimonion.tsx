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

/** Fades through the owner's quick facts in random order every few seconds. */
export function QuickFacts({ facts }: { facts: string[] }) {
  const [order] = useState(() => shuffle(facts.filter((f) => f.trim())))
  const [i, setI] = useState(0)
  const [shown, setShown] = useState(true)
  useEffect(() => {
    if (order.length < 2) return
    const t = setInterval(() => {
      setShown(false)
      setTimeout(() => {
        setI((n) => (n + 1) % order.length)
        setShown(true)
      }, 700)
    }, 5500)
    return () => clearInterval(t)
  }, [order.length])
  if (!order.length) return null
  return (
    <div className={`dm-fact ${shown ? 'in' : ''}`} aria-live="polite">
      <b>DID YOU KNOW</b>
      <p>{order[i]}</p>
    </div>
  )
}
