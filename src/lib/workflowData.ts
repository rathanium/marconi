import { getWfPlace, withPlace } from './wfName'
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
      const tot = Math.floor(h * 60 + 1e-6) // avoid 06:50 showing as 06:49 from float error
      const hh = Math.floor(tot / 60)
      const mm = tot % 60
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
    [loginH, 'Logged in', `Badge scan · ${getWfPlace()}`],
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

// Names are paired within matching communities so every full name reads naturally.
// About 95% of alerts come from South Indian colleagues.
const SOUTH: [string[], string[]][] = [
  // Tamil
  [
    ['Karthik', 'Vignesh', 'Arun', 'Senthil', 'Prakash', 'Saravanan', 'Dinesh', 'Balaji', 'Gokul', 'Harish', 'Vimal', 'Ramesh', 'Lakshmi', 'Revathi', 'Priya', 'Divya', 'Gayathri', 'Kavitha', 'Janani', 'Sangeetha', 'Meenakshi', 'Anitha', 'Keerthana', 'Deepa', 'Sathya', 'Bharath'],
    ['Iyer', 'Iyengar', 'Subramanian', 'Krishnan', 'Rajan', 'Natarajan', 'Raman', 'Venkatesan', 'Sundaram', 'Murugesan', 'Chandrasekar', 'Ramasamy'],
  ],
  // Kannada
  [
    ['Harsha', 'Chethan', 'Darshan', 'Manjunath', 'Pradeep', 'Raghavendra', 'Shashank', 'Mahesh', 'Girish', 'Vinay', 'Sahana', 'Chaitra', 'Bhavana', 'Spoorthi', 'Rashmi', 'Pallavi', 'Sowmya', 'Shruthi', 'Ashwini', 'Kavya', 'Anusha', 'Deeksha'],
    ['Gowda', 'Hegde', 'Shetty', 'Bhat', 'Rao', 'Kamath', 'Shenoy', 'Acharya', 'Nayak', 'Prabhu', 'Urs', 'Joshi'],
  ],
  // Telugu
  [
    ['Srinivas', 'Venkatesh', 'Ravi', 'Sai', 'Chaitanya', 'Pavan', 'Naveen', 'Krishna', 'Anil', 'Srikanth', 'Mahender', 'Kiran', 'Sravani', 'Swathi', 'Haritha', 'Madhavi', 'Keerthi', 'Lavanya', 'Bhargavi', 'Mounika', 'Sirisha', 'Tejaswini'],
    ['Reddy', 'Naidu', 'Chowdary', 'Varma', 'Rao', 'Raju', 'Goud', 'Sastry', 'Murthy', 'Prasad', 'Babu', 'Kumar'],
  ],
  // Malayali
  [
    ['Anoop', 'Arjun', 'Vishnu', 'Sreejith', 'Rahul', 'Nikhil', 'Akhil', 'Jithin', 'Midhun', 'Sarath', 'Anju', 'Aswathy', 'Sreelakshmi', 'Athira', 'Gopika', 'Reshma', 'Meera', 'Nimisha', 'Arya', 'Parvathy'],
    ['Nair', 'Menon', 'Kurup', 'Panicker', 'Warrier', 'Nambiar', 'Pillai', 'Varma', 'Kartha', 'Thampi'],
  ],
  // Kerala and Mangalore Christian
  [
    ['Jibin', 'Tony', 'Joel', 'Jinu', 'Ancy', 'Merin', 'Sheryl', 'Melvin', 'Linta', 'Roshan'],
    ['Thomas', 'Mathew', 'Varghese', 'Kurian', 'Chacko', 'George', "D'Souza", 'Pinto'],
  ],
  // South Indian Muslim
  [
    ['Shafeeq', 'Riyas', 'Anees', 'Nazeer', 'Fathima', 'Shabna', 'Sameera', 'Junaid'],
    ['Mohammed', 'Rahman', 'Basheer', 'Ali', 'Hussain', 'Kutty'],
  ],
]
const OTHER: [string[], string[]][] = [
  [['Aarav', 'Sneha', 'Rohit', 'Ishita', 'Varun', 'Tanvi', 'Manish', 'Ritika'], ['Sharma', 'Gupta', 'Verma', 'Joshi', 'Mehta', 'Desai']],
  [['Arnab', 'Riya', 'Sourav', 'Payel'], ['Das', 'Banerjee', 'Ghosh', 'Sen']],
]
/** First names never used anywhere. */
const EXCLUDED = ['nandini', 'satish']
const INITIALS = ['S', 'R', 'K', 'M', 'V', 'P', 'N', 'G', 'A', 'T', 'B', 'J', 'L', 'D', 'C', 'H']
/**
 * Four name forms per first name. Many South Indian colleagues go by initials instead of a surname
 * ("S. Karthik" or "Karthik R"), so `initials` sets how many of the four use them for that group.
 */
