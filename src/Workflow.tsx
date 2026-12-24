import { useEffect, useRef, useState } from 'react'
import { getWfName, getWfPlace, setWfName, setWfPlace } from './lib/wfName'
import { colleagueReply, istNow, OFFICE_SENDERS, randomPing, teamNow, workforce, type Ping } from './lib/workflowData'
import { dataUploaded, medicineSales, gpuBreakdown, hostStats, network, RESEARCH, uptime, HOSTS } from './lib/serverData'
import {
  addEvent,
  badEntry,
  dayEntries,
  RESET_AT,
  setDay,
  fmtH,
  fmtMin,
  fmtTimer,
  lastLogout,
  loadEvents,
  periodSummary,
  RESET_NOTE,
  shownEvents,
  statusOf,
  syncEvents,
  trackedStats,
  dayLimits,
  periodTips,
  type View,
  type WorkEvent,
  type WorkKind,
} from './lib/workLog'
import './workflow.css'

type S = ReturnType<typeof trackedStats>
type Tab = 'overview' | 'activity' | 'team' | 'server'
type FeedItem = Ping & { ago: string }

const SENT_KEY = 'marconi.officeAlerts.v2' // v2: designation only, no names
try {
  // Old test data: alerts that carried names, and the cleared activity history.
  localStorage.removeItem('marconi.officeAlerts')
  localStorage.removeItem('marconi.workEvents')
} catch {
  /* storage unavailable */
}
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

  const [unread, setUnread] = useState(0)
  const show = (p: Ping) => {
    setPing(p)
    setUnread((n) => n + 1)
    setFeed((f) => [{ ...p, ago: hm24() }, ...f].slice(0, 40))
    setTimeout(() => setPing((cur) => (cur === p ? null : cur)), p.readOnly ? 8000 : 6000)
  }
  // Real alerts (urgent ping, new message, conference invite) arrive while locked: shown read-only, never tappable.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ title: string; body: string }>).detail
      show({ from: 'COHA', title: d.title, body: d.body, topic: '', system: true, readOnly: true, noReply: 'Read-only alert.' })
    }
    window.addEventListener('wf-alert', on)
    return () => window.removeEventListener('wf-alert', on)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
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

  const [wfName, setWfNameState] = useState(getWfName)
  const [wfPlace, setWfPlaceState] = useState(getWfPlace)
  useEffect(() => {
    const on = () => (setWfNameState(getWfName()), setWfPlaceState(getWfPlace()))
    window.addEventListener('wf-name', on)
    return () => window.removeEventListener('wf-name', on)
  }, [])
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null)
  const swipe = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const lastSwipe = useRef(0)
  const swipeDone = () => Date.now() - lastSwipe.current < 250
  return (
    <div className="wf">
      {open && <Thread p={open} onClose={() => setOpen(null)} />}
      {office && <OfficePoint events={events} log={log} saveDay={saveDay} send={sendOffice} onClose={() => setOffice(false)} />}
      <div
        className={`wf-ping ${ping ? "show" : ""} ${ping?.readOnly ? "ro" : ""} ${drag ? "drag" : ""}`}
        style={drag ? { transform: `translate(${drag.dx}px, ${Math.min(0, drag.dy)}px)`, opacity: Math.max(0.2, 1 - Math.max(Math.abs(drag.dx), -drag.dy) / 220) } : undefined}
        // Swipe left, right or up to dismiss.
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY, moved: false }
          ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
        }}
        onPointerMove={(e) => {
          const st = swipe.current
          if (!st) return
          const dx = e.clientX - st.x
          const dy = e.clientY - st.y
          if (Math.abs(dx) > 6 || dy < -6) st.moved = true
          if (st.moved) {
            lastSwipe.current = Date.now()
            setDrag({ dx, dy })
          }
        }}
        onPointerUp={(e) => {
          const st = swipe.current
          swipe.current = null
          setDrag(null)
          if (!st?.moved) return
          const dx = e.clientX - st.x
          const dy = e.clientY - st.y
          if (Math.abs(dx) > 70 || dy < -35) setPing(null)
        }}
        onPointerCancel={() => ((swipe.current = null), setDrag(null))}
        onClick={() => {
          if (swipeDone()) return
          if (ping && !ping.readOnly) setOpen(ping)
          setPing(null)
        }}
      >
        {ping?.readOnly ? (
          <span className="wf-sev" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 3 2 21h20L12 3Z" fill="currentColor" /><path d="M12 10v5M12 17.6v.4" stroke="#2a0606" strokeWidth="2.2" strokeLinecap="round" /></svg>
          </span>
        ) : (
          <span className={`wf-dot ${ping?.starred ? 'wf-dot-star' : ''}`} />
        )}
        <div>
          <b>
            {ping?.starred && <span className="wf-star">★ </span>}
            {ping?.title}
          </b>
          <small>{ping?.body}</small>
        </div>
      </div>
      <header className="wf-top">
        <Logo />
        <div className="wf-brand">
          <b>COHA</b>
          <span>{wfName}</span>
        </div>
        <span className="wf-sp" />
        <button className="wf-bell" aria-label={`Alerts, ${unread} new`} onClick={() => (setTab('team'), setUnread(0))}>
          <Icon name="bell" />
          {unread > 0 && <i>{unread > 9 ? '9+' : unread}</i>}
        </button>
      </header>
      <nav className="wf-tabs">
        {(['overview', 'activity', 'team', 'server'] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? 'wf-on' : ''} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>
      <main className={`wf-body ${full ? 'wf-codebody' : ''}`}>
        {tab === 'overview' && <Overview s={s} present={present} now={now.getTime()} ended={lastLogout(events)} lim={dayLimits(events, s.dayKey, now.getTime())} place={wfPlace} />}
        {tab === 'activity' && <Activity events={events} />}
        {tab === 'team' && <Team feed={feed} now={now} onOpen={setOpen} />}
        {tab === 'server' && <Server now={now.getTime()} check={check} checkOffice={checkOffice} onUnlock={onUnlock} onOffice={() => setOffice(true)} />}
      </main>
    </div>
  )
}

