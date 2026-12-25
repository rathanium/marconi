import { useEffect, useRef, useState } from 'react'
import { evaluate } from './lib/evaluate'
import { checkPin } from './lib/discreet'
import { CURRENCIES, convert, loadRates, type Rates } from './lib/fx'

/**
 * Calculator disguise (friends' app): a minimal GST / retail calculator with a currency converter.
 * Light and dark themes. Typing the secret number and pressing = opens the chats; nothing else hints at it.
 */
const TAPE_KEY = 'marconi.calcTape'
const RATE_KEY = 'marconi.calcRate'
const THEME_KEY = 'marconi.calcTheme'
const PAIR_KEY = 'marconi.fxPair'
const GST_RATES = [5, 18, 40]
type Line = { expr: string; result: string; note?: string; at: number }
type Mode = 'calc' | 'fx'

const fmt = (n: number, code = 'INR', dp?: number) =>
  n.toLocaleString(code === 'INR' ? 'en-IN' : 'en-US', {
    maximumFractionDigits: dp ?? 2,
    minimumFractionDigits: dp ?? (n % 1 ? 2 : 0),
  })
const num = (s: string) => {
  const v = parseFloat(s)
  return isFinite(v) ? v : 0
}
// "200×15%" → 200×(15/100); "1200+18%" → 1200+(1200×18/100), like a shop calculator.
function calc(expr: string): string {
  const pct = expr
    .replace(/(\d*\.?\d+)\s*([+−])\s*(\d*\.?\d+)%/g, (_m, a, op, b) => `${a}${op}(${a}×${b}÷100)`)
    .replace(/(\d*\.?\d+)%/g, '($1÷100)')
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
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* full */
  }
}

/** A number whose characters pop in one by one (blur + rise), and that shrinks as it grows. */
function Digits({ text, className, base = 64 }: { text: string; className?: string; base?: number }) {
  const size = Math.max(26, Math.min(base, (base * 9) / Math.max(9, text.length)))
  return (
    <div className={className} style={{ fontSize: size }} aria-label={text}>
      {[...text].map((c, i) => (
        <span key={i + c} className={/[\d]/.test(c) ? 'cx-d' : 'cx-s'}>
          {c}
        </span>
      ))}
    </div>
  )
}

const Icon = {
  menu: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><path d="M4 7h16M4 12h10M4 17h13" /></svg>,
  moon: <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></svg>,
  sun: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><circle cx="12" cy="12" r="3.6" fill="currentColor" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>,
  back: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6h10.5A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-6-6Z" /><path d="m11.5 9.5 5 5m0-5-5 5" /></svg>,
  swap: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4" /></svg>,
  clock: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>,
  calc: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M8.5 7.5h7M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01" /></svg>,
  fx: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M9 8h6M9 11h6M11 8c2.5 0 2.5 6 0 6H9l5 4" /></svg>,
}