const build = (groups: [string[], string[]][], initials: number[] = []) =>
  groups.flatMap(([first, last], g) =>
    first
      .filter((f) => !EXCLUDED.includes(f.toLowerCase()))
      .flatMap((f, i) =>
        [0, 1, 2, 3].map((k) => {
          if (k < (initials[g] ?? 0)) {
            const ini = INITIALS[(i * 5 + k * 3 + g) % INITIALS.length]
            return k % 2 ? `${f} ${ini}` : `${ini}. ${f}`
          }
          return `${f} ${last[(i * 4 + k) % last.length]}`
        }),
      ),
  )
/** Full names never used (Devru: they sound made up). */
const EXCLUDED_FULL = ['tony chacko']
const SOUTH_NAMES = [...new Set(build(SOUTH, [2, 1, 2, 1, 0, 0]))].filter((n) => !EXCLUDED_FULL.includes(n.toLowerCase()))
const OTHER_NAMES = [...new Set(build(OTHER))]

const SERVERS = ['prod-api-01', 'prod-api-02', 'prod-api-03', 'prod-db-01', 'prod-db-replica-2', 'curation-worker-03', 'curation-worker-07', 'etl-batch-02', 'etl-batch-05', 'gw-edge-04', 'search-idx-01', 'ml-infer-02', 'gpu-node-11', 'stg-api-01', 'redis-cache-01', 'kafka-broker-2', 'auth-svc-01', 'backup-nas-01', 'blr-dc-rack-14', 'hyd-dr-node-03']

