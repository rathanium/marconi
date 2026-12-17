import { useEffect, useRef, useState } from 'react'
import { CODE_FILES, colleagueReply, randomPing, TEAM, workforce, type Ping } from './lib/workflowData'
import { addEvent, fmtH, fmtTimer, lastLogout, periodSummary, type View, loadEvents, syncEvents, trackedStats, type WorkEvent, type WorkKind } from './lib/workLog'

type S = ReturnType<typeof trackedStats>
import './workflow.css'

type Tab = 'overview' | 'activity' | 'team' | 'code'

/**
 * "Workflow Analysis" disguise: a work dashboard with live-looking numbers, colleague pings
 * and a Code tab. Typing the secret as a command in the Code tab's terminal opens the app.
 */
export function WorkflowLock({ check, onUnlock }: { check: (s: string) => Promise<boolean>; onUnlock: () => void }) {
  const [tab, setTab] = useState<Tab>('overview')
  const [now, setNow] = useState(() => new Date())
  const [ping, setPing] = useState<Ping | null>(null)
  const [open, setOpen] = useState<Ping | null>(null)
  const [feed, setFeed] = useState(() =>
    Array.from({ length: 5 }, () => 2 + Math.floor(Math.random() * 50))
      .sort((a, b) => a - b)
      .map((m) => ({ ...randomPing(), ago: `${m}m` })),
  )

  const [events, setEvents] = useState<WorkEvent[]>(loadEvents)
  useEffect(() => {
    syncEvents().then(setEvents).catch(() => {})
  }, [])
  const log = async (k: WorkKind) => setEvents(await addEvent(k))

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    let pt: number
    const schedule = () => {
      pt = window.setTimeout(() => {
        const p = randomPing()
        setPing(p)
        setFeed((f) => [{ ...p, ago: 'now' }, ...f].slice(0, 30))
        setTimeout(() => setPing((cur) => (cur === p ? null : cur)), 5000)
        schedule()
      }, 20000 + Math.random() * 25000)
    }
    schedule()
    return () => (clearInterval(t), clearTimeout(pt))
  }, [])

  const s = trackedStats(events, now.getTime())
  const present = workforce(now)

  return (
    <div className="wf">
      {open && <Thread p={open} onClose={() => setOpen(null)} />}
      <div
        className={`wf-ping ${ping ? 'show' : ''}`}
        onClick={() => {
          if (ping) setOpen(ping)
          setPing(null)
        }}
      >
        <span className="wf-dot" />
        <div>
          <b>{ping?.title}</b>
          <small>{ping?.body}</small>
        </div>
      </div>
      <header className="wf-top">
        <span className="wf-logo">W</span>
        <b>Workflow</b>
        <span className="wf-caret">⌄</span>
        <span className="wf-sp" />
        <span className="wf-ic" aria-label="Calendar">{now.getDate()}</span>
        <span className="wf-ic" aria-label="Notifications">🔔</span>
      </header>
      <nav className="wf-tabs">
        {(['overview', 'activity', 'team', 'code'] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? 'wf-on' : ''} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>
      <main className={`wf-body ${tab === 'code' ? 'wf-codebody' : ''}`}>
        {tab === 'overview' && <Overview s={s} present={present} now={now.getTime()} ended={lastLogout(events)} />}
        {tab === 'activity' && <Activity events={events} />}
        {tab === 'team' && <Team feed={feed} present={present} onOpen={setOpen} />}
        {tab === 'code' && <Code check={check} onUnlock={onUnlock} log={log} status={s.status} />}
      </main>
      <footer className={`wf-nav ${tab === 'code' ? 'wf-hide' : ''}`}>
        <button onClick={() => setTab('activity')}>＋<small>Log</small></button>
        <button className="wf-on" onClick={() => setTab('overview')}>⌂<small>Home</small></button>
        <button onClick={() => setTab('code')}>⌘<small>Code</small></button>
      </footer>
    </div>
  )
}

