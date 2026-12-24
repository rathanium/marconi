import { useEffect, useRef, useState } from 'react'
import { colleagueReply, istNow, OFFICE_SENDERS, randomPing, teamNow, workforce, type Ping } from './lib/workflowData'
import { dataUploaded, medicineSales, gpuBreakdown, hostStats, network, RESEARCH, uptime, HOSTS } from './lib/serverData'
import {
  addEvent,
  badEntry,
  dayEntries,
  RESET_AT,
  setDay,
  fmtH,
  fmtTimer,
  lastLogout,
  loadEvents,
  periodSummary,
  RESET_NOTE,
  shownEvents,
  statusOf,
  syncEvents,
  trackedStats,
  type View,
  type WorkEvent,
  type WorkKind,
} from './lib/workLog'
import './workflow.css'

type S = ReturnType<typeof trackedStats>
type Tab = 'overview' | 'activity' | 'team' | 'server'
type FeedItem = Ping & { ago: string }

const SENT_KEY = 'marconi.officeAlerts'
const hm24 = (t = Date.now()) => {
  const i = istNow(new Date(t))
  return i.hm(i.h)
}

/**
 * COHA Workflow: the admin's disguise. A work dashboard with live-looking numbers, colleague alerts,
 * and a Server tab whose terminal takes commands. Typing the codeword there opens calls and chat;
 * typing the Office Point codeword opens Office Point.
 */
export function WorkflowLock({
  check,
  checkOffice,
  onUnlock,
}: {
  check: (s: string) => Promise<boolean>
  checkOffice: (s: string) => Promise<boolean>
  onUnlock: () => void
}) {
  const [tab, setTab] = useState<Tab>('overview')
  const [now, setNow] = useState(() => new Date())
  const [ping, setPing] = useState<Ping | null>(null)
  const [open, setOpen] = useState<Ping | null>(null)
  const [office, setOffice] = useState(false)
  const [feed, setFeed] = useState<FeedItem[]>(() => {
    let sent: FeedItem[] = []
    try {
      sent = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]')
    } catch {
      /* none */
    }
    const auto = Array.from({ length: 5 }, () => 2 + Math.floor(Math.random() * 50))
      .sort((a, b) => a - b)
      .map((m) => ({ ...randomPing(), ago: `${m}m` }))
    return [...sent.slice(0, 10), ...auto]
  })

  const [real, setReal] = useState<WorkEvent[]>(loadEvents)
  useEffect(() => {
    syncEvents().then(setReal).catch(() => {})
  }, [])
  const events = shownEvents(real)
  const log = async (k: WorkKind, at?: number, note?: string) => setReal(await addEvent(k, at, note))
  const saveDay = async (key: string, entries: WorkEvent[]) => setReal(await setDay(key, entries))

  const show = (p: Ping) => {
    setPing(p)
    setFeed((f) => [{ ...p, ago: hm24() }, ...f].slice(0, 40))
    setTimeout(() => setPing((cur) => (cur === p ? null : cur)), 6000)
  }
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    let pt: number
    const schedule = () => {
      pt = window.setTimeout(() => {
        show(randomPing())
        schedule()
      }, 20000 + Math.random() * 25000)
    }
    schedule()
    return () => (clearInterval(t), clearTimeout(pt))
  }, [])

  const sendOffice = (p: Ping) => {
    try {
      const prev = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as FeedItem[]
      localStorage.setItem(SENT_KEY, JSON.stringify([{ ...p, ago: hm24() }, ...prev].slice(0, 30)))
    } catch {
      /* storage unavailable */
    }
    show(p)
  }

  const s = trackedStats(events, now.getTime())
  const present = workforce(now)
  const full = tab === 'server'

  return (
    <div className="wf">
      {open && <Thread p={open} onClose={() => setOpen(null)} />}
      {office && <OfficePoint events={events} log={log} saveDay={saveDay} send={sendOffice} onClose={() => setOffice(false)} />}
      <div
        className={`wf-ping ${ping ? 'show' : ''}`}
        onClick={() => {
          if (ping) setOpen(ping)
          setPing(null)
        }}
      >
        <span className={`wf-dot ${ping?.starred ? 'wf-dot-star' : ''}`} />
        <div>
          <b>
            {ping?.starred && <span className="wf-star">★ </span>}
            {ping?.title}
          </b>
          <small>{ping?.body}</small>
        </div>
      </div>
      <header className="wf-top">
        <span className="wf-logo">C</span>
        <b>COHA Workflow</b>
        <span className="wf-sp" />
        <span className="wf-ic" aria-label="Date">{istNow(now).key.split('-')[2]}</span>
        <span className="wf-ic" aria-label="Notifications">🔔</span>
      </header>
      <nav className="wf-tabs">
        {(['overview', 'activity', 'team', 'server'] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? 'wf-on' : ''} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>
      <main className={`wf-body ${full ? 'wf-codebody' : ''}`}>
        {tab === 'overview' && <Overview s={s} present={present} now={now.getTime()} ended={lastLogout(events)} />}
        {tab === 'activity' && <Activity events={events} />}
        {tab === 'team' && <Team feed={feed} now={now} onOpen={setOpen} />}
        {tab === 'server' && <Server now={now.getTime()} check={check} checkOffice={checkOffice} onUnlock={onUnlock} onOffice={() => setOffice(true)} />}
      </main>
      <footer className={`wf-nav ${full ? 'wf-hide' : ''}`}>
        <button onClick={() => setTab('activity')}>≡<small>Log</small></button>
        <button className="wf-on" onClick={() => setTab('overview')}>⌂<small>Home</small></button>
        <button onClick={() => setTab('server')}>▤<small>Server</small></button>
      </footer>
    </div>
  )
}