const ICONS: Record<string, string> = {
  bell: 'M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1z',
  people: 'M16 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3zm0 2c-2.7 0-8 1.3-8 4v2h10v-2c0-1 .4-2 1.1-2.8A13 13 0 0 0 8 13zm8 0c-.5 0-1 0-1.6.1A4.4 4.4 0 0 1 16 17v2h8v-2c0-2.7-5.3-4-8-4z',
  clock: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 10.4 3.5 2.1-.8 1.3L11 13V7h2z',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm-1 7V3.5L18.5 9zM8 13h8v2H8zm0 4h8v2H8z',
  cup: 'M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6zm13 1h1.5a2.5 2.5 0 0 1 0 5H17v-2h1.5a.5.5 0 0 0 0-1H17zM6 3h2v3H6zm4-1h2v4h-2zm4 1h2v3h-2z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  chat: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2z',
  pin: 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 14.5 9 2.5 2.5 0 0 1 12 11.5z',
  trend: 'M3 17.5 9 11.5l4 4 7-7V12h2V5h-7v2h3.6L13 12.6l-4-4-7.4 7.4z',
}
function Icon({ name }: { name: string }) {
  return (
    <svg className="wf-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}

/** The COHA mark. A custom logo can be set in Office Point; it is kept on this device. */
export const LOGO_KEY = 'marconi.wfLogo'
function Logo() {
  const [src, setSrc] = useState(() => {
    try {
      return localStorage.getItem(LOGO_KEY)
    } catch {
      return null
    }
  })
  useEffect(() => {
    const on = () => setSrc(localStorage.getItem(LOGO_KEY))
    window.addEventListener('wf-logo', on)
    return () => window.removeEventListener('wf-logo', on)
  }, [])
  return src ? <img className="wf-logo" src={src} alt="" /> : <span className="wf-logo">C</span>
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

/** Numbers bold, units (h, m, %, of…) thin: "11h 0m" → 11 h 0 m with light units. */
function U({ v }: { v: string | number }) {
  const parts = String(v).split(/(\d+(?:[.,:]\d+)*)/)
  return (
    <>
      {parts.map((p, i) => (p === '' ? null : /^\d/.test(p) ? <span key={i} className="wf-n">{p}</span> : <span key={i} className="wf-u">{p}</span>))}
    </>
  )
}

function Overview({ s, present, now, ended, lim, place }: { s: S; present: number; now: number; ended: string | null; lim: { extraBreak: number; overtime: number }; place: string }) {
  const pct = (present - 20) / 100
  const maxG = Math.max(1, ...s.growth)
  const card = (icon: string, label: string, value: string | number, foot?: React.ReactNode, tint = '') => (
    <div className={`wf-card ${tint ? `tint-${tint}` : ''}`}>
      <small className="wf-lbl">
        <Icon name={icon} /> {label}
      </small>
      <b><U v={value} /></b>
      {foot}
    </div>
  )
  return (
    <>
      <Clock s={s} now={now} ended={ended} />
      <div className="wf-grid">
        <div className="wf-card">
          <small className="wf-lbl">
            <Icon name="people" /> At the office now
          </small>
          <div className="wf-gwrap">
            <svg viewBox="0 0 120 70" className="wf-gauge">
              <path d="M12 62a48 48 0 0 1 96 0" stroke="var(--wf-s3)" strokeWidth="8" fill="none" strokeLinecap="round" />
              <path d="M12 62a48 48 0 0 1 96 0" stroke="var(--wf-primary)" strokeWidth="8" fill="none" strokeLinecap="round" pathLength={100} strokeDasharray={`${pct * 100} 100`} />
            </svg>
            <b className="wf-gnum">{present}</b>
          </div>
          <small className="wf-mute wf-c">of 120 · {place}</small>
        </div>
        <div className="wf-card">
          <small className="wf-lbl">
            <Icon name="clock" /> {s.dayLabel === 'Today' ? 'Shift today' : 'Last shift'}
          </small>
          <div className="wf-shift">
            <span>
              <small>In</small>
              <b>{s.loggedIn}</b>
            </span>
            <span>
              <small>Out</small>
              <b>{s.onShift ? '—' : s.loggedOut}</b>
            </span>
          </div>
          <small className="wf-mute">{s.onShift ? `On shift · ${fmtH(s.focusHours)} worked` : s.focusHours ? `${fmtH(s.focusHours)} worked` : 'No shift logged'}</small>
          {lim.overtime >= 15 && <small className="wf-warnline">! Overworked {fmtMin(lim.overtime)} extra</small>}
        </div>
      </div>
      <h3 className="wf-h">
        {s.dayLabel === 'Today' ? 'Today' : s.dayLabel}
      </h3>
      <div className="wf-grid">
        {card('doc', 'Records curated', s.curated, <em className={s.curatedDelta >= 0 ? 'wf-up' : 'wf-down'}>
            {s.curatedDelta >= 0 ? '▲' : '▼'} {Math.abs(s.curatedDelta)}% · {s.accuracy}% QA
          </em>, 'green')}
        {card('cup', 'Breaks', s.breaks, lim.extraBreak > 0 ? <small className="wf-warnline">! {fmtMin(lim.extraBreak)} extra break</small> : <small>{fmtMin(s.breakMins)} total</small>, lim.extraBreak > 0 ? 'red' : 'amber')}
        {card('chat', 'Meetings', s.discussions, <small>{fmtMin(s.meetingMins)} total</small>, 'violet')}
        {card('pin', 'Branch outreach', fmtMin(s.outreachMins), <small>{s.activities} workflow activities</small>, 'cyan')}
      </div>
      <div className="wf-card wf-wide">
        <div className="wf-shead">
          <small className="wf-lbl">
            <Icon name="trend" /> Hours worked · last 7 days
          </small>
          <em className={s.growthPct >= 0 ? 'wf-up' : 'wf-down'}>
            {s.growthPct >= 0 ? '▲' : '▼'} {Math.abs(s.growthPct)}% vs last week
          </em>
        </div>
        <div className="wf-bars">
          {s.growth.map((g, i) => (
            <div key={i} className={i === 6 ? 'wf-on' : ''}>
              <em>{g ? <U v={fmtH(g)} /> : ""}</em>
              <i style={{ height: `${Math.max(2, (g / maxG) * 100)}%` }} />
              <span>{i === 6 ? 'Today' : s.growthDays[i]}</span>
            </div>
          ))}
        </div>
        <small className="wf-mute">{fmtH(s.weekHours)} this week</small>
      </div>
    </>
  )
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "21-12-2026 – 27-12-2026" → "21 Dec – 27 Dec 2026" */
const prettyRange = (s: string) => {
  const parts = s.split(' – ').map((x) => x.match(/^(\d\d)-(\d\d)-(\d{4})$/))
  if (parts.every(Boolean)) {
    const f = (m: RegExpMatchArray) => `${Number(m[1])} ${MON[Number(m[2]) - 1]}`
    return parts.map((m) => f(m!)).join(' – ') + ` ${parts[parts.length - 1]![3]}`
  }
  return s
}

function Activity({ events }: { events: WorkEvent[] }) {
  const [view, setView] = useState<View>('week')
  const [offset, setOffset] = useState(0)
  const p = periodSummary(events, view, offset)
  const max = Math.max(0.01, ...p.rows.map((r) => r.hours))
  const tips = periodTips(events, p.start, p.end, offset === 0 ? { day: 'Today', week: 'This week', month: 'This month', year: 'This year' }[view] : offset === 1 ? { day: 'Yesterday', week: 'Last week', month: 'Last month', year: 'Last year' }[view] : prettyRange(p.label))
  const title =
    offset === 0
      ? { day: 'Today', week: 'This week', month: 'This month', year: 'This year' }[view]
      : offset === 1
        ? { day: 'Yesterday', week: 'Last week', month: 'Last month', year: 'Last year' }[view]
        : prettyRange(p.label)
  const stats: [string, string, string, number, number][] = [
    ['amber', 'cup', 'Breaks', p.breaks, p.breakMin],
    ['violet', 'chat', 'Meetings', p.meetings, p.meetingMin],
    ['cyan', 'pin', 'Outreach', p.outreach, p.outreachMin],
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
      <div className="wf-hero">
        <div className="wf-hero-top">
          <button aria-label="Previous" onClick={() => setOffset((o) => o + 1)}>‹</button>
          <div>
            <b>{title}</b>
            <small>{prettyRange(p.label)}</small>
          </div>
          <button aria-label="Next" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 1))}>›</button>
        </div>
        <div className="wf-hero-num"><U v={fmtH(p.hours)} /></div>
        <small className="wf-hero-sub">
          worked · {p.sessions} {p.sessions === 1 ? 'session' : 'sessions'}
        </small>
      </div>
      {tips.length > 0 && (
        <ul className="wf-tips">
          {tips.map((t, i) => (
            <li key={i} className={`wf-tip ${t.tone}`}>
              <i aria-hidden="true">{t.tone === 'warn' ? '!' : t.tone === 'ok' ? '✓' : 'i'}</i>
              <span>{t.text}</span>
            </li>
          ))}
        </ul>
      )}
      {p.beforeReset && <p className="wf-reset">{RESET_NOTE}</p>}
      <div className="wf-stats">
        {stats.map(([tint, icon, label, n, min]) => (
          <div key={label} className={`wf-stat tint-${tint}`}>
            <small className="wf-lbl">
              <Icon name={icon} /> {label}
            </small>
            <b>{n}</b>
            <small>{fmtMin(min)}</small>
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
                <em>{r.hours ? <U v={fmtH(r.hours)} /> : "—"}</em>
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
  const [pick, setPick] = useState<string | null>(null)
  const sel = team.find((m) => m.name === pick)
  const CODES: Record<string, string> = { 'Database Admin': 'DBA', 'Site Reliability Engineer': 'SRE', 'Storage Admin': 'STO', 'Security Analyst': 'SEC', 'Support Analyst': 'SUP', 'Data Analyst': 'DA', 'Data Engineer': 'DE', 'DevOps Engineer': 'OPS', 'QA Analyst': 'QA', 'App Developer': 'APP', 'ML Engineer': 'ML', 'Network Engineer': 'NET', 'ETL Developer': 'ETL', 'Curation Lead': 'CUR' }
  const short = (r: string) => CODES[r] ?? r.slice(0, 2).toUpperCase()
  return (
    <>
      <div className="wf-card">
        <div className="wf-shead">
          <small className="wf-lbl">
            <Icon name="people" /> Team currently working
          </small>
          <small className="wf-mute">{team.length} online</small>
        </div>
        <div className="wf-circles" role="list">
          {team.map((m) => (
            <button
              key={m.name}
              role="listitem"
              className={`wf-circle st-${m.state === 'Working' ? 'on' : m.state === 'In a meeting' ? 'meet' : 'busy'} ${pick === m.name ? 'wf-sel-on' : ''}`}
              aria-label={m.name}
              aria-pressed={pick === m.name}
              onClick={() => setPick((p) => (p === m.name ? null : m.name))}
            >
              {short(m.name)}
            </button>
          ))}
        </div>
        {sel && (
          <div className="wf-pick">
            <b>{sel.name}</b>
            <small>
              {sel.state} · {sel.task}
            </small>
          </div>
        )}
      </div>
      <h3 className="wf-h">Alerts</h3>
      <ul className="wf-feed">
        {feed.map((f, i) => (
          <li key={i} onClick={() => !f.readOnly && onOpen(f)} className={`${f.readOnly ? 'wf-ro' : 'wf-tap'} ${f.starred ? 'wf-starred' : ''} ${f.system ? 'wf-sys' : ''}`}>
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
            <b>GPU hours · last 24 h</b>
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
              <div key={i} title={`${gpu.labels[i]}:00`} className={i === 23 ? 'wf-live' : ''} style={{ animationDelay: `${i * 35}ms` }}>
                {h.map((v, j) => (
                  <i key={j} style={{ height: `${(v / maxGpu) * 100}%`, background: colors[j] }} />
                ))}
              </div>
            ))}
          </div>
          <div className="wf-axis">
            {[0, 6, 12, 18, 23].map((i) => (
              <span key={i}>{i === 23 ? 'now' : gpu.labels[i]}</span>
            ))}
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

type Kind = 'shift' | 'break' | 'meeting' | 'outreach'
const KINDS: { k: Kind; label: string; start: WorkKind; end: WorkKind }[] = [
  { k: 'shift', label: 'Shift', start: 'login', end: 'logout' },
  { k: 'break', label: 'Break', start: 'break_start', end: 'break_end' },
  { k: 'meeting', label: 'Meeting', start: 'meeting_start', end: 'meeting_end' },
  { k: 'outreach', label: 'Outreach', start: 'outreach_start', end: 'outreach_end' },
]
type Span = { kind: Kind; start: WorkEvent; end?: WorkEvent }

/** A day's entries as spans: a shift (log in to log off) and the breaks, meetings and outreach inside it. */
function spansOf(day: WorkEvent[]): Span[] {
  const out: Span[] = []
  const open: Partial<Record<Kind, Span>> = {}
  for (const e of [...day].sort((a, b) => a.at - b.at)) {
    const ks = KINDS.find((x) => x.start === e.kind)
    const ke = KINDS.find((x) => x.end === e.kind)
    if (ks) {
      const sp: Span = { kind: ks.k, start: e }
      open[ks.k] = sp
      out.push(sp)
    } else if (ke && open[ke.k]) {
      open[ke.k]!.end = e
      delete open[ke.k]
    }
  }
  return out
}

/** Quick actions for right now, by current status. */
const NOW_ACTIONS: Record<S['status'], { kind: WorkKind; label: string; main?: boolean }[]> = {
  off: [{ kind: 'login', label: 'Log in', main: true }],
  working: [
    { kind: 'break_start', label: 'Start break' },
    { kind: 'meeting_start', label: 'Start meeting' },
    { kind: 'outreach_start', label: 'Start outreach' },
    { kind: 'logout', label: 'Log off', main: true },
  ],
  break: [{ kind: 'break_end', label: 'End break', main: true }, { kind: 'logout', label: 'Log off' }],
  meeting: [{ kind: 'meeting_end', label: 'End meeting', main: true }, { kind: 'logout', label: 'Log off' }],
  outreach: [{ kind: 'outreach_end', label: 'End outreach', main: true }, { kind: 'logout', label: 'Log off' }],
}
const STATUS_TEXT: Record<S['status'], string> = { off: 'Logged off', working: 'Working', break: 'On break', meeting: 'In a meeting', outreach: 'On branch outreach' }

/** Admin-only: send alerts as DCM, HR or PM, keep the work log, decide leave and set the logo. Opened by its own codeword. */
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
  const todayParts = istNow().key.split('-').map(Number)
  const [leave, setLeave] = useState({ d: todayParts[2], m: todayParts[1], y: todayParts[0] })
  const [msg, setMsg] = useState('')
  const [leaveMsg, setLeaveMsg] = useState('')
  const [sendMsg, setSendMsg] = useState('')
  const sender = OFFICE_SENDERS.find((s) => s.role === role)!
  const pad = (n: number) => String(n).padStart(2, '0')
  const sel = (value: string | number, options: (string | number)[], onPick: (v: string) => void, label: string) => (
    <select aria-label={label} value={value} onChange={(e) => onPick(e.target.value)}>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  )
  const HOURS = Array.from({ length: 24 }, (_, i) => pad(i))
  const MINS = Array.from({ length: 60 }, (_, i) => pad(i))

  // ---- Right now (today)
  const todayKey = istNow().key
  const todayEntries = dayEntries(events, todayKey)
  const nowStatus = statusOf(todayEntries).status
  const doNow = async (kind: WorkKind, label: string) => {
    const t = Date.now()
    const add: WorkEvent[] = []
    if (kind === 'logout') {
      if (nowStatus === 'break') add.push({ at: t - 2, kind: 'break_end' })
      if (nowStatus === 'meeting') add.push({ at: t - 2, kind: 'meeting_end' })
      if (nowStatus === 'outreach') add.push({ at: t - 2, kind: 'outreach_end' })
    }
    add.push({ at: t, kind })
    await saveDay(todayKey, [...todayEntries, ...add])
    setMsg(`${label} at ${hm24(t)}.`)
  }

  // ---- Log book (any day from 9 Dec 2026 to today)
  const [back, setBack] = useState(0)
  const dayStart = (() => {
    const k = todayParts
    return Date.UTC(k[0], k[1] - 1, k[2] - back) - 5.5 * 3600e3
  })()
  const dayK = istNow(new Date(dayStart + 3600e3)).key
  const isToday = back === 0
  const canBack = dayStart - 864e5 >= RESET_AT
  const fmtDay = (k: string) => {
    const [y, m, d] = k.split('-').map(Number)
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
    return `${wd}, ${pad(d)}-${pad(m)}-${y}`
  }
  const entries = dayEntries(events, dayK)
  const spans = spansOf(entries)

  const [kind, setKind] = useState<Kind>('shift')
  const [from, setFrom] = useState(() => hm24(Date.now() - 3600e3))
  const [to, setTo] = useState(() => hm24())
  const [ongoing, setOngoing] = useState(false)
  const at = (hm: string) => {
    const [h, m] = hm.split(':').map(Number)
    return dayStart + (h * 60 + m) * 60000
  }
  const addSpan = async () => {
    const k = KINDS.find((x) => x.k === kind)!
    const a = at(from)
    const b = ongoing && isToday ? 0 : at(to)
    if (a > Date.now() + 60000 || b > Date.now() + 60000) return setMsg('That time is still ahead. Use the current time or earlier.')
    if (b && b <= a) return setMsg('"To" must be later than "From".')
    const add: WorkEvent[] = [{ at: a, kind: k.start }]
    if (b) add.push({ at: b, kind: k.end })
    const next = [...entries, ...add].sort((x, y) => x.at - y.at)
    if (badEntry(next)) {
      return setMsg(
        kind === 'shift'
          ? 'This shift overlaps another shift on this day. Change the times, or remove the other shift first.'
          : `A ${k.label.toLowerCase()} has to sit inside a shift and can't overlap another break, meeting or outreach.`,
      )
    }
    await saveDay(dayK, next)
    setMsg(`${k.label} ${from}${b ? `–${to}` : ' (ongoing)'} added to ${fmtDay(dayK)}.`)
  }
  const removeSpan = async (sp: Span) => {
    // Removing a shift also removes what happened inside it.
    const drop = new Set<WorkEvent>([sp.start, ...(sp.end ? [sp.end] : [])])
    if (sp.kind === 'shift') {
      const endAt = sp.end?.at ?? Infinity
      for (const e of entries) if (e.at >= sp.start.at && e.at <= endAt) drop.add(e)
    }
    await saveDay(
      dayK,
      entries.filter((e) => !drop.has(e)),
    )
    setMsg(`Removed ${KINDS.find((x) => x.k === sp.kind)!.label.toLowerCase()} ${hm24(sp.start.at)}${sp.end ? `–${hm24(sp.end.at)}` : ''}.`)
  }
  const editSpan = async (sp: Span) => {
    // Edit = take it out and put its times in the form, ready to change and add again.
    setKind(sp.kind)
    setFrom(hm24(sp.start.at))
    if (sp.end) setTo(hm24(sp.end.at))
    setOngoing(!sp.end)
    await saveDay(
      dayK,
      entries.filter((e) => e !== sp.start && e !== sp.end),
    )
    setMsg('Change the times below and tap Add to save it again.')
  }
  const timePick = (v: string, set: (s: string) => void, label: string) => {
    const [h, m] = v.split(':')
    return (
      <span className="wf-sel">
        {sel(h, HOURS, (x) => set(`${x}:${m}`), `${label} hour`)}
        <span>:</span>
        {sel(m, MINS, (x) => set(`${h}:${x}`), `${label} minute`)}
      </span>
    )
  }

  // ---- Leave
  const doLeave = async (approved: boolean) => {
    const dim = new Date(Date.UTC(leave.y, leave.m, 0)).getUTCDate()
    if (leave.d > dim) return setLeaveMsg('That date does not exist.')
    const label = `${pad(leave.d)}-${pad(leave.m)}-${leave.y}`
    await log(approved ? 'leave_approved' : 'leave_rejected', Date.now(), `Leave for ${label}`)
    setLeaveMsg(`Leave for ${label} ${approved ? 'approved' : 'rejected'}.`)
  }

  // ---- Alerts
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

  // ---- Name under COHA
  const [placeText, setPlaceText] = useState(getWfPlace)
  const [placeMsg, setPlaceMsg] = useState('')
  const [nameText, setNameText] = useState(getWfName)
  const [nameMsg, setNameMsg] = useState('')
  // ---- Logo
  const [logoMsg, setLogoMsg] = useState('')
  const pickLogo = (f: File | undefined) => {
    if (!f) return
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = c.height = 128
      const g = c.getContext('2d')!
      const s = Math.min(img.width, img.height)
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 128, 128)
      try {
        localStorage.setItem(LOGO_KEY, c.toDataURL('image/png'))
        window.dispatchEvent(new Event('wf-logo'))
        setLogoMsg('Logo updated.')
      } catch {
        setLogoMsg('Could not save that image.')
      }
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(f)
  }
  const resetLogo = () => {
    localStorage.removeItem(LOGO_KEY)
    window.dispatchEvent(new Event('wf-logo'))
    setLogoMsg('Back to the default logo.')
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
        <section className="wf-card">
          <div className="wf-shead">
            <small className="wf-lbl">Right now</small>
            <span className={`wf-chip st-${nowStatus}`}>
              <span className="wf-led" />
              {STATUS_TEXT[nowStatus]}
            </span>
          </div>
          <div className="wf-nowacts">
            {NOW_ACTIONS[nowStatus].map((a) => (
              <button key={a.kind} type="button" className={`wf-act ${a.main ? 'primary' : ''}`} onClick={() => doNow(a.kind, a.label)}>
                {a.label}
              </button>
            ))}
          </div>
        </section>

        <section className="wf-card wf-wide">
          <small className="wf-lbl">Log book</small>
          <div className="wf-period">
            <button aria-label="Previous day" disabled={!canBack} onClick={() => (setBack((b) => b + 1), setMsg(''))}>‹</button>
            <b>{isToday ? `Today · ${fmtDay(dayK).split(', ')[1]}` : fmtDay(dayK)}</b>
            <button aria-label="Next day" disabled={isToday} onClick={() => (setBack((b) => Math.max(0, b - 1)), setMsg(''))}>›</button>
          </div>
          {spans.length === 0 ? (
            <p className="wf-empty">Nothing logged on this day.</p>
          ) : (
            <ul className="wf-spans">
              {spans.map((sp) => (
                <li key={`${sp.start.at}-${sp.kind}`} className={`k-${sp.kind}`}>
                  <time>
                    {hm24(sp.start.at)}–{sp.end ? hm24(sp.end.at) : 'now'}
                  </time>
                  <span>
                    {KINDS.find((x) => x.k === sp.kind)!.label}
                    {sp.end && <small> · {fmtMin(Math.round((sp.end.at - sp.start.at) / 60000))}</small>}
                  </span>
                  <button type="button" aria-label="Edit" onClick={() => editSpan(sp)}>Edit</button>
                  <button type="button" aria-label="Remove" onClick={() => removeSpan(sp)}>✕</button>
                </li>
              ))}
            </ul>
          )}
          <div className="wf-add">
            <div className="wf-seg">
              {KINDS.map((x) => (
                <button key={x.k} type="button" className={kind === x.k ? 'wf-on' : ''} onClick={() => setKind(x.k)}>
                  {x.label}
                </button>
              ))}
            </div>
            <div className="wf-field">
              From
              {timePick(from, setFrom, 'From')}
            </div>
            <div className="wf-field">
              To
              {ongoing && isToday ? <span className="wf-mute">still going</span> : timePick(to, setTo, 'To')}
            </div>
            {isToday && (
              <label className="wf-check">
                <input type="checkbox" checked={ongoing} onChange={(e) => setOngoing(e.target.checked)} />
                <span>Still going (no end time yet)</span>
              </label>
            )}
            <button type="button" className="wf-act primary" onClick={addSpan}>
              Add {KINDS.find((x) => x.k === kind)!.label.toLowerCase()}
            </button>
          </div>
          {msg && <p className="wf-omsg">{msg}</p>}
        </section>

        <form className="wf-card wf-wide" onSubmit={doSend}>
          <small className="wf-lbl">Send an alert</small>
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
          <small className="wf-lbl">Leave</small>
          <div className="wf-field">
            Date
            <span className="wf-sel">
              {sel(pad(leave.d), Array.from({ length: 31 }, (_, i) => pad(i + 1)), (v) => setLeave((l) => ({ ...l, d: Number(v) })), 'Day')}
              <span>-</span>
              {sel(pad(leave.m), Array.from({ length: 12 }, (_, i) => pad(i + 1)), (v) => setLeave((l) => ({ ...l, m: Number(v) })), 'Month')}
              <span>-</span>
              {sel(leave.y, [todayParts[0], todayParts[0] + 1], (v) => setLeave((l) => ({ ...l, y: Number(v) })), 'Year')}
            </span>
          </div>
          <div className="wf-ogrid">
            <button type="button" className="wf-act primary" onClick={() => doLeave(true)}>Approve</button>
            <button type="button" className="wf-act danger" onClick={() => doLeave(false)}>Reject</button>
          </div>
          {leaveMsg && <p className="wf-omsg">{leaveMsg}</p>}
        </div>

        <div className="wf-card wf-wide">
          <small className="wf-lbl">Logo</small>
          <div className="wf-logorow">
            <Logo />
            <label className="wf-act wf-file">
              Choose image
              <input type="file" accept="image/*" onChange={(e) => pickLogo(e.target.files?.[0])} />
            </label>
            <button type="button" className="wf-act" onClick={resetLogo}>Default</button>
          </div>
          <small className="wf-mute">Square images work best. Kept on this device.</small>
          {logoMsg && <p className="wf-omsg">{logoMsg}</p>}
        </div>

        <form
          className="wf-card wf-wide"
          onSubmit={(e) => {
            e.preventDefault()
            setWfName(nameText)
            setNameText(getWfName())
            setNameMsg('Name updated.')
          }}
        >
          <small className="wf-lbl">Name</small>
          <div className="wf-namerow">
            <input className="wf-txt" aria-label="Name under COHA" maxLength={40} placeholder="Rathan Kumar Gowda" value={nameText} onChange={(e) => (setNameText(e.target.value), setNameMsg(''))} />
            <button type="submit" className="wf-act primary">Save</button>
          </div>
          <small className="wf-mute">Shown under COHA at the top. Leave empty for the default. Kept on this device.</small>
          {nameMsg && <p className="wf-omsg">{nameMsg}</p>}
        </form>

        <form
          className="wf-card wf-wide"
          onSubmit={(e) => {
            e.preventDefault()
            setWfPlace(placeText)
            setPlaceText(getWfPlace())
            setPlaceMsg('Office updated.')
          }}
        >
          <small className="wf-lbl">Office</small>
          <div className="wf-namerow">
            <input className="wf-txt" aria-label="Office shown on At the office now" maxLength={30} placeholder="BM Floor 2" value={placeText} onChange={(e) => (setPlaceText(e.target.value), setPlaceMsg(''))} />
            <button type="submit" className="wf-act primary">Save</button>
          </div>
          <small className="wf-mute">Shown on "At the office now" and in office alerts. Leave empty for BM Floor 2.</small>
          {placeMsg && <p className="wf-omsg">{placeMsg}</p>}
        </form>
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
