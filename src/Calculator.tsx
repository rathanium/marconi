import { useEffect, useState } from 'react'
import { evaluate } from './lib/evaluate'
import { checkPin } from './lib/discreet'

/**
 * Calculator disguise (friends' app): a working GST / retail calculator.
 * Typing the secret number and pressing = opens the chats. Nothing else hints at what is behind it.
 */
const TAPE_KEY = 'marconi.calcTape'
const RATE_KEY = 'marconi.calcRate'
const MEM_KEY = 'marconi.calcMem'
const RATES = [5, 18, 40]
type Line = { expr: string; result: string; note?: string; at: number }

const inr = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })
const num = (s: string) => {
  const v = parseFloat(s)
  return isFinite(v) ? v : 0
}
// "200×15%" → 200×(15/100); "1200+18%" → 1200+(1200×18/100) like a shop calculator.
function calc(expr: string): string {
  const pct = expr.replace(/(\d*\.?\d+)\s*([+−])\s*(\d*\.?\d+)%/g, (_m, a, op, b) => `${a}${op}(${a}×${b}÷100)`).replace(/(\d*\.?\d+)%/g, '($1÷100)')
  return evaluate(pct)
}
function load<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : d
  } catch {
    return d
  }
}

export function CalculatorLock({ onUnlock }: { onUnlock: () => void }) {
  const [expr, setExpr] = useState('')
  const [shown, setShown] = useState('0')
  const [note, setNote] = useState('')
  const [rate, setRate] = useState<number>(() => load(RATE_KEY, 18))
  const [mem, setMem] = useState<number>(() => load(MEM_KEY, 0))
  const [tape, setTape] = useState<Line[]>(() => load(TAPE_KEY, []))
  const [disc, setDisc] = useState<number | null>(null)
  const [showTape, setShowTape] = useState(false)
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => localStorage.setItem(RATE_KEY, JSON.stringify(rate)), [rate])
  useEffect(() => localStorage.setItem(MEM_KEY, JSON.stringify(mem)), [mem])

  const live = expr ? calc(expr) : shown
  const value = () => num(expr ? calc(expr) : shown)
  const record = (e: string, r: string, n?: string) => {
    const next = [{ expr: e, result: r, note: n, at: Date.now() }, ...tape].slice(0, 40)
    setTape(next)
    try {
      localStorage.setItem(TAPE_KEY, JSON.stringify(next))
    } catch {
      /* full */
    }
  }
  const finish = (r: string, e: string, n = '') => {
    setShown(r)
    setExpr('')
    setNote(n)
    record(e, r, n || undefined)
  }

  const press = async (k: string) => {
    if (k === 'AC') return (setExpr(''), setShown('0'), setNote(''), setDisc(null))
    if (k === '⌫') return setExpr((e) => e.slice(0, -1))
    if (k === '=') {
      // The secret number opens the chats; it is never written to the history.
      if (/^\d{4,8}$/.test(expr) && (await checkPin(expr))) {
        setExpr('')
        setShown('0')
        setNote('')
        return onUnlock()
      }
      if (disc !== null) {
        const d = num(calc(expr || '0'))
        const after = disc * (1 - d / 100)
        setDisc(null)
        return finish(String(+after.toFixed(2)), `${inr(disc)} − ${d}%`, `You save ₹${inr(disc - after)}`)
      }
      if (!expr) return
      const r = calc(expr)
      return finish(r, expr)
    }
    if (k === 'GST+' || k === 'GST−') {
      const v = value()
      const base = k === 'GST+' ? v : v / (1 + rate / 100)
      const tax = base * (rate / 100)
      const total = base + tax
      const half = rate / 2
      return finish(
        String(+(k === 'GST+' ? total : base).toFixed(2)),
        `${inr(v)} ${k === 'GST+' ? '+' : '−'} GST ${rate}%`,
        `Base ₹${inr(base)} · CGST ${half}% ₹${inr(tax / 2)} · SGST ${half}% ₹${inr(tax / 2)}${k === 'GST+' ? '' : ` · Total ₹${inr(total)}`}`,
      )
    }
    if (k === 'RATE') return setRate((r) => RATES[(RATES.indexOf(r) + 1) % RATES.length])
    if (k === 'DISC') {
      setDisc(value())
      setExpr('')
      setNote('Discount %, then =')
      return
    }
    if (k === 'MC') return setMem(0)
    if (k === 'MR') return setExpr((e) => e + String(+mem.toFixed(4)))
    if (k === 'M+') return setMem((m) => m + value())
    if (k === 'M−') return setMem((m) => m - value())
    // Start a new sum from the last answer when an operator comes first.
    setExpr((e) => (!e && '+−×÷%'.includes(k) && shown !== '0' ? shown + k : e + k))
  }

  const keys = ['AC', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '00', '0', '.', '=']
  const day = now.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })
  const hm = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  return (
    <div className="cx">
      <section className="cx-panel">
        <div className="cx-top">
          <span className="cx-clock">
            <b>{hm}</b>
            <small>{day}</small>
          </span>
          <span className="cx-tags">
            {mem !== 0 && <i>M</i>}
            <i>GST {rate}%</i>
            <button aria-label="History" onClick={() => setShowTape(true)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>
            </button>
          </span>
        </div>
        <div className="cx-expr">{disc !== null ? `${inr(disc)} − ${expr || '…'}%` : expr || '\u00a0'}</div>
        <div className="cx-num">{live === 'Error' ? 'Error' : inr(num(live))}</div>
        <div className="cx-note">{note || '\u00a0'}</div>
      </section>
      <section className="cx-pad">
        <div className="cx-fn">
          {[
            ['GST+', '+GST'],
            ['GST−', '−GST'],
            ['RATE', `${rate}%`],
            ['DISC', 'Disc'],
          ].map(([k, l]) => (
            <button key={k} onClick={() => press(k)}>{l}</button>
          ))}
        </div>
        <div className="cx-mem">
          {['MC', 'MR', 'M+', 'M−'].map((k) => (
            <button key={k} onClick={() => press(k)}>{k}</button>
          ))}
        </div>
        <div className="cx-keys">
          {keys.map((k) => (
            <button key={k} className={k === '=' ? 'eq' : '÷×−+%'.includes(k) ? 'op' : k === 'AC' || k === '⌫' ? 'fn' : ''} onClick={() => press(k)}>
              {k}
            </button>
          ))}
        </div>
      </section>
      {showTape && (
        <div className="cx-tape" onClick={() => setShowTape(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <header>
              <b>History</b>
              <button onClick={() => (setTape([]), localStorage.removeItem(TAPE_KEY))}>Clear</button>
            </header>
            {tape.length === 0 ? (
              <p className="cx-empty">No calculations yet.</p>
            ) : (
              <ul>
                {tape.map((l) => (
                  <li key={l.at} onClick={() => (setExpr(l.result), setShowTape(false))}>
                    <small>{l.expr}</small>
                    <b>{inr(num(l.result))}</b>
                    {l.note && <em>{l.note}</em>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