function Clock({ s, now, ended }: { s: S; now: number; ended: string | null }) {
  const live = s.since ? fmtTimer(now - s.since) : ''
  const label = { off: 'Not logged in', working: 'Working', break: 'On break', meeting: 'In a meeting', outreach: 'Branch outreach' }[s.status]
  return (
    <div className={`wf-card wf-clock st-${s.status}`}>
      <div className="wf-status">
        <span className="wf-led" />
        <b>{label}</b>
        {s.status !== 'off' && <span className="wf-timer">{live}</span>}
      </div>
      {s.status === 'off' && <small className="wf-mute">{ended ? `Session ended ${ended}` : 'No session yet'}</small>}
    </div>
  )
}

function Overview({ s, present, now, ended }: { s: S; present: number; now: number; ended: string | null }) {
  const pct = (present - 20) / 100
  const maxG = Math.max(1, ...s.growth)
  const card = (icon: string, label: string, value: string | number, foot?: React.ReactNode) => (
    <div className="wf-card">
      <small>
        {icon} {label}
      </small>
      <b>{value}</b>
      {foot}
    </div>
  )
  return (
    <>
      <Clock s={s} now={now} ended={ended} />
      <div className="wf-grid">
        <div className="wf-card">
          <small>👥 At the office now</small>
          <svg viewBox="0 0 120 70" className="wf-gauge">
            <defs>
              <linearGradient id="wfg" x1="0" x2="1">
                <stop offset="0" stopColor="#6366f1" />
                <stop offset="1" stopColor="#e879f9" />
              </linearGradient>
            </defs>
            <path d="M12 62a48 48 0 0 1 96 0" stroke="#3a3a40" strokeWidth="9" fill="none" strokeLinecap="round" />
            <path d="M12 62a48 48 0 0 1 96 0" stroke="url(#wfg)" strokeWidth="9" fill="none" strokeLinecap="round" pathLength={100} strokeDasharray={`${pct * 100} 100`} />
          </svg>
          <b className="wf-gnum">{present}</b>
          <small className="wf-mute">of 120 · BM Floor 2</small>
        </div>
        <div className="wf-card">
          <small>🕘 Logged in</small>
          <b>{s.loggedIn}</b>
          <small className="wf-mute">Logged out {s.loggedOut}</small>
          <div className="wf-line">
            <i style={{ width: `${s.onShift ? 60 : 100}%` }} />
          </div>
          <small className="wf-mute">{s.onShift ? `On shift · ${s.focusHours}h worked` : s.focusHours ? `${s.focusHours}h worked today` : 'Off shift'}</small>
        </div>
        {card('🩺', 'Medical records curated', s.curated, <em className={s.curatedDelta >= 0 ? 'wf-up' : 'wf-down'}>
            {s.curatedDelta >= 0 ? '▲' : '▼'} {Math.abs(s.curatedDelta)}% · {s.accuracy}% QA
          </em>)}
        {card('☕', 'Breaks taken', s.breaks, <small className="wf-mute">{s.breakMins} min total</small>)}
      </div>
      <h3 className="wf-h">Engagement</h3>
      <div className="wf-row">
        {card('⚡', 'Workflow activities', s.activities, <em className="wf-up">▲ attended</em>)}
        {card('💬', 'Meetings', s.discussions, <small className="wf-mute">{s.meetingMins} min</small>)}
        {card('🏢', 'Branch outreach', fmtH(s.outreachMins / 60), <small className="wf-mute">today</small>)}
      </div>
      <div className="wf-card wf-wide">
        <small>📈 Work growth · hours worked, last 7 days</small>
        <div className="wf-bars">
          {s.growth.map((g, i) => (
            <i key={i} title={`${g}h`} style={{ height: `${Math.max(3, (g / maxG) * 100)}%` }} className={i === 6 ? 'wf-on' : ''} />
          ))}
        </div>
        <em className={s.growthPct >= 0 ? 'wf-up' : 'wf-down'}>
          {s.growthPct >= 0 ? '▲' : '▼'} {Math.abs(s.growthPct)}% this week · {s.focusHours}h today
        </em>
      </div>
    </>
  )
}