export function CalculatorLock({ onUnlock }: { onUnlock: () => void }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => load(THEME_KEY, 'dark'))
  const [mode, setMode] = useState<Mode>('calc')
  const [menu, setMenu] = useState(false)
  const [showTape, setShowTape] = useState(false)
  // calculator
  const [expr, setExpr] = useState('')
  const [shown, setShown] = useState('0')
  const [note, setNote] = useState('')
  const [rate, setRate] = useState<number>(() => load(RATE_KEY, 18))
  const [tape, setTape] = useState<Line[]>(() => load(TAPE_KEY, []))
  const [disc, setDisc] = useState<number | null>(null)
  // converter
  const [pair, setPair] = useState<[string, string]>(() => load(PAIR_KEY, ['INR', 'USD']))
  const [amt, setAmt] = useState('')
  const [rates, setRates] = useState<Rates | null>(null)
  const [settling, setSettling] = useState(false)
  const [picker, setPicker] = useState<0 | 1 | null>(null)
  const settle = useRef<number>(0)

  useEffect(() => save(THEME_KEY, theme), [theme])
  useEffect(() => save(RATE_KEY, rate), [rate])
  useEffect(() => save(PAIR_KEY, pair), [pair])
  useEffect(() => {
    if (mode !== 'fx' || rates) return
    let live = true
    loadRates().then((r) => live && setRates(r))
    return () => {
      live = false
    }
  }, [mode, rates])
  // The converted amount dims and blurs while you type, then settles in bright.
  useEffect(() => {
    setSettling(true)
    clearTimeout(settle.current)
    settle.current = window.setTimeout(() => setSettling(false), 420)
    return () => clearTimeout(settle.current)
  }, [amt, pair, rates])

  const live = expr ? calc(expr) : shown
  const value = () => num(expr ? calc(expr) : shown)
  const record = (e: string, r: string, n?: string) => {
    const next = [{ expr: e, result: r, note: n, at: Date.now() }, ...tape].slice(0, 40)
    setTape(next)
    save(TAPE_KEY, next)
  }
  const finish = (r: string, e: string, n = '') => {
    setShown(r)
    setExpr('')
    setNote(n)
    record(e, r, n || undefined)
  }

  const pressCalc = async (k: string) => {
    if (k === 'AC') return (setExpr(''), setShown('0'), setNote(''), setDisc(null))
    if (k === '⌫') return setExpr((e) => e.slice(0, -1))
    if (k === '±') return setExpr((e) => (e.startsWith('−') ? e.slice(1) : '−' + (e || (shown !== '0' ? shown : ''))))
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
        return finish(String(+after.toFixed(2)), `${fmt(disc)} − ${d}%`, `You save ₹${fmt(disc - after)}`)
      }
      if (!expr) return
      return finish(calc(expr), expr)
    }
    if (k === 'GST+' || k === 'GST−') {
      const v = value()
      const base = k === 'GST+' ? v : v / (1 + rate / 100)
      const tax = base * (rate / 100)
      const total = base + tax
      const half = rate / 2
      return finish(
        String(+(k === 'GST+' ? total : base).toFixed(2)),
        `${fmt(v)} ${k === 'GST+' ? '+' : '−'} GST ${rate}%`,
        `Base ₹${fmt(base)} · CGST ${half}% ₹${fmt(tax / 2)} · SGST ${half}% ₹${fmt(tax / 2)}${k === 'GST+' ? '' : ` · Total ₹${fmt(total)}`}`,
      )
    }
    if (k === 'RATE') return setRate((r) => GST_RATES[(GST_RATES.indexOf(r) + 1) % GST_RATES.length])
    if (k === 'DISC') {
      setDisc(value())
      setExpr('')
      setNote('Discount %, then =')
      return
    }
    // Start a new sum from the last answer when an operator comes first.
    setExpr((e) => (!e && '+−×÷%'.includes(k) && shown !== '0' ? shown + k : e + k))
  }

  const converted = rates ? convert(num(amt), pair[0], pair[1], rates) : 0
  const pressFx = (k: string) => {
    if (k === 'AC') return setAmt('')
    if (k === '⌫') return setAmt((a) => a.slice(0, -1))
    if (k === '⇅') return (setPair(([a, b]) => [b, a]), setAmt(converted ? String(+converted.toFixed(2)) : amt))
    if (k === '=') {
      // Take the converted amount to the calculator.
      if (!amt) return
      record(`${fmt(num(amt), pair[0])} ${pair[0]} → ${pair[1]}`, String(+converted.toFixed(2)))
      setShown(String(+converted.toFixed(2)))
      setExpr('')
      setNote(`${fmt(num(amt), pair[0])} ${pair[0]} in ${pair[1]}`)
      return setMode('calc')
    }
    setAmt((a) => {
      if (k === '.' && a.includes('.')) return a
      if (/\.\d\d$/.test(a)) return a
      const next = (a === '0' && k !== '.' ? '' : a) + k
      return next.replace(/^\./, '0.').slice(0, 12)
    })
  }

  const calcKeys = ['AC', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', '.', '=']
  const fxKeys = ['7', '8', '9', 'AC', '4', '5', '6', '⌫', '1', '2', '3', '⇅', '00', '0', '.', '=']
  const keyClass = (k: string) => (k === '=' || '÷×−+%⇅'.includes(k) ? 'op' : k === 'AC' || k === '⌫' ? 'fn' : '')
  const label = (k: string) => (k === '⌫' ? Icon.back : k === '⇅' ? Icon.swap : k)
  const cur = (c: string) => CURRENCIES.find((x) => x[0] === c) ?? [c, '', c]
  const r1 = rates ? convert(1, pair[1], pair[0], rates) : 0

  return (
    <div className={`cx cx-${theme}`}>
      <header className="cx-bar">
        <button aria-label="Menu" onClick={() => setMenu(true)}>{Icon.menu}</button>
        <h1 key={mode} className="cx-title">{mode === 'calc' ? 'Calculator' : 'Converter'}</h1>
        <button aria-label="Theme" className="cx-theme" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
          <span key={theme}>{theme === 'dark' ? Icon.sun : Icon.moon}</span>
        </button>
      </header>

      <section key={mode} className="cx-screen">
        {mode === 'calc' ? (
          <div className="cx-panel">
            <div className="cx-expr">{disc !== null ? `${fmt(disc)} − ${expr || '…'}%` : expr || ' '}</div>
            <Digits className="cx-num" text={live === 'Error' ? 'Error' : (live.startsWith('-') ? '−' : '') + fmt(Math.abs(num(live)))} />
            <div className="cx-note">{note || ' '}</div>
            <div className="cx-fn">
              {[
                ['GST+', '+GST'],
                ['GST−', '−GST'],
                ['RATE', `GST ${rate}%`],
                ['DISC', 'Disc'],
              ].map(([k, l]) => (
                <button key={k} onClick={() => pressCalc(k)}>{l}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="cx-panel cx-fxp">
            <button className={`cx-rate ${rates ? '' : 'loading'}`} onClick={() => setRates(null)} aria-label="Refresh rate">
              {rates ? (
                <span key={pair.join()}>1 {pair[1]} = {fmt(r1, pair[0], r1 < 1 ? 4 : 2)} {pair[0]}{rates.offline ? ' · offline' : ''}</span>
              ) : (
                <span>Fetching rate</span>
              )}
            </button>
            <div className="cx-fxrow">
              <small>You convert</small>
              <div>
                <button className="cx-chip" onClick={() => setPicker(0)}>
                  <i>{cur(pair[0])[1]}</i>
                  {pair[0]} <em>⌄</em>
                </button>
                <Digits className="cx-num cx-amt" base={56} text={amt ? (amt.endsWith('.') ? fmt(num(amt), pair[0], 0) + '.' : fmt(num(amt), pair[0])) : '0'} />
              </div>
            </div>
            <div className="cx-fxrow">
              <small>You get</small>
              <div>
                <button className="cx-chip" onClick={() => setPicker(1)}>
                  <i>{cur(pair[1])[1]}</i>
                  {pair[1]} <em>⌄</em>
                </button>
                <Digits
                  key={settling ? 'wait' : 'done'}
                  className={`cx-num cx-out ${settling || !rates ? 'dim' : 'lit'}`}
                  base={44}
                  text={fmt(converted, pair[1], 2)}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="cx-pad">
        <div className={`cx-keys ${mode === 'fx' ? 'fx' : ''}`}>
          {(mode === 'calc' ? calcKeys : fxKeys).map((k, i) => (
            <button key={mode + i} className={keyClass(k)} aria-label={k} onClick={() => (mode === 'calc' ? pressCalc(k) : pressFx(k))}>
              {label(k)}
            </button>
          ))}
        </div>
      </section>

      {menu && (
        <div className="cx-sheet cx-side" onClick={() => setMenu(false)}>
          <nav onClick={(e) => e.stopPropagation()}>
            {(
              [
                ['calc', 'Calculator', Icon.calc],
                ['fx', 'Currency converter', Icon.fx],
              ] as const
            ).map(([m, l, ic]) => (
              <button key={m} className={mode === m ? 'on' : ''} onClick={() => (setMode(m), setMenu(false))}>
                {ic}
                {l}
              </button>
            ))}
            <button onClick={() => (setShowTape(true), setMenu(false))}>
              {Icon.clock}
              History
            </button>
          </nav>
        </div>
      )}

      {picker !== null && (
        <div className="cx-sheet" onClick={() => setPicker(null)}>
          <div className="cx-list" onClick={(e) => e.stopPropagation()}>
            <header>
              <b>{picker === 0 ? 'Convert from' : 'Convert to'}</b>
            </header>
            <ul>
              {CURRENCIES.map(([c, flag, name]) => (
                <li
                  key={c}
                  className={pair[picker] === c ? 'on' : ''}
                  onClick={() => {
                    setPair((p) => {
                      const n: [string, string] = [...p]
                      if (n[1 - picker] === c) n[1 - picker] = n[picker]
                      n[picker] = c
                      return n
                    })
                    setPicker(null)
                  }}
                >
                  <i>{flag}</i>
                  <span>{name}</span>
                  <small>{c}</small>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {showTape && (
        <div className="cx-sheet" onClick={() => setShowTape(false)}>
          <div className="cx-list" onClick={(e) => e.stopPropagation()}>
            <header>
              <b>History</b>
              <button onClick={() => (setTape([]), localStorage.removeItem(TAPE_KEY))}>Clear</button>
            </header>
            {tape.length === 0 ? (
              <p className="cx-empty">No calculations yet.</p>
            ) : (
              <ul>
                {tape.map((l) => (
                  <li key={l.at} className="cx-tl" onClick={() => (setMode('calc'), setExpr(l.result), setShowTape(false))}>
                    <small>{l.expr}</small>
                    <b>{fmt(num(l.result))}</b>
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