/** Automated alerts sent by the servers and monitoring themselves: [source, text]. Most of the day's alerts are these. */
const SYS_T: ((r: R, s: string) => [string, string])[] = [
  (r, s) => ['Monitoring', `CPU ${nr(r, 85, 99)}% on ${s} for ${nr(r, 3, 15)} min (threshold 85%)`],
  (r, s) => ['Monitoring', `Memory ${nr(r, 88, 98)}% on ${s}. Swap in use: ${nr(r, 1, 9)}.${nr(r, 0, 9)} GB`],
  (r, s) => ['Monitoring', `Disk /data ${nr(r, 80, 97)}% full on ${s}. ${nr(r, 40, 380)} GB free`],
  (r, s) => ['Monitoring', `p95 latency ${nr(r, 420, 1800)} ms on ${s} (SLO 300 ms)`],
  (r, s) => ['Monitoring', `HTTP 5xx rate ${nr(r, 2, 9)}.${nr(r, 0, 9)}% on ${s} over the last 5 min`],
  (r, s) => ['Monitoring', `RESOLVED: CPU back to ${nr(r, 22, 48)}% on ${s} after ${nr(r, 4, 40)} min`],
  (r, s) => ['Monitoring', `Temperature ${nr(r, 71, 86)}°C on ${s}. Fan speed raised to ${nr(r, 70, 100)}%`],
  (r, s) => ['Health check', `${s} failed ${nr(r, 2, 5)} health checks in a row. Taken out of the pool`],
  (r, s) => ['Health check', `${s} is healthy again. Back in the pool after ${nr(r, 2, 25)} min`],
  (r, s) => ['Health check', `${s} uptime check OK from ${nr(r, 3, 6)} regions, ${nr(r, 18, 95)} ms avg`],
  (r, s) => ['Database', `Replication lag ${nr(r, 12, 140)} s on ${s}`],
  (r, s) => ['Database', `Slow query on ${s}: ${nr(r, 4, 38)}.${nr(r, 0, 9)} s on table patient_records`],
  (r, s) => ['Database', `Connection pool on ${s} at ${nr(r, 180, 249)}/250`],
  (r, s) => ['Backup agent', `Nightly backup of ${s} finished: ${nr(r, 120, 980)} GB in ${nr(r, 18, 95)} min`],
  (r, s) => ['Backup agent', `Backup of ${s} retried (${nr(r, 1, 3)}/3) after a timeout`],
  (r, s) => ['Backup agent', `Snapshot ${s}-${nr(r, 1000, 9999)} verified. Restore test passed`],
  (r, s) => ['ETL scheduler', `Job branch_upload_${nr(r, 1, 38)} on ${s} finished: ${nr(r, 2, 90)}k rows in ${nr(r, 2, 40)} min`],
  (r, s) => ['ETL scheduler', `Job dedupe_records on ${s} failed at step ${nr(r, 2, 7)}/8. Retry queued`],
  (r, s) => ['ETL scheduler', `Queue backlog ${nr(r, 2, 24)}k jobs on ${s}. ${nr(r, 2, 9)} workers busy`],
  (r, s) => ['ETL scheduler', `De-identification of ${nr(r, 3, 60)}k records on ${s} complete. ${nr(r, 2, 40)} flagged for review`],
  (r, s) => ['Deploy pipeline', `Build #${nr(r, 1200, 4800)} deployed to ${s} (v2.${nr(r, 10, 60)}.${nr(r, 0, 9)})`],
  (r, s) => ['Deploy pipeline', `Build #${nr(r, 1200, 4800)} failed tests on ${s}: ${nr(r, 1, 14)} failing`],
  (r, s) => ['Deploy pipeline', `Rollback on ${s} to v2.${nr(r, 10, 60)}.${nr(r, 0, 9)} finished`],
  (r, s) => ['Security scan', `${nr(r, 1, 6)} packages on ${s} have security updates pending`],
  (r, s) => ['Security scan', `SSL certificate on ${s} expires in ${nr(r, 3, 20)} days`],
  (r, s) => ['Security scan', `${nr(r, 12, 140)} failed SSH logins on ${s} from ${nr(r, 2, 9)} IPs. Blocked`],
  (r, s) => ['Cluster manager', `Pod ${s}-${nr(r, 100, 999)} restarted (OOMKilled) ${nr(r, 1, 4)} times`],
  (r, s) => ['Cluster manager', `Auto-scaled ${s} from ${nr(r, 2, 4)} to ${nr(r, 5, 9)} replicas`],
  (r, s) => ['Cluster manager', `${s} drained for kernel patch. ${nr(r, 6, 40)} pods moved`],
  (r, s) => ['Network', `Packet loss ${nr(r, 1, 6)}.${nr(r, 0, 9)}% on ${s} uplink`],
  (r, s) => ['Network', `Bandwidth ${nr(r, 7, 9)}.${nr(r, 0, 9)} Gb/s on ${s} (${nr(r, 78, 96)}% of link)`],
  (r, s) => ['Storage', `RAID resync on ${s} at ${nr(r, 5, 99)}%`],
  (r, s) => ['Storage', `SMART warning on ${s} disk ${nr(r, 0, 11)}: ${nr(r, 8, 90)} reallocated sectors`],
]
const SYS_NOTE = ['Automated alert. Replies are turned off.', 'Sent by the monitoring system. Replies are turned off.']

/** role is set for seniors. noReply: the thread is read-only. starred: sent from Office Point (DCM, HR, PM). */
export type Ping = { from: string; title: string; body: string; topic: string; role?: string; noReply?: string; starred?: boolean; system?: boolean; readOnly?: boolean }

type R = () => number
const pk = <T,>(r: R, a: T[]) => a[Math.floor(r() * a.length)]
const nr = (r: R, a: number, b: number) => a + Math.floor(r() * (b - a))