function Activity({ events }: { events: WorkEvent[] }) {
  const [view, setView] = useState<View>('day')
  const [offset, setOffset] = useState(0)
  const p = periodSummary(events, view, offset)
  const max = Math.max(0.01, ...p.rows.map((r) => r.hours))
  const tiles: [string, string][] = [
    ['Worked', fmtH(p.hours)],
    ['Sessions', String(p.sessions)],
    ['Breaks', `${p.breaks} · ${p.breakMin}m`],
    ['Meetings', `${p.meetings} · ${p.meetingMin}m`],
    ['Outreach', `${p.outreach} · ${fmtH(p.outreachMin / 60)}`],
  ]
  return (
    <>
      <div className="wf-seg">
        {(['day', 'week', 'month', 'year'] as View[]).map((v) => (
          <button key={v} className={view === v ? 'wf-on' : ''} onClick={() => (setView(v), setOffset(0))}>
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>
      <div className="wf-period">
        <button aria-label="Previous" onClick={() => setOffset((o) => o + 1)}>‹</button>
        <b>{p.label}</b>
        <button aria-label="Next" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 1))}>›</button>
      </div>
      {p.beforeReset && <p className="wf-reset">{RESET_NOTE}</p>}
      <div className="wf-row wf-row4">
        {tiles.map(([k, v]) => (
          <div className="wf-card" key={k}>
            <small>{k}</small>
            <b className="wf-tile">{v}</b>
          </div>
        ))}
      </div>
      {p.rows.length > 0 && (
        <div className="wf-card wf-wide">
          <small>Hours worked</small>
          <div className="wf-hrows">
            {p.rows.map((r) => (
              <div key={r.label} className="wf-hrow">
                <span>{r.label}</span>
                <i style={{ width: `${(r.hours / max) * 100}%` }} />
                <em>{r.hours ? fmtH(r.hours) : '—'}</em>
              </div>
            ))}
          </div>
        </div>
      )}
      {!p.log.length && !p.beforeReset && <p className="wf-mute wf-pad">No activity logged in this period.</p>}
      {p.log.map((d) => (
        <section key={d.date}>
          <h3 className="wf-h">{d.date}</h3>
          <ul className="wf-tl">
            {d.items.map((e, i) => (
              <li key={i}>
                <time>{e.time}</time>
                <div>
                  <b>{e.title}</b>
                  {e.sub && <small>{e.sub}</small>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

function Team({ feed, now, onOpen }: { feed: FeedItem[]; now: Date; onOpen: (p: Ping) => void }) {
  const team = teamNow(now)
  return (
    <>
      <div className="wf-card">
        <small>🟢 Team currently working</small>
        <ul className="wf-people">
          {team.map((m) => (
            <li key={m.name}>
              <span className="wf-av">{m.name[0]}</span>
              <div>
                <b>{m.name}</b>
                <small>
                  {m.state} · {m.task}
                </small>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <h3 className="wf-h">Alerts</h3>
      <ul className="wf-feed">
        {feed.map((f, i) => (
          <li key={i} onClick={() => onOpen(f)} className={`wf-tap ${f.starred ? 'wf-starred' : ''}`}>
            <b>
              {f.starred && <span className="wf-star">★ </span>}
              {f.title}
            </b>
            <span>{f.body}</span>
            <time>{f.ago}</time>
          </li>
        ))}
      </ul>
    </>
  )
}

/* ---------- Server tab ---------- */

const DOTS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
  ':': ['0', '1', '0', '0', '0', '1', '0'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
}
/** Animates a number from its last value to the new one (counts up from 0 on first show). */
function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      const e = 1 - Math.pow(1 - k, 3)
      setV(a + (target - a) * e)
      if (k < 1) raf = requestAnimationFrame(tick)
      else from.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      from.current = target
    }
  }, [target, ms])
  return v
}

/** Live dot-column chart that scrolls left once a second, like a heart-rate board. */
function DotSpark({ values, color }: { values: number[]; color: string }) {
  const rows = 8
  const lo = Math.min(...values) * 0.98
  const hi = Math.max(...values) * 1.02 || 1
  return (
    <svg className="wf-spark" viewBox={`0 0 ${values.length * 7} ${rows * 7}`}>
      {values.map((v, i) => {
        const lit = 2 + Math.round(((v - lo) / (hi - lo || 1)) * (rows - 2))
        return Array.from({ length: rows }, (_, r) => (
          <circle key={`${i}-${r}`} cx={i * 7 + 3.5} cy={(rows - 1 - r) * 7 + 3.5} r={2.3} fill={r < lit ? color : '#1c1c1c'} opacity={r < lit ? 0.45 + (i / values.length) * 0.55 : 1} />
        ))
      })}
    </svg>
  )
}

/** A number drawn as a dot matrix, like an LED board. */
function DotNum({ text, size = 4, color = '#f5f5f5' }: { text: string; size?: number; color?: string }) {
  const g = size * 1.45
  let x = 0
  const dots: React.ReactNode[] = []
  for (const ch of text) {
    const rows = DOTS[ch] ?? DOTS[' ']
    rows.forEach((row, y) =>
      [...row].forEach((c, cx) =>
        dots.push(
          <circle
            key={`${x}-${cx}-${y}`}
            className={c === '1' ? 'on' : ''}
            style={{ animationDelay: `${(x + cx) * 25 + y * 12}ms` }}
            cx={(x + cx) * g + size}
            cy={y * g + size}
            r={size / 2}
            fill={c === '1' ? color : '#1a1a1a'}
          />,
        ),
      ),
    )
    x += rows[0].length + 1
  }
  return (
    <svg className="wf-dotnum" viewBox={`0 0 ${x * g} ${7 * g + size}`} height={7 * g + size} aria-label={text}>
      {dots}
    </svg>
  )
}

/** Dotted ring gauge (value 0–100). Always moving: the reading wobbles live, a comet orbits the ring and an inner dial spins. */
function Ring({ value, label, sub, wobble, spin }: { value: number; label: string; sub: string; wobble: number; spin: number }) {
  const n = 24
  const [jit, setJit] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setJit((Math.random() * 2 - 1) * wobble), 650)
    return () => clearInterval(t)
  }, [wobble])
  const target = Math.max(1, Math.min(99, value + jit))
  const shown = Math.round(useCountUp(target, 600))
  const on = Math.round((shown / 100) * n)
  const hot = shown > 85
  const color = hot ? '#f97316' : '#a3e635'
  return (
    <div className="wf-ring">
      <svg viewBox="0 0 60 60">
        {Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2
          const lit = i < on
          return <circle key={i} className={lit && i === on - 1 ? 'wf-head' : ''} cx={30 + Math.cos(a) * 24} cy={30 + Math.sin(a) * 24} r={2.2} fill={lit ? color : '#3a3a3a'} />
        })}
        <g className="wf-orbit" style={{ animationDuration: `${spin * 1.6}s` }}>
          <circle cx="30" cy="6" r="2.6" fill="#ecfccb" />
          <circle cx="36.2" cy="6.8" r="1.8" fill={color} opacity="0.6" />
          <circle cx="42" cy="9.2" r="1.2" fill={color} opacity="0.3" />
        </g>
        <g className="wf-dial" style={{ animationDuration: `${spin}s` }}>
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2
            return <circle key={i} cx={30 + Math.cos(a) * 15} cy={30 + Math.sin(a) * 15} r={0.9} fill={color} opacity={0.15 + (i / 12) * 0.6} />
          })}
        </g>
        <text x="30" y="34" textAnchor="middle">{shown}%</text>
      </svg>
      <b>{label}</b>
      <small>{sub}</small>
    </div>
  )
}

