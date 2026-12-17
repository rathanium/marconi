/**
 * Believable, self-consistent numbers for the Workflow Analysis disguise.
 * Everything is generated on the device from the current India time (IST) and a
 * per-day seed, so numbers grow through the working day and stay stable on refresh.
 */

export function istNow(d = new Date()) {
  const t = new Date(d.getTime() + 5.5 * 3600e3)
  return {
    h: t.getUTCHours() + t.getUTCMinutes() / 60,
    day: t.getUTCDay(), // 0 Sun … 6 Sat
    key: `${t.getUTCFullYear()}-${t.getUTCMonth() + 1}-${t.getUTCDate()}`,
    hm: (h: number) => {
      const hh = Math.floor(h)
      const mm = Math.floor((h - hh) * 60)
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    },
  }
}

function rand(seed: string) {
  let s = 0
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

/** People in the office right now: 20 at night, up to 120 in core IST hours. */
export function workforce(d = new Date()) {
  const { h, day } = istNow(d)
  let base: number
  if (h < 7) base = 22
  else if (h < 10) base = lerp(24, 108, (h - 7) / 3)
  else if (h < 13) base = 112
  else if (h < 14) base = 96 // lunch
  else if (h < 18) base = 110
  else if (h < 21) base = lerp(104, 30, (h - 18) / 3)
  else base = 24
  if (day === 0 || day === 6) base = Math.min(base, 20 + (base - 20) * 0.15)
  // Small jitter that changes once a minute.
  const r = rand(`${istNow(d).key}-${Math.floor(d.getTime() / 60000)}`)
  return Math.round(Math.min(120, Math.max(20, base + (r() - 0.5) * 8)))
}

export type Stats = ReturnType<typeof dayStats>

export function dayStats(d = new Date()) {
  const ist = istNow(d)
  const r = rand(ist.key)
  const loginH = 9 + r() * 0.6 // 09:00–09:36
  const logoutH = 18.4 + r() * 0.8
  const weekend = ist.day === 0 || ist.day === 6
  // How far through my working day we are (0–1).
  const p = weekend ? 0 : Math.min(1, Math.max(0, (ist.h - loginH) / (logoutH - loginH)))
  const total = { curated: 150 + Math.floor(r() * 90), activities: 6 + Math.floor(r() * 5), discussions: 3 + Math.floor(r() * 3), presentations: Math.floor(r() * 2.2), breaks: 3 + Math.floor(r() * 2) }
  const growth = Array.from({ length: 7 }, (_, i) => 55 + Math.round(r() * 35) + i * 2)
  const yesterday = 140 + Math.floor(r() * 90)
  const curated = Math.round(total.curated * p)
  return {
    weekend,
    loggedIn: weekend || ist.h < loginH ? '—' : ist.hm(loginH),
    loggedOut: !weekend && ist.h >= logoutH ? ist.hm(logoutH) : '—',
    onShift: !weekend && ist.h >= loginH && ist.h < logoutH,
    breaks: Math.round(total.breaks * p),
    breakMins: Math.round(total.breaks * p * 14),
    curated,
    curatedDelta: yesterday ? Math.round(((total.curated - yesterday) / yesterday) * 1000) / 10 : 0,
    accuracy: Math.round((97.2 + r() * 2.4) * 10) / 10,
    activities: Math.round(total.activities * p),
    discussions: Math.round(total.discussions * p),
    presentations: Math.round(total.presentations * Math.min(1, p * 1.4)),
    focusHours: Math.round(p * 6.4 * 10) / 10,
    growth,
    growthPct: Math.round(((growth[6] - growth[0]) / growth[0]) * 1000) / 10,
    timeline: buildTimeline(ist, loginH, logoutH, r),
  }
}

function buildTimeline(ist: ReturnType<typeof istNow>, loginH: number, logoutH: number, r: () => number) {
  const events: [number, string, string][] = [
    [loginH, 'Logged in', 'Badge scan · BM Floor 2'],
    [loginH + 0.4, 'Stand-up', 'Curation squad · 15 min'],
    [loginH + 0.9, 'Workflow activity', `Batch #${4800 + Math.floor(r() * 90)} annotation review`],
    [loginH + 1.8, 'Break', '12 min'],
    [loginH + 2.3, 'Discussion', 'Schema mapping for lab reports'],
    [loginH + 3.4, 'Records curated', `${30 + Math.floor(r() * 20)} records · QA passed`],
    [13.1, 'Lunch break', '35 min'],
    [14.3, 'Presentation', 'Weekly data-quality review'],
    [15.2, 'Workflow activity', 'Pipeline test run · 128 passed'],
    [16.0, 'Break', '10 min'],
    [16.6, 'Discussion', 'Edge cases: discharge summaries'],
    [17.5, 'Records curated', `${25 + Math.floor(r() * 20)} records · QA passed`],
    [logoutH, 'Logged out', 'Badge scan'],
  ]
  return events.filter(([h]) => h <= ist.h).map(([h, t, s]) => ({ time: ist.hm(h), title: t, sub: s })).reverse()
}

// Names are paired within matching groups so every full name reads naturally.
const GROUPS: [string[], string[]][] = [
  // South Indian
  [
    ['Karthik', 'Lakshmi', 'Swathi', 'Harsha', 'Keerthi', 'Sahana', 'Revathi', 'Naveen', 'Sowmya', 'Gayathri', 'Ashwin', 'Chaitra', 'Hema', 'Arjun', 'Kavya', 'Deepika', 'Suresh', 'Pranav', 'Bhavana', 'Rekha', 'Vignesh', 'Divya', 'Meera', 'Srinivas'],
    ['Iyer', 'Nair', 'Reddy', 'Rao', 'Menon', 'Pillai', 'Shetty', 'Naidu', 'Hegde', 'Bhat'],
  ],
  // North and West Indian
  [
    ['Aarav', 'Sneha', 'Vikram', 'Rohit', 'Ananya', 'Priya', 'Rahul', 'Siddharth', 'Neha', 'Aditya', 'Pooja', 'Varun', 'Shreya', 'Nikhil', 'Ishita', 'Manish', 'Tanvi', 'Ritika', 'Abhishek', 'Gaurav', 'Akash', 'Yash', 'Anjali', 'Vivek', 'Rajesh', 'Madhuri', 'Tarun', 'Shalini', 'Mohit', 'Sanjay', 'Aparna', 'Dinesh', 'Kiran'],
    ['Sharma', 'Gupta', 'Verma', 'Mishra', 'Sinha', 'Joshi', 'Patel', 'Kulkarni', 'Agarwal', 'Chopra', 'Desai', 'Mehta'],
  ],
  // Bengali / East Indian
  [
    ['Arnab', 'Sourav', 'Riya', 'Debjani', 'Ankita', 'Subhajit', 'Moumita', 'Ritwik', 'Payel', 'Tanmoy'],
    ['Das', 'Banerjee', 'Chatterjee', 'Mukherjee', 'Ghosh', 'Sen', 'Bose'],
  ],
  // Muslim names
  [
    ['Farhan', 'Imran', 'Ayesha', 'Zoya', 'Sameer', 'Sana', 'Faisal', 'Nadia', 'Arif', 'Rukhsar', 'Irfan', 'Heena'],
    ['Khan', 'Ahmed', 'Shaikh', 'Siddiqui', 'Qureshi', 'Ansari'],
  ],
  // Christian names (Kerala, Goa, Mangalore)
  [
    ['Joel', 'Anita', 'Rohan', 'Sheryl', 'Nikita', 'Dennis', 'Merlin', 'Allen'],
    ['Thomas', 'Mathew', "D'Souza", 'Fernandes', 'George', 'Pereira'],
  ],
]
/** Over 200 distinct colleague names, each first name with 3 fitting surnames. */
/** First names never used in alerts. */
const EXCLUDED = ['nandini', 'satish']
const NAMES = GROUPS.flatMap(([first, last]) =>
  first.filter((f) => !EXCLUDED.includes(f.toLowerCase())).flatMap((f, i) => [0, 1, 2].map((k) => `${f} ${last[(i * 3 + k) % last.length]}`)),
)

const SERVERS = ['prod-api-01', 'prod-api-02', 'prod-db-01', 'prod-db-replica-2', 'curation-worker-03', 'curation-worker-07', 'etl-batch-02', 'gw-edge-04', 'search-idx-01', 'ml-infer-02', 'stg-api-01', 'redis-cache-01', 'kafka-broker-2', 'auth-svc-01']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const n100 = (a: number, b: number) => a + Math.floor(Math.random() * (b - a))

/** role is set for seniors (TL, PM, HR…). noReply: the thread is read-only and refuses replies. */
export type Ping = { from: string; title: string; body: string; topic: string; role?: string; noReply?: string }

const SERVER_PINGS: ((n: string, srv: string) => [string, string])[] = [
  (n, srv) => [n, `${srv} CPU at ${n100(86, 98)}% for 5 min. Can you take a look?`],
  (n, srv) => [n, `restarted ${srv}, health checks green now`],
  (n, srv) => [n, `${srv} disk usage ${n100(82, 95)}%, cleaning old logs`],
  (n, srv) => [n, `deploy v2.${n100(10, 40)}.${n100(0, 9)} rolled out to ${srv}`],
  (n, srv) => [n, `seeing 5xx spike on ${srv}, rolling back?`],
  (n, srv) => [n, `${srv} memory leak again, heap ${n100(6, 15)} GB`],
  (n, srv) => [n, `replication lag on ${srv} is ${n100(20, 90)}s`],
  (n, srv) => [n, `can I take ${srv} down for patching at ${pick(['2', '4', '6'])} PM?`],
  (n, srv) => [n, `SSL cert on ${srv} expires in ${n100(3, 12)} days`],
  (n, srv) => [n, `queue backlog on ${srv}: ${n100(1, 9)}k jobs pending`],
  (n, srv) => [n, `${srv} latency p95 ${n100(400, 1400)} ms, investigating`],
]
const OTHER_PINGS: ((n: string) => [string, string])[] = [
  (n) => [n, 'requested your review on "ICD-10 mapping fixes"'],
  (n) => [n, `Android build #${n100(300, 399)} failed on the login screen test, can you check?`],
  (n) => [n, `raised a PR: "Fix crash on app resume" (+${n100(20, 180)} −${n100(5, 60)})`],
  (n) => [n, 'API contract for the app v3 dashboard is ready for your review'],
  (n) => [n, `ETL job finished · ${n100(12, 48)}k rows loaded into the warehouse`],
  (n) => [n, `completed ${n100(20, 60)} records · accuracy 98.${n100(0, 9)}%`],
  (n) => [n, 'can you check the lab-report parser?'],
  (n) => [n, `new task: review annotations for batch #${n100(4800, 4899)}`],
]

/** People above you. Fixed per role so the same TL/PM/HR etc. keep writing. */
const SENIORS: { role: string; title: string; name: string; msgs: string[]; broadcast?: boolean }[] = [
  { role: 'TL', title: 'Team Lead', name: 'Karthik Raghavan', msgs: [
    'Stand-up moved to 11:30 today.', 'Please update your Jira tickets before EOD.', 'What is the status of the prod-db patching?',
    'Can you pick up the app crash bug from the backlog?', 'Code freeze for the release is tomorrow 6 PM.', 'Need the server health summary by 4 PM.'] },
  { role: 'PM', title: 'Project Manager', name: 'Neha Kapoor', msgs: [
    'Client demo on Friday, will the app build be ready?', 'Sprint review at 3 PM in the BM Floor 2 meeting room.',
    'Please share the ETA for the data migration.', 'Adding two stories to this sprint, please estimate.', 'Release notes for v2.4 needed by tomorrow.'] },
  { role: 'HR', title: 'HR', name: 'Priya Menon', broadcast: true, msgs: [
    'Reminder: submit this week\'s timesheet by Friday 5 PM.', 'Updated leave policy is on the portal. Please read and acknowledge.',
    'Annual health check-up camp on BM Floor 2 next Tuesday.', 'Appraisal self-review window closes on the 31st.'] },
  { role: 'GM', title: 'General Manager', name: 'Rajesh Malhotra', msgs: [
    'Need the quarterly delivery numbers for the board deck.', 'Good work on the uptime this month. Keep it up.',
    'Join the ops review at 5 PM, I want to hear about the outages.'] },
  { role: 'MD', title: 'Managing Director', name: 'Vikram Sethi', broadcast: true, msgs: [
    'Town hall today at 5:30 PM. Attendance is mandatory.', 'Congratulations to the team on closing the new client.',
    'Office will remain closed on Monday for the festival.'] },
  { role: 'FM', title: 'Facilities Manager', name: 'Suresh Nair', broadcast: true, msgs: [
    'AC maintenance on BM Floor 2 from 6 PM. Please save your work.', 'Fire drill at 3 PM today. Use the east stairwell.',
    'Server room access cards are being renewed. Collect yours at the front desk.', 'Parking basement B1 is closed tomorrow for cleaning.'] },
]

const BROADCAST_NOTE = ['This is an announcement. Replies are turned off.', 'Only the sender can post in this announcement.']
const LOCKED_NOTE = ['Replies are turned off for this alert.', 'This thread is read-only.', 'Replies are closed. Updates go to the incident channel.', 'You can\'t reply to this message.']

/** Server alerts from colleagues, notes from seniors (TL, PM, HR, GM, MD, FM) and app/data updates. Many refuse replies. */
export function randomPing(): Ping {
  const r = Math.random()
  if (r < 0.22) {
    const s = pick(SENIORS)
    const noReply = s.broadcast ? pick(BROADCAST_NOTE) : Math.random() < 0.35 ? pick(LOCKED_NOTE) : undefined
    return { from: s.name, title: `${s.name} · ${s.role}`, body: pick(s.msgs), topic: '', role: s.title, noReply }
  }
  const from = pick(NAMES)
  const noReply = Math.random() < 0.45 ? pick(LOCKED_NOTE) : undefined
  if (r < 0.8) {
    const srv = pick(SERVERS)
    const [, body] = pick(SERVER_PINGS)(from, srv)
    return { from, title: from, body, topic: srv, noReply }
  }
  const [, body] = pick(OTHER_PINGS)(from)
  return { from, title: from, body, topic: '', noReply }
}

/** A believable answer to the user's reply. Nothing is stored or sent. */
export function colleagueReply(p: Ping, said: string): string {
  const q = said.toLowerCase()
  const srv = p.topic || 'it'
  if (p.role) {
    if (/thank/.test(q)) return pick(['Welcome.', 'Sure 👍'])
    if (/\?$/.test(q)) return pick(['Let\'s discuss in the next sync.', 'I\'ll check and let you know.', 'Ping me after lunch, we can go over it.'])
    return pick(['Okay, thanks.', 'Noted. Keep me posted.', 'Good, please share an update by EOD.', 'Thanks for the quick response.', '👍'])
  }
  if (/^(ok|okay|k|sure|fine|done|ack|noted)\b/.test(q)) return pick(['👍', 'Thanks!', 'Cool, thanks.', `Great, I'll update the ticket for ${srv}.`])
  if (/thank/.test(q)) return pick(['Anytime!', 'No problem 🙂', 'Np!'])
  if (/restart|reboot|bounce/.test(q)) return pick([`Restarting ${srv} now…`, `Done, ${srv} is back up. Watching it.`, `Restarted. CPU settling at ${n100(30, 55)}%.`])
  if (/roll ?back|revert/.test(q)) return pick([`Rolling back ${srv} to the previous build.`, 'Rollback done, errors dropped to zero.'])
  if (/log|check|look/.test(q)) return pick([`Sharing logs from ${srv} in #ops in a minute.`, 'Checked, looks like a slow query. Adding an index.', `Pulling the last hour of logs for ${srv}.`])
  if (/when|time|eta/.test(q)) return pick(['Should be fixed in about 15 min.', 'ETA 30 min, will ping you.', 'Before end of day for sure.'])
  if (/\?$/.test(q)) return pick(['Good question, let me check and get back.', 'Not sure yet, digging in.', 'I think so, confirming now.'])
  if (/yes|go ahead|proceed|approve/.test(q)) return pick([`On it, proceeding with ${srv}.`, 'Going ahead now 👍'])
  if (/no|wait|hold|don't|dont/.test(q)) return pick(['Okay, holding for now.', 'Got it, I will wait for your go-ahead.'])
  return pick([`Got it. I'll keep an eye on ${srv}.`, 'Makes sense, will do.', 'Sure, updating you shortly.', 'Okay 👍'])
}

export const TEAM = NAMES.filter((_, i) => i % 40 === 0)

/** Code shown being "typed" in the Code tab, followed by a test run. */
export const CODE_FILES: { name: string; code: string; tests: string[] }[] = [
  {
    name: 'curate/normalize.py',
    code: `from dataclasses import dataclass
from typing import Iterable

ICD_ALIASES = {"htn": "I10", "t2dm": "E11.9", "ckd3": "N18.30"}


@dataclass
class Record:
    patient_ref: str
    notes: str
    codes: list[str]


def normalize_codes(raw: Iterable[str]) -> list[str]:
    out = []
    for code in raw:
        c = code.strip().lower()
        out.append(ICD_ALIASES.get(c, c.upper()))
    return sorted(set(out))


def curate(records: list[Record]) -> list[Record]:
    curated = []
    for r in records:
        if not r.notes.strip():
            continue  # skip empty notes
        r.codes = normalize_codes(r.codes)
        curated.append(r)
    return curated
`,
    tests: [
      'tests/test_normalize.py::test_aliases_map_to_icd PASSED',
      'tests/test_normalize.py::test_codes_deduplicated PASSED',
      'tests/test_normalize.py::test_unknown_codes_upper PASSED',
      'tests/test_curate.py::test_empty_notes_skipped PASSED',
      'tests/test_curate.py::test_order_preserved PASSED',
      'tests/test_curate.py::test_batch_4821_snapshot PASSED',
    ],
  },
  {
    name: 'pipeline/deidentify.ts',
    code: `const PHONE = /\\b\\d{10}\\b/g
const EMAIL = /[\\w.+-]+@[\\w-]+\\.[\\w.]+/g

export interface Note {
  id: string
  text: string
}

export function deidentify(note: Note): Note {
  const text = note.text
    .replace(PHONE, '[PHONE]')
    .replace(EMAIL, '[EMAIL]')
  return { ...note, text }
}

export function batch(notes: Note[]): Note[] {
  return notes.map(deidentify)
}
`,
    tests: [
      '✓ deidentify › masks phone numbers (3 ms)',
      '✓ deidentify › masks email addresses (1 ms)',
      '✓ deidentify › keeps clinical terms intact (1 ms)',
      '✓ batch › processes 500 notes under 50ms (22 ms)',
    ],
  },
]