const SERVER_T: ((r: R, s: string) => string)[] = [
  (r, s) => `${s} CPU at ${nr(r, 86, 99)}% for ${nr(r, 3, 12)} min. Can you take a look?`,
  (_r, s) => `restarted ${s}, health checks green now`,
  (r, s) => `${s} disk usage ${nr(r, 81, 96)}%, cleaning old logs`,
  (r, s) => `deploy v2.${nr(r, 10, 60)}.${nr(r, 0, 9)} rolled out to ${s}`,
  (r, s) => `seeing a 5xx spike on ${s} (${nr(r, 2, 9)}%), roll back?`,
  (r, s) => `${s} heap at ${nr(r, 6, 15)} GB, possible memory leak`,
  (r, s) => `replication lag on ${s} is ${nr(r, 15, 95)}s`,
  (r, s) => `can I take ${s} down for patching at ${pk(r, ['14:00', '16:00', '18:30', '22:00'])}?`,
  (r, s) => `SSL certificate on ${s} expires in ${nr(r, 3, 14)} days`,
  (r, s) => `queue backlog on ${s}: ${nr(r, 1, 18)}k jobs pending`,
  (r, s) => `${s} p95 latency ${nr(r, 380, 1500)} ms, investigating`,
  (r, s) => `${s} failed its ${pk(r, ['02:00', '03:30', '04:00'])} backup, retrying`,
  (r, s) => `fan speed alarm on ${s}, inlet temp ${nr(r, 29, 36)}°C`,
  (r, s) => `RAID rebuild on ${s} at ${nr(r, 12, 97)}%`,
  (r, s) => `${s} network errors on eth${nr(r, 0, 3)}: ${nr(r, 40, 900)} drops/min`,
  (_r, s) => `kernel update pending on ${s}, needs a reboot window`,
  (r, s) => `${s} swap usage ${nr(r, 40, 90)}%, adding memory alert`,
  (r, s) => `log volume on ${s} up ${nr(r, 2, 6)}x since ${pk(r, ['10:00', '11:30', '13:00', '15:00'])}`,
  (r, s) => `${s} is back after a ${nr(r, 2, 15)} min outage, root cause pending`,
  (r, s) => `UPS on ${s} switched to battery for ${nr(r, 20, 180)}s`,
  (r, s) => `GPU utilisation on ${s} at ${nr(r, 90, 100)}%, jobs queued: ${nr(r, 4, 40)}`,
  (r, s) => `vulnerability scan flagged ${nr(r, 1, 7)} packages on ${s}`,
  (r, s) => `NTP drift on ${s} is ${nr(r, 200, 900)} ms`,
  (r, s) => `inode usage on ${s} at ${nr(r, 85, 98)}%`,
  (r, s) => `${s} connection pool exhausted (${nr(r, 180, 250)}/250)`,
]
const WORK_T: ((r: R) => string)[] = [
  (r) => `Android build #${nr(r, 300, 499)} failed on the login screen test, can you check?`,
  (r) => `raised a PR: "Fix crash on app resume" (+${nr(r, 20, 180)} −${nr(r, 5, 60)})`,
  (r) => `API contract for the app v${nr(r, 3, 5)} dashboard is ready for your review`,
  (r) => `ETL job finished · ${nr(r, 12, 90)}k rows loaded into the warehouse`,
  (r) => `requested your review on "ICD-10 mapping fixes" batch #${nr(r, 4800, 4999)}`,
  (r) => `completed ${nr(r, 20, 80)} records · accuracy 98.${nr(r, 0, 9)}%`,
  (r) => `new task: review annotations for batch #${nr(r, 4800, 4999)}`,
  (r) => `lab-report parser misread ${nr(r, 3, 30)} units in the last run, can you check?`,
  (r) => `data upload from branch ${pk(r, ['Jayanagar', 'Whitefield', 'Koramangala', 'Hebbal', 'Mysuru', 'Hubballi', 'Mangaluru', 'Chennai', 'Hyderabad', 'Kochi'])} done · ${nr(r, 2, 40)} GB`,
  (r) => `schema migration ${nr(r, 100, 299)} ran on staging, prod tonight?`,
  (r) => `app crash rate down to 0.${nr(r, 1, 9)}% after the hotfix`,
  (r) => `de-identification job flagged ${nr(r, 2, 25)} notes for manual review`,
  (_r) => `push notifications delayed on the patient app, investigating`,
  (r) => `nightly test suite: ${nr(r, 400, 900)} passed, ${nr(r, 1, 6)} failed`,
  (r) => `duplicate patient IDs found in batch #${nr(r, 4800, 4999)}: ${nr(r, 2, 40)}`,
  (r) => `dashboard query timing out for the ${pk(r, ['diabetes', 'CKD', 'oncology', 'cardiology', 'TB'])} cohort`,
]
// Senior colleagues who write on their own (DCM, HR and PM alerts come from you in Office Point).
const SENIORS: { role: string; title: string; msgs: string[]; broadcast?: boolean }[] = [
  { role: 'TL', title: 'Team Lead', msgs: [
    'Stand-up moved to 11:30 today.', 'Please update your Jira tickets before EOD.', 'What is the status of the prod-db patching?',
    'Can you pick up the app crash bug from the backlog?', 'Code freeze for the release is tomorrow 18:00.', 'Need the server health summary by 16:00.',
    'Please pair with the new joiner on the ETL module.', 'Sprint retro at 17:00, add your points.'] },
  { role: 'GM', title: 'General Manager', msgs: [
    'Need the quarterly delivery numbers for the board deck.', 'Good work on the uptime this month. Keep it up.',
    'Join the ops review at 17:00, I want to hear about the outages.', 'Client visit on Friday, keep BM Floor 2 presentable.'] },
  { role: 'MD', title: 'Managing Director', broadcast: true, msgs: [
    'Town hall today at 17:30. Attendance is mandatory.', 'Congratulations to the team on closing the new client.',
    'Office will remain closed on Monday for the festival.', 'Annual day celebrations on the 30th. Families welcome.'] },
  { role: 'FM', title: 'Facilities Manager', broadcast: true, msgs: [
    'AC maintenance on BM Floor 2 from 18:00. Please save your work.', 'Fire drill at 15:00 today. Use the east stairwell.',
    'Server room access cards are being renewed. Collect yours at the front desk.', 'Parking basement B1 is closed tomorrow for cleaning.',
    'Water supply on BM Floor 2 will be off from 13:00 to 14:00.'] },
]
const BROADCAST_NOTE = ['This is an announcement. Replies are turned off.', 'Only the sender can post in this announcement.']
const LOCKED_NOTE = ['Replies are turned off for this alert.', 'This thread is read-only.', 'Replies are closed. Updates go to the incident channel.', "You can't reply to this message."]