function Server({
  now,
  check,
  checkOffice,
  onUnlock,
  onOffice,
}: {
  now: number
  check: (s: string) => Promise<boolean>
  checkOffice: (s: string) => Promise<boolean>
  onUnlock: () => void
  onOffice: () => void
}) {
  const hosts = hostStats(now)
  const tb = dataUploaded(now)
  const net = network(now)
  const gpu = gpuBreakdown(now)
  const med = medicineSales(now)
  const maxGpu = Math.max(1, ...gpu.hours.map((h) => h.reduce((a, b) => a + b, 0)))
  const maxMed = Math.max(1, ...med.rows.map((d) => d.k))
  const lakh = (n: number) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : `₹${(n / 1e5).toFixed(1)} L`)
  const up = uptime(now)
  const avg = (k: 'cpu' | 'mem' | 'disk') => Math.round(hosts.reduce((a, h) => a + h[k], 0) / hosts.length)
  const colors = ['#ef4444', '#f97316', '#fbbf24', '#fde68a']
  const ri = Math.floor(now / 15000) % RESEARCH.length
  const research = RESEARCH[ri]
  const tbShown = useCountUp(tb, 1200)
  const daysShown = Math.round(useCountUp(up.d, 1200))
  const hostsShown = Math.round(useCountUp(hosts.filter((h) => h.up).length, 900))
  const lakhShown = useCountUp(med.totalInr / 1e5, 1200)
  const [hist, setHist] = useState<number[]>(() => Array.from({ length: 36 }, (_, i) => network(now - (36 - i) * 1000).inG))
  useEffect(() => {
    setHist((h) => [...h.slice(1), network(now).inG])
  }, [now])
  const hourNow = Math.floor(istNow(new Date(now)).h)

  return (
    <div className="wf-srv">
      <div className="wf-dash">
        <div className="wf-sgrid">
          <div className="wf-scard wf-span2">
            <small>Data uploaded today</small>
            <div className="wf-dotrow">
              <DotNum text={tbShown.toFixed(2)} size={5} />
              <span>TB</span>
            </div>
            <DotSpark values={hist} color="#60a5fa" />
            <small className="wf-mute">
              Network in {net.inG} Gb/s · out {net.outG} Gb/s
            </small>
          </div>
          <div className="wf-scard">
            <small>Uptime</small>
            <DotNum text={String(daysShown)} size={4} color="#a3e635" />
            <small className="wf-mute">days · {up.text.split(', ')[1]} h</small>
          </div>
          <div className="wf-scard">
            <small>Hosts online</small>
            <DotNum text={String(hostsShown)} size={4} color="#a3e635" />
            <small className="wf-mute">of {HOSTS.length} · BLR DC</small>
          </div>
        </div>

        <div className="wf-scard wf-rings">
          <Ring value={avg('cpu')} label="CPU" sub="cluster avg" wobble={4} spin={1.2} />
          <Ring value={avg('mem')} label="Memory" sub="cluster avg" wobble={2} spin={2.2} />
          <Ring value={avg('disk')} label="Storage" sub="used" wobble={1.6} spin={3.5} />
        </div>

        <div className="wf-scard">
          <div className="wf-shead">
            <b>GPU hours · today</b>
            <small>A100 pool</small>
          </div>
          <div className="wf-legend">
            {gpu.series.map((s, i) => (
              <span key={s}>
                <i style={{ background: colors[i] }} />
                {s}
              </span>
            ))}
          </div>
          <div className="wf-stack">
            {gpu.hours.map((h, i) => (
              <div key={i} title={`${String(i).padStart(2, '0')}:00`} className={i === hourNow ? 'wf-live' : ''} style={{ animationDelay: `${i * 35}ms` }}>
                {h.map((v, j) => (
                  <i key={j} style={{ height: `${(v / maxGpu) * 100}%`, background: colors[j] }} />
                ))}
              </div>
            ))}
          </div>
          <div className="wf-axis">
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>23</span>
          </div>
        </div>

        <div className="wf-scard">
          <div className="wf-shead">
            <b>Medicines dispensed today</b>
            <small>{med.branches} branch pharmacies</small>
          </div>
          <div className="wf-dotrow">
            <DotNum text={lakhShown.toFixed(1)} size={3} color="#a3e635" />
            <span>lakh ₹ sold</span>
          </div>
          {med.rows.map((d) => (
            <div key={d.name} className="wf-dis">
              <span>
                {d.name} <em>{d.cls}</em>
              </span>
              <i style={{ width: `${(d.k / maxMed) * 100}%` }} />
              <b title={lakh(d.inr)}>{d.k.toFixed(1)}k</b>
            </div>
          ))}
          <small className="wf-mute">Units sold, thousands</small>
        </div>

        <div className="wf-scard">
          <div className="wf-shead">
            <b>Hosts</b>
            <small>live</small>
          </div>
          <table className="wf-hosts">
            <thead>
              <tr>
                <th>Host</th>
                <th>CPU</th>
                <th>Mem</th>
                <th>Temp</th>
              </tr>
            </thead>
            <tbody>
              {hosts.map((h) => (
                <tr key={h.name}>
                  <td>
                    <span className={`wf-hled ${h.cpu > 90 ? 'hot' : ''}`} />
                    {h.name}
                  </td>
                  <td>
                    <span className="wf-cpu" style={{ width: `${h.cpu * 0.4}px`, background: h.cpu > 90 ? '#f97316' : '#3f6212' }} />
                    {h.cpu}%
                  </td>
                  <td>{h.mem}%</td>
                  <td>{h.temp}°C</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="wf-scard wf-research">
          <div key={ri} className="wf-swap">
            <small>{research[0]}</small>
            <b>{research[1]}</b>
          </div>
        </div>
      </div>
      <Terminal now={now} check={check} checkOffice={checkOffice} onUnlock={onUnlock} onOffice={onOffice} />
    </div>
  )
}

function Terminal({
  now,
  check,
  checkOffice,
  onUnlock,
  onOffice,
}: {
  now: number
  check: (s: string) => Promise<boolean>
  checkOffice: (s: string) => Promise<boolean>
  onUnlock: () => void
  onOffice: () => void
}) {
  const [out, setOut] = useState<string[]>(['COHA ops console · type "help" for commands'])
  const [cmd, setCmd] = useState('')
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    boxRef.current?.scrollTo(0, boxRef.current.scrollHeight)
  }, [out.length])

  // Output is queued so a slow command (ping) finishes before the next one prints.
  const busyUntil = useRef(0)
  const stream = (lines: string[], gap = 260) => {
    const start = Math.max(Date.now(), busyUntil.current)
    busyUntil.current = start + lines.length * gap
    lines.forEach((l, i) => setTimeout(() => setOut((o) => [...o, l].slice(-80)), start - Date.now() + (gap ? (i + 1) * gap : 0)))
  }
  const print = (lines: string[]) => stream(lines, 0)

  const run = async (e: React.FormEvent) => {
    e.preventDefault()
    const raw = cmd
    setCmd('')
    if (!raw.trim()) return
    if (await check(raw)) return onUnlock()
    if (await checkOffice(raw)) {
      print(['$ ********', 'opening Office Point…'])
      return onOffice()
    }
    const [c, ...args] = raw.trim().split(/\s+/)
    const arg = args.join(' ')
    const hosts = hostStats(now)
    print([`$ ${raw.trim()}`])
    switch (c.toLowerCase()) {
      case 'help':
        return print(['status  uptime  ping <host>  curl <url>  top  df  free  nvidia-smi  hosts  date  whoami  clear'])
      case 'clear':
        busyUntil.current = 0
        return setOut([])
      case 'status':
        return stream([
          ...hosts.map((h) => `${h.up ? '● active ' : '○ degraded'}  ${h.name.padEnd(20)} cpu ${String(h.cpu).padStart(2)}%  mem ${String(h.mem).padStart(2)}%`),
          `${hosts.filter((h) => h.up).length}/${hosts.length} services healthy · checked ${hm24(now)} IST`,
        ], 140)
      case 'uptime': {
        const l = hosts.reduce((a, h) => a + h.cpu, 0) / hosts.length / 25
        return print([` ${hm24(now)}:${String(new Date(now).getSeconds()).padStart(2, '0')} up ${uptime(now).text}, 14 users, load average: ${l.toFixed(2)}, ${(l * 0.93).toFixed(2)}, ${(l * 0.88).toFixed(2)}`])
      }
      case 'ping': {
        const host = arg || 'prod-api-01'
        const ip = `10.42.${(host.length * 7) % 255}.${(host.charCodeAt(0) * 3) % 255}`
        const ms = () => (0.3 + Math.random() * (host.includes('.') ? 18 : 1.6)).toFixed(3)
        return stream([`PING ${host} (${ip}) 56(84) bytes of data.`, ...[1, 2, 3, 4].map((i) => `64 bytes from ${ip}: icmp_seq=${i} ttl=63 time=${ms()} ms`), `--- ${host} ping statistics ---`, '4 packets transmitted, 4 received, 0% packet loss'], 500)
      }
      case 'curl': {
        const url = args.find((a) => !a.startsWith('-')) ?? ''
        if (!url) return print(['curl: try "curl https://prod-api-01/health"'])
        const path = url.replace(/^https?:\/\/[^/]+/, '') || '/'
        const body = /health/.test(path)
          ? `{"status":"ok","uptime_s":${Math.floor((now - Date.UTC(2026, 10, 2, 3, 30)) / 1000)},"db":"ok","queue":"ok"}`
          : /metrics/.test(path)
            ? `{"cpu":${hosts[0].cpu},"mem":${hosts[0].mem},"rps":${200 + Math.floor(Math.random() * 400)}}`
            : '{"service":"coha-api","version":"2.41.3"}'
        return stream([`HTTP/1.1 200 OK`, `content-type: application/json`, `x-response-time: ${(8 + Math.random() * 40).toFixed(1)}ms`, '', body], 200)
      }
      case 'top':
        return stream([
          `top - ${hm24(now)} up ${uptime(now).d} days, load ${(hosts[0].cpu / 25).toFixed(2)}`,
          '  PID USER      %CPU %MEM COMMAND',
          ` 2141 etl       ${(hosts[3].cpu * 0.6).toFixed(1).padStart(4)}  12.4 python3 ingest.py`,
          ` 3307 postgres  ${(hosts[2].cpu * 0.4).toFixed(1).padStart(4)}  21.8 postgres: writer`,
          ` 4410 api       ${(hosts[0].cpu * 0.3).toFixed(1).padStart(4)}   6.2 node server.js`,
          ` 5120 ml        ${(hosts[4].cpu * 0.7).toFixed(1).padStart(4)}  33.0 triton-server`,
        ], 120)
      case 'df':
        return stream(['Filesystem      Size  Used Avail Use% Mounted on', ...hosts.slice(0, 4).map((h) => `/dev/nvme0n1p2  2.0T  ${((h.disk / 100) * 2).toFixed(1)}T  ${(2 - (h.disk / 100) * 2).toFixed(1)}T  ${h.disk}% /data (${h.name})`)], 120)
      case 'free':
        return print(['               total   used   free', `Mem:           256Gi  ${Math.round(hosts[2].mem * 2.56)}Gi  ${256 - Math.round(hosts[2].mem * 2.56)}Gi`, 'Swap:           16Gi    1Gi   15Gi'])
      case 'nvidia-smi':
        return stream(['GPU  Name        Util  Mem        Temp', ...[0, 1, 2, 3].map((i) => `${i}    A100-80GB   ${Math.min(99, hosts[4].cpu - i * 3)}%   ${60 + i * 4}GiB/80GiB  ${hosts[4].temp - i}°C`)], 140)
      case 'hosts':
        return print(HOSTS.map((h) => `  ${h}`))
      case 'date':
        return print([`${new Date(now).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })} ${hm24(now)} IST`])
      case 'whoami':
        return print(['ops-engineer'])
      default:
        return print([`${c}: command not found`])
    }
  }

  return (
    <div className="wf-code" onClick={() => inputRef.current?.focus()}>
      <div className="wf-term" ref={boxRef}>
        {out.map((l, i) => (
          <div key={i} className={/^\$ /.test(l) ? 'cmd' : /200 OK|● active|healthy|0% packet loss/.test(l) ? 'ok' : ''}>
            {l}
          </div>
        ))}
      </div>
      <form className="wf-prompt" onSubmit={run}>
        <span>ops@coha $</span>
        <input
          ref={inputRef}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          placeholder="type a command"
          enterKeyHint="go"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Terminal"
        />
      </form>
    </div>
  )
}