function Clock({ s, now, ended }: { s: S; now: number; ended: string | null }) {
  const live = s.since ? fmtTimer(now - s.since) : ''
  const label = { off: 'Not logged in', working: 'Working', break: 'On break', meeting: 'In a meeting' }[s.status]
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
        {card('📊', 'Presentations', s.presentations, <em className="wf-up">▲ given</em>)}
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
      <div className="wf-card wf-wide wf-report">
        <div>
          <small>📄 Insight report</small>
          <p>Download &amp; share your weekly workflow report with your lead.</p>
        </div>
        <span className="wf-dl">↓</span>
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
      {!p.log.length && <p className="wf-mute wf-pad">No activity logged in this period.</p>}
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

function Team({ feed, present, onOpen }: { feed: (Ping & { ago: string })[]; present: number; onOpen: (p: Ping) => void }) {
  return (
    <>
      <div className="wf-card wf-wide">
        <small>🟢 Your squad</small>
        <div className="wf-team">
          {TEAM.map((n, i) => (
            <span key={n} title={n} className={i % 4 === 3 ? 'away' : ''}>
              {n[0]}
            </span>
          ))}
        </div>
        <small className="wf-mute">{present} colleagues in the office</small>
      </div>
      <ul className="wf-feed">
        {feed.map((f, i) => (
          <li key={i} onClick={() => onOpen(f)} className="wf-tap">
            <b>{f.title}</b>
            <span>{f.body}</span>
            <time>{f.ago}</time>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Types code out character by character, then runs a fake test suite, then repeats. */
function Code({
  check,
  onUnlock,
  log,
  status,
}: {
  check: (s: string) => Promise<boolean>
  onUnlock: () => void
  log: (k: WorkKind) => void
  status: S['status']
}) {
  const [fileIdx, setFileIdx] = useState(0)
  const [typed, setTyped] = useState(0)
  const [out, setOut] = useState<string[]>([])
  const [cmd, setCmd] = useState('')
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const srcRef = useRef<HTMLPreElement>(null)
  const file = CODE_FILES[fileIdx]
  useEffect(() => {
    srcRef.current?.scrollTo(0, srcRef.current.scrollHeight)
  }, [typed])

  useEffect(() => {
    if (typed < file.code.length) {
      const t = setTimeout(() => setTyped((n) => Math.min(file.code.length, n + 1 + Math.floor(Math.random() * 3))), 28 + Math.random() * 40)
      return () => clearTimeout(t)
    }
    // Finished typing: run tests line by line, then move to the next file.
    const lines = [`$ ${file.name.endsWith('.py') ? 'pytest -q' : 'npm test'}`, ...file.tests, `${file.tests.length} passed in ${(0.3 + Math.random()).toFixed(2)}s`]
    let i = 0
    const t = setInterval(() => {
      const line = lines[i++]
      setOut((o) => [...o, line].slice(-40))
      if (i >= lines.length) {
        clearInterval(t)
        setTimeout(() => {
          setFileIdx((f) => (f + 1) % CODE_FILES.length)
          setTyped(0)
        }, 4000)
      }
    }, 450)
    return () => clearInterval(t)
  }, [typed, file])

  useEffect(() => {
    boxRef.current?.scrollTo(0, boxRef.current.scrollHeight)
  }, [out.length])

  const run = async (e: React.FormEvent) => {
    e.preventDefault()
    const c = cmd
    setCmd('')
    if (await check(c)) return onUnlock()
    const reply: Record<string, string[]> = {
      help: ['commands: login, logout, break, break end, meeting, meeting end, ls, git status, test, clear'],
      ls: ['curate/  pipeline/  tests/  README.md  pyproject.toml'],
      'git status': ['On branch feature/icd-mapping', 'nothing to commit, working tree clean'],
      test: ['running…', ...file.tests, `${file.tests.length} passed`],
    }
    if (c.trim() === 'clear') return setOut([])
    const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    if (c.trim() === 'login') {
      if (status !== 'off') return setOut((o) => [...o, '$ login', 'already logged in'])
      log('login')
      return setOut((o) => [...o, '$ login', `session started · ${t}`])
    }
    const cmdMap: Record<string, [WorkKind, S['status'][], string]> = {
      break: ['break_start', ['working'], 'break started'],
      'break end': ['break_end', ['break'], 'break ended'],
      meeting: ['meeting_start', ['working'], 'meeting started'],
      'meeting end': ['meeting_end', ['meeting'], 'meeting ended'],
    }
    const k = c.trim().toLowerCase().replace(/\s+/g, ' ')
    if (cmdMap[k]) {
      const [kind, allowed, msg] = cmdMap[k]
      if (!allowed.includes(status))
        return setOut((o) => [...o, `$ ${k}`, status === 'off' ? 'not logged in' : `cannot do that while ${status === 'working' ? 'working' : `on ${status}`}`])
      log(kind)
      return setOut((o) => [...o, `$ ${k}`, `${msg} · ${t}`])
    }
    if (c.trim() === 'logout') {
      if (status === 'off') return setOut((o) => [...o, '$ logout', 'not logged in'])
      if (status === 'break') log('break_end')
      if (status === 'meeting') log('meeting_end')
      log('logout')
      return setOut((o) => [...o, '$ logout', `session closed · ${t}`])
    }
    setOut((o) => [...o, `$ ${c}`, ...(reply[c.trim()] ?? [`${c.split(' ')[0]}: command not found`])].slice(-40))
  }

  return (
    // Tapping anywhere in the editor or terminal puts the cursor in the prompt.
    <div className="wf-code" onClick={() => inputRef.current?.focus()}>
      <div className="wf-files">
        {CODE_FILES.map((f, i) => (
          <span key={f.name} className={i === fileIdx ? 'wf-on' : ''}>
            {f.name.split('/').pop()}
          </span>
        ))}
      </div>
      <pre className="wf-src" ref={srcRef}>
        {file.code
          .slice(0, typed)
          .split('\n')
          .map((l, i) => (
            <div key={i}>
              <span className="ln">{i + 1}</span>
              <Highlight line={l} />
            </div>
          ))}
        <span className="wf-caretblink">▋</span>
      </pre>
      <div className="wf-term" ref={boxRef}>
        {out.map((l, i) => (
          <div key={i} className={/PASSED|✓|passed/.test(l) ? 'ok' : l.startsWith('$') ? 'cmd' : ''}>
            {l}
          </div>
        ))}
      </div>
      <form className="wf-prompt" onSubmit={run}>
        <span>user@workflow $</span>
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

const KW = /\b(from|import|def|return|for|in|if|continue|class|const|export|function|interface|let)\b/g
function Highlight({ line }: { line: string }) {
  if (/^\s*(#|\/\/)/.test(line)) return <span className="cm">{line}</span>
  const parts = line.split(/("[^"]*"|'[^']*'|#.*$)/)
  return (
    <>
      {parts.map((p, i) =>
        /^["']/.test(p) ? (
          <span key={i} className="st">{p}</span>
        ) : p.startsWith('#') ? (
          <span key={i} className="cm">{p}</span>
        ) : (
          <span key={i}>
            {p.split(KW).map((w, j) => (j % 2 ? <span key={j} className="kw">{w}</span> : w))}
          </span>
        ),
      )}
    </>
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
          <b>{p.from}</b>
          <small>{p.role ? p.role : p.topic ? `#ops · ${p.topic}` : '#data-quality'}</small>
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