function seeded(seed: string): R {
  let s = 0
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}
const person = (r: R) => (r() < 0.95 ? pk(r, SOUTH_NAMES) : pk(r, OTHER_NAMES))

/** At least 1,500 different alerts for one IST day, in a fixed shuffled order. No two share text. */
function dailyAlerts(dayKey: string): Ping[] {
  const r = seeded('alerts-' + dayKey)
  const out: Ping[] = []
  const seen = new Set<string>()
  while (out.length < 1500) {
    const x = r()
    let p: Ping
    if (x < 0.08) {
      const s = pk(r, SENIORS)
      const body = pk(r, s.msgs)
      const noReply = s.broadcast ? pk(r, BROADCAST_NOTE) : r() < 0.35 ? pk(r, LOCKED_NOTE) : undefined
      p = { from: s.role, title: `${s.role} · ${s.title}`, body, topic: '', role: s.title, noReply }
    } else if (x < 0.82) {
      // About three in four alerts come from the servers themselves, not from people.
      const srv = pk(r, SERVERS)
      const [source, body] = pk(r, SYS_T)(r, srv)
      p = { from: srv, title: `${srv} · ${source}`, body, topic: srv, system: true, noReply: r() < 0.65 ? pk(r, SYS_NOTE) : undefined }
    } else {
      const from = person(r)
      const noReply = r() < 0.45 ? pk(r, LOCKED_NOTE) : undefined
      if (x < 0.9) {
        const srv = pk(r, SERVERS)
        p = { from, title: from, body: pk(r, SERVER_T)(r, srv), topic: srv, noReply }
      } else p = { from, title: from, body: pk(r, WORK_T)(r), topic: '', noReply }
    }
    // Seniors may repeat a line on different days but never twice in one day.
    const key = p.role ? p.body : p.system ? `${p.title}|${p.body}` : `${p.from}|${p.body.replace(/\d+/g, '#')}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(p)
  }
  return out
}

let cache: { key: string; list: Ping[] } | null = null
/** Next alert of the day. The position is remembered, so an alert never repeats within the day. */
export function randomPing(): Ping {
  const key = istNow().key
  if (cache?.key !== key) cache = { key, list: dailyAlerts(key) }
  const store = 'marconi.alertIdx.' + key
  let i = 0
  try {
    i = Number(localStorage.getItem(store) ?? 0) || 0
    for (const k of Object.keys(localStorage)) if (k.startsWith('marconi.alertIdx.') && k !== store) localStorage.removeItem(k)
    localStorage.setItem(store, String(i + 1))
  } catch {
    /* storage unavailable: still unique for this session */
  }
  const p = cache.list[i % cache.list.length]
  return { ...p, title: withPlace(p.title), body: withPlace(p.body) }
}

/** For tests: the day's list. */
export const _dailyAlerts = dailyAlerts

/** A believable answer to the user's reply. Nothing is stored or sent. */
export function colleagueReply(p: Ping, said: string): string {
  const r = Math.random
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const q = said.toLowerCase()
  const srv = p.topic || 'it'
  if (p.system) {
    const inc = `INC-${10000 + Math.floor(r() * 89999)}`
    if (/ack|ok|noted|seen|on it/.test(q)) return pick([`Acknowledged by you. ${inc} assigned to you.`, `Alert acknowledged. Escalation paused for 30 min.`])
    if (/resolve|fixed|done|closed/.test(q)) return pick([`${inc} marked resolved. Monitoring for 15 min.`, 'Alert closed. It will reopen if the threshold is crossed again.'])
    if (/silence|mute|snooze/.test(q)) return pick(['Alert silenced for 1 hour.', 'Snoozed until 18:00.'])
    return pick([`Comment added to ${inc}.`, `Noted on ${inc}. Reply "ack", "resolve" or "snooze".`])
  }
  if (p.role || p.starred) {
    if (/thank/.test(q)) return pick(['Welcome.', 'Sure 👍'])
    if (/\?$/.test(q)) return pick(["Let's discuss in the next sync.", "I'll check and let you know.", 'Ping me after lunch, we can go over it.'])
    return pick(['Okay, thanks.', 'Noted. Keep me posted.', 'Good, please share an update by EOD.', 'Thanks for the quick response.', '👍'])
  }
  if (/^(ok|okay|k|sure|fine|done|ack|noted)\b/.test(q)) return pick(['👍', 'Thanks!', 'Cool, thanks.', `Great, I'll update the ticket for ${srv}.`])
  if (/thank/.test(q)) return pick(['Anytime!', 'No problem 🙂', 'Np!'])
  if (/restart|reboot|bounce/.test(q)) return pick([`Restarting ${srv} now…`, `Done, ${srv} is back up. Watching it.`, `Restarted. CPU settling at ${30 + Math.floor(r() * 25)}%.`])
  if (/roll ?back|revert/.test(q)) return pick([`Rolling back ${srv} to the previous build.`, 'Rollback done, errors dropped to zero.'])
  if (/log|check|look/.test(q)) return pick([`Sharing logs from ${srv} in #ops in a minute.`, 'Checked, looks like a slow query. Adding an index.', `Pulling the last hour of logs for ${srv}.`])
  if (/when|time|eta/.test(q)) return pick(['Should be fixed in about 15 min.', 'ETA 30 min, will ping you.', 'Before end of day for sure.'])
  if (/\?$/.test(q)) return pick(['Good question, let me check and get back.', 'Not sure yet, digging in.', 'I think so, confirming now.'])
  if (/yes|go ahead|proceed|approve/.test(q)) return pick([`On it, proceeding with ${srv}.`, 'Going ahead now 👍'])
  if (/no|wait|hold|don't|dont/.test(q)) return pick(['Okay, holding for now.', 'Got it, I will wait for your go-ahead.'])
  return pick([`Got it. I'll keep an eye on ${srv}.`, 'Makes sense, will do.', 'Sure, updating you shortly.', 'Okay 👍'])
}

/** People currently working, for the Team tab: changes with IST time, stable within ten minutes. */
const ROLES = ['Data Engineer', 'Database Admin', 'DevOps Engineer', 'QA Analyst', 'App Developer', 'ML Engineer', 'Network Engineer', 'Support Analyst', 'Data Analyst', 'Security Analyst', 'Site Reliability Engineer', 'ETL Developer', 'Storage Admin', 'Curation Lead']

export function teamNow(d = new Date()) {
  const ist = istNow(d)
  const r = seeded(`team-${ist.key}-${Math.floor(d.getTime() / 600000)}`)
  const n = ist.day === 0 || ist.day === 6 ? 3 + Math.floor(r() * 3) : ist.h < 8 || ist.h > 21 ? 2 + Math.floor(r() * 3) : 8 + Math.floor(r() * 5)
  const tasks = ['prod-api patching', 'ETL batch review', 'ICD-10 mapping', 'App release QA', 'DB index tuning', 'Branch data upload', 'Backup verification', 'GPU job queue', 'Incident follow-up', 'Annotation review', 'API contract review', 'Log cleanup']
  const states = ['Working', 'Working', 'Working', 'In a meeting', 'On a call', 'Reviewing']
  const used = new Set<string>()
  const out: { name: string; state: string; task: string }[] = []
  while (out.length < n) {
    // No people's names here (Devru): each row is a role.
    const name = pk(r, ROLES)
    if (used.has(name)) continue
    used.add(name)
    out.push({ name, state: pk(r, states), task: pk(r, tasks) })
  }
  return out
}

/** Office Point senders: alerts you send on their behalf. */
export const OFFICE_SENDERS = [
  { role: 'DCM', title: 'Data Center Manager' },
  { role: 'HR', title: 'Human Resources' },
  { role: 'PM', title: 'Project Manager' },
]