/* ---------- Office Point ---------- */

const ENTRIES: { kind: WorkKind; label: string; needs: S['status'][] }[] = [
  { kind: 'login', label: 'Log in', needs: ['off'] },
  { kind: 'logout', label: 'Log off', needs: ['working', 'break', 'meeting', 'outreach'] },
  { kind: 'break_start', label: 'Break start', needs: ['working'] },
  { kind: 'break_end', label: 'Break end', needs: ['break'] },
  { kind: 'meeting_start', label: 'Meeting start', needs: ['working'] },
  { kind: 'meeting_end', label: 'Meeting end', needs: ['meeting'] },
  { kind: 'outreach_start', label: 'Branch outreach · time on', needs: ['working'] },
  { kind: 'outreach_end', label: 'Branch outreach · time off', needs: ['outreach'] },
]

const ENDED: Partial<Record<WorkKind, string>> = { login: 'you logged off', break_start: 'the break ended', meeting_start: 'the meeting ended', outreach_start: 'the outreach ended' }
const PAIR: Partial<Record<WorkKind, WorkKind>> = { login: 'logout', break_start: 'break_end', meeting_start: 'meeting_end', outreach_start: 'outreach_end' }

const LABELS: Record<WorkKind, string> = {
  login: 'Log in',
  logout: 'Log off',
  break_start: 'Break start',
  break_end: 'Break end',
  meeting_start: 'Meeting start',
  meeting_end: 'Meeting end',
  outreach_start: 'Branch outreach on',
  outreach_end: 'Branch outreach off',
  leave_approved: 'Leave approved',
  leave_rejected: 'Leave rejected',
}

/** Admin-only: send alerts as DCM, HR or PM, and make every work-log entry. Opened by its own codeword. */
function OfficePoint({
  events,
  log,
  saveDay,
  send,
  onClose,
}: {
  events: WorkEvent[]
  log: (k: WorkKind, at?: number, note?: string) => Promise<void>
  saveDay: (key: string, entries: WorkEvent[]) => Promise<void>
  send: (p: Ping) => void
  onClose: () => void
}) {
  const [role, setRole] = useState(OFFICE_SENDERS[0].role)
  const [text, setText] = useState('')
  const [replies, setReplies] = useState(true)
  const [time, setTime] = useState(() => hm24())
  const [until, setUntil] = useState('')
  const today = istNow().key.split('-').map(Number)
  const [leave, setLeave] = useState({ d: today[2], m: today[1], y: today[0] })
  const [msg, setMsg] = useState('')
  const [leaveMsg, setLeaveMsg] = useState('')
  const [sendMsg, setSendMsg] = useState('')
  const sender = OFFICE_SENDERS.find((s) => s.role === role)!

  // Work log: pick any day from 9 Dec 2026 (the sheet start) up to today, and any time on it.
  const days: string[] = []
  for (let t = Date.now(); t >= RESET_AT; t -= 864e5) days.push(istNow(new Date(t)).key)
  const [dayK, setDayK] = useState(days[0])
  const fmtDay = (k: string) => {
    const [y, m, d] = k.split('-').map(Number)
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
    return `${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}-${y} ${wd}`
  }
  const at = () => {
    const [h, m] = time.split(':').map(Number)
    const k = dayK.split('-').map(Number)
    return Date.UTC(k[0], k[1] - 1, k[2], h, m) - 5.5 * 3600e3
  }
  const entries = dayEntries(events, dayK)
  const curAt = statusOf(entries.filter((e) => e.at <= at())).status
  const fix = (e: WorkEvent) => `That doesn't fit with the ${LABELS[e.kind]} at ${hm24(e.at)}. Remove or change that entry first.`

  const doEntry = async (kind: WorkKind, label: string) => {
    const t = at()
    if (t > Date.now() + 60000) return setMsg('That time is still ahead. Pick the current time or earlier.')
    const endKind = PAIR[kind]
    let tEnd = 0
    if (endKind && until) {
      const [h, m] = until.split(':').map(Number)
      const k = dayK.split('-').map(Number)
      tEnd = Date.UTC(k[0], k[1] - 1, k[2], h, m) - 5.5 * 3600e3
      if (tEnd <= t) return setMsg('"Until" must be later than the start time.')
      if (tEnd > Date.now() + 60000) return setMsg('"Until" is still ahead. Leave it empty and add the end when it happens.')
    }
    const add: WorkEvent[] = []
    if (kind === 'logout') {
      if (curAt === 'break') add.push({ at: t, kind: 'break_end' })
      if (curAt === 'meeting') add.push({ at: t, kind: 'meeting_end' })
      if (curAt === 'outreach') add.push({ at: t, kind: 'outreach_end' })
    }
    add.push({ at: t + add.length, kind })
    if (endKind && tEnd) add.push({ at: tEnd, kind: endKind })
    const next = [...entries, ...add].sort((a, b) => a.at - b.at)
    const bad = badEntry(next)
    if (bad) {
      if (endKind && !tEnd && entries.some((e) => e.at > t))
        return setMsg(`There are later entries on this day. Set "Until" to when ${ENDED[kind]}, then try again. To change an existing time, tap ✎ on that entry.`)
      return setMsg(fix(bad))
    }
    await saveDay(dayK, next)
    setMsg(`${label} saved for ${fmtDay(dayK)} at ${time}${endKind && tEnd ? `, until ${until}` : ''}.`)
    setUntil('')
  }
  const remove = async (e: WorkEvent) => {
    // Remove whole pairs so the day still reads correctly: a break with its end, a session with everything in it.
    const sorted = [...entries].sort((a, b) => a.at - b.at)
    const i = sorted.indexOf(e)
    const drop = new Set<WorkEvent>([e])
    const startOf = Object.entries(PAIR).find(([, v]) => v === e.kind)?.[0] as WorkKind | undefined
    if (e.kind === 'login') {
      for (let j = i + 1; j < sorted.length; j++) {
        drop.add(sorted[j])
        if (sorted[j].kind === 'logout') break
      }
    } else if (e.kind === 'logout') {
      { const nx = sorted[i + 1]; if (nx && nx.kind === "login") drop.add(nx) }
    } else if (PAIR[e.kind]) {
      const end = sorted.slice(i + 1).find((x) => x.kind === PAIR[e.kind] || x.kind === 'logout')
      if (end && end.kind === PAIR[e.kind]) drop.add(end)
    } else if (startOf) {
      const start = sorted.slice(0, i).reverse().find((x) => x.kind === startOf)
      if (start) drop.add(start)
    }
    const next = entries.filter((x) => !drop.has(x))
    const bad = badEntry(next)
    if (bad) return setMsg(`Removing it would leave the ${LABELS[bad.kind]} at ${hm24(bad.at)} out of order. Remove that one too, or remove from the latest entry back.`)
    await saveDay(dayK, next)
    setMsg(drop.size > 1 ? `Removed ${[...drop].map((x) => `${LABELS[x.kind]} ${hm24(x.at)}`).join(', ')}.` : `Removed ${LABELS[e.kind]} at ${hm24(e.at)}.`)
  }
  const [moving, setMoving] = useState<WorkEvent | null>(null)
  const startMove = (e: WorkEvent) => {
    setMoving(e)
    setTime(hm24(e.at))
    setMsg(`Changing ${LABELS[e.kind]} (${hm24(e.at)}). Pick the new time and tap Save.`)
  }
  const saveMove = async () => {
    if (!moving) return
    const t = at()
    if (t > Date.now() + 60000) return setMsg('That time is still ahead. Pick the current time or earlier.')
    const next = entries.map((x) => (x === moving ? { ...x, at: t } : x)).sort((a, b) => a.at - b.at)
    const bad = badEntry(next)
    if (bad) return setMsg(`At ${time} it would clash with the ${LABELS[bad.kind]} at ${hm24(bad.at)}.`)
    await saveDay(dayK, next)
    setMsg(`${LABELS[moving.kind]} moved to ${time}.`)
    setMoving(null)
  }
  const doLeave = async (approved: boolean) => {
    const dim = new Date(Date.UTC(leave.y, leave.m, 0)).getUTCDate()
    if (leave.d > dim) return setLeaveMsg('That date does not exist.')
    const label = `${String(leave.d).padStart(2, '0')}-${String(leave.m).padStart(2, '0')}-${leave.y}`
    await log(approved ? 'leave_approved' : 'leave_rejected', Date.now(), `Leave for ${label}`)
    setLeaveMsg(`Leave for ${label} ${approved ? 'approved' : 'rejected'}.`)
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  const [hh, mm] = time.split(':')
  const sel = (value: string | number, options: (string | number)[], onPick: (v: string) => void, label: string) => (
    <select aria-label={label} value={value} onChange={(e) => onPick(e.target.value)}>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  )
  const doSend = (e: React.FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    send({
      from: sender.role,
      title: `${sender.role} · ${sender.title}`,
      body,
      topic: '',
      role: sender.title,
      starred: true,
      noReply: replies ? undefined : 'Replies are turned off for this message.',
    })
    setText('')
    setSendMsg(`Alert sent as ${sender.role}.`)
  }

  return (
    <div className="wf-thread wf-office">
      <header>
        <button onClick={onClose} aria-label="Back">←</button>
        <div>
          <b>Office Point</b>
          <small>Only on this device</small>
        </div>
      </header>
      <div className="wf-obody">
        <form className="wf-card" onSubmit={doSend}>
          <small>Send an alert</small>
          <div className="wf-seg">
            {OFFICE_SENDERS.map((s) => (
              <button type="button" key={s.role} className={role === s.role ? 'wf-on' : ''} onClick={() => setRole(s.role)}>
                {s.role}
              </button>
            ))}
          </div>
          <small className="wf-mute">
            Sent as {sender.role} ({sender.title}). Shows with a ★.
          </small>
          <textarea rows={3} maxLength={300} placeholder="Message" value={text} onChange={(e) => setText(e.target.value)} />
          <label className="wf-check">
            <input type="checkbox" checked={replies} onChange={(e) => setReplies(e.target.checked)} />
            <span>Allow replies</span>
          </label>
          <button type="submit" className="wf-act primary">Send alert</button>
          {sendMsg && <p className="wf-omsg">{sendMsg}</p>}
        </form>

        <div className="wf-card wf-wide">
          <small>Work log</small>
          <div className="wf-field">
            Date
            <span className="wf-sel">
              <select aria-label="Date" value={dayK} onChange={(e) => (setDayK(e.target.value), setMsg(''), setMoving(null))}>
                {days.map((k) => (
                  <option key={k} value={k}>
                    {fmtDay(k)}
                  </option>
                ))}
              </select>
            </span>
          </div>
          <div className="wf-field">
            Time (24 h)
            <span className="wf-sel">
              {sel(hh, Array.from({ length: 24 }, (_, i) => pad(i)), (v) => setTime(`${v}:${mm}`), 'Hour')}:
              {sel(mm, Array.from({ length: 60 }, (_, i) => pad(i)), (v) => setTime(`${hh}:${v}`), 'Minute')}
              <button type="button" className="wf-now" onClick={() => (setDayK(days[0]), setTime(hm24()))}>Now</button>
            </span>
          </div>
          <div className="wf-field">
            Until (optional)
            <span className="wf-sel">
              {sel(until ? until.split(':')[0] : '--', ['--', ...Array.from({ length: 24 }, (_, i) => pad(i))], (v) => setUntil(v === '--' ? '' : `${v}:${until ? until.split(':')[1] : '00'}`), 'Until hour')}:
              {sel(until ? until.split(':')[1] : '--', ['--', ...Array.from({ length: 60 }, (_, i) => pad(i))], (v) => setUntil(v === '--' ? '' : `${until ? until.split(':')[0] : hh}:${v}`), 'Until minute')}
            </span>
          </div>
          <small className="wf-mute">
            For Log in, Break, Meeting or Branch outreach on an earlier time, set Until to add the end too.
          </small>
          <small className="wf-mute">
            At this time: {({ off: 'logged off', working: 'working', break: 'on break', meeting: 'in a meeting', outreach: 'on branch outreach' } as const)[curAt]}
          </small>
          {moving ? (
            <div className="wf-ogrid">
              <button type="button" className="wf-act primary" onClick={saveMove}>Save new time</button>
              <button type="button" className="wf-act" onClick={() => (setMoving(null), setMsg(''))}>Cancel</button>
            </div>
          ) : (
            <div className="wf-ogrid">
              {ENTRIES.map((x) => (
                <button key={x.kind} type="button" className="wf-act" disabled={!x.needs.includes(curAt)} onClick={() => doEntry(x.kind, x.label)}>
                  {x.label}
                </button>
              ))}
            </div>
          )}
          {msg && <p className="wf-omsg">{msg}</p>}
          <div className="wf-olist">
            <small>Entries on {fmtDay(dayK)}</small>
            {entries.length === 0 && <p className="wf-mute">No entries yet.</p>}
            {entries.map((e) => (
              <div key={`${e.at}-${e.kind}`} className="wf-orow">
                <b>{hm24(e.at)}</b>
                <span>{LABELS[e.kind]}</span>
                <button type="button" aria-label={`Change time of ${LABELS[e.kind]} at ${hm24(e.at)}`} onClick={() => startMove(e)}>✎</button>
                <button type="button" aria-label={`Remove ${LABELS[e.kind]} at ${hm24(e.at)}`} onClick={() => remove(e)}>✕</button>
              </div>
            ))}
          </div>
        </div>

        <div className="wf-card wf-wide">
          <small>Leave</small>
          <div className="wf-field">
            Leave date
            <span className="wf-sel">
              {sel(pad(leave.d), Array.from({ length: 31 }, (_, i) => pad(i + 1)), (v) => setLeave((l) => ({ ...l, d: Number(v) })), 'Day')}-
              {sel(pad(leave.m), Array.from({ length: 12 }, (_, i) => pad(i + 1)), (v) => setLeave((l) => ({ ...l, m: Number(v) })), 'Month')}-
              {sel(leave.y, [today[0], today[0] + 1], (v) => setLeave((l) => ({ ...l, y: Number(v) })), 'Year')}
            </span>
          </div>
          <div className="wf-ogrid">
            <button type="button" className="wf-act primary" onClick={() => doLeave(true)}>Approve</button>
            <button type="button" className="wf-act danger" onClick={() => doLeave(false)}>Reject</button>
          </div>
          {leaveMsg && <p className="wf-omsg">{leaveMsg}</p>}
        </div>
      </div>
    </div>
  )
}

/** Reply to a colleague's alert. Their answers are made up on the device; nothing is stored or sent. */
function Thread({ p, onClose }: { p: Ping; onClose: () => void }) {
  const [msgs, setMsgs] = useState<{ me: boolean; text: string }[]>([{ me: false, text: p.body }])
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    endRef.current?.scrollIntoView()
  }, [msgs.length, typing])
  const send = (e: React.FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    setText('')
    setMsgs((m) => [...m, { me: true, text: t }])
    setTyping(true)
    setTimeout(() => {
      setTyping(false)
      setMsgs((m) => [...m, { me: false, text: colleagueReply(p, t) }])
    }, 1200 + Math.random() * 1500)
  }
  return (
    <div className="wf-thread">
      <header>
        <button onClick={onClose} aria-label="Back">←</button>
        <span className="wf-av">{p.from[0]}</span>
        <div>
          <b>
            {p.starred && <span className="wf-star">★ </span>}
            {p.from}
          </b>
          <small>{p.role ? p.role : p.system ? `${p.title.split(' · ')[1]} · automated` : p.topic ? `#ops · ${p.topic}` : '#data-quality'}</small>
        </div>
      </header>
      <div className="wf-msgs">
        {msgs.map((m, i) => (
          <div key={i} className={m.me ? 'me' : 'them'}>
            {m.text}
          </div>
        ))}
        {typing && <div className="them wf-typing">typing…</div>}
        <div ref={endRef} />
      </div>
      {p.noReply ? (
        <p className="wf-locked">🔒 {p.noReply}</p>
      ) : (
        <form onSubmit={send}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Reply to ${p.from.split(' ')[0]}`} autoComplete="off" />
          <button type="submit">Send</button>
        </form>
      )}
    </div>
  )
}
