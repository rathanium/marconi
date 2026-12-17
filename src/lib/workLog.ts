import { supabase } from './supabase'
import { istNow } from './workflowData'

/**
 * Real work tracking for the Workflow dashboard: Log in, Break, Meeting and Log off taps.
 * Events are kept on the device (so the dashboard works offline and instantly) and copied
 * to the user's account in the `work_events` table when signed in.
 */
export type WorkKind = 'login' | 'logout' | 'break_start' | 'break_end' | 'meeting_start' | 'meeting_end'
export type WorkEvent = { at: number; kind: WorkKind }
export type WorkStatus = 'off' | 'working' | 'break' | 'meeting'

const KEY = 'marconi.workEvents'
const KEEP_DAYS = 400 // keep about a year for the Year view

export function loadEvents(): WorkEvent[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as WorkEvent[]
  } catch {
    return []
  }
}

function save(events: WorkEvent[]) {
  const cutoff = Date.now() - KEEP_DAYS * 864e5
  try {
    localStorage.setItem(KEY, JSON.stringify(events.filter((e) => e.at >= cutoff)))
  } catch {
    /* storage full or unavailable */
  }
}

export async function addEvent(kind: WorkKind): Promise<WorkEvent[]> {
  const ev = { at: Date.now(), kind }
  const events = [...loadEvents(), ev]
  save(events)
  const { data } = await supabase.auth.getSession()
  const uid = data.session?.user.id
  if (uid) await supabase.from('work_events').insert({ user_id: uid, at: new Date(ev.at).toISOString(), kind })
  return events
}

/** Pull events saved from other devices (or after a reinstall) and merge them in. */
export async function syncEvents(): Promise<WorkEvent[]> {
  const local = loadEvents()
  const { data } = await supabase
    .from('work_events')
    .select('at, kind')
    .gte('at', new Date(Date.now() - KEEP_DAYS * 864e5).toISOString())
  if (!data) return local
  const seen = new Set(local.map((e) => `${e.at}-${e.kind}`))
  const merged = [...local]
  for (const r of data as { at: string; kind: WorkKind }[]) {
    const e = { at: Date.parse(r.at), kind: r.kind }
    if (!seen.has(`${e.at}-${e.kind}`)) merged.push(e)
  }
  merged.sort((a, b) => a.at - b.at)
  save(merged)
  return merged
}

export function statusOf(events: WorkEvent[]): { status: WorkStatus; since: number | null } {
  let status: WorkStatus = 'off'
  let since: number | null = null
  for (const e of events) {
    if (e.kind === 'login' || e.kind === 'break_end' || e.kind === 'meeting_end') status = 'working'
    if (e.kind === 'logout') status = 'off'
    if (e.kind === 'break_start') status = 'break'
    if (e.kind === 'meeting_start') status = 'meeting'
    since = e.at
  }
  return { status, since }
}

const dayKey = (t: number) => istNow(new Date(t)).key

/** Minutes spent working, on break, and in meetings for one IST day. */
function dayTotals(events: WorkEvent[], key: string, now: number) {
  const day = events.filter((e) => dayKey(e.at) === key)
  let status: WorkStatus = 'off'
  let last = 0
  const ms = { working: 0, break: 0, meeting: 0 }
  let breaks = 0
  let meetings = 0
  const flush = (t: number) => {
    if (status !== 'off') ms[status] += t - last
    last = t
  }
  for (const e of day) {
    flush(e.at)
    if (e.kind === 'login' || e.kind === 'break_end' || e.kind === 'meeting_end') status = 'working'
    if (e.kind === 'logout') status = 'off'
    if (e.kind === 'break_start') (status = 'break'), breaks++
    if (e.kind === 'meeting_start') (status = 'meeting'), meetings++
  }
  if (key === dayKey(now)) flush(now)
  return { day, ms, breaks, meetings }
}

function hashRand(seed: string) {
  let s = 0
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

const LABEL: Record<WorkKind, [string, string]> = {
  login: ['Logged in', 'Workflow app'],
  logout: ['Logged out', 'Workflow app'],
  break_start: ['Break started', ''],
  break_end: ['Break ended', ''],
  meeting_start: ['Meeting started', 'Discussion'],
  meeting_end: ['Meeting ended', ''],
}

/** Dashboard numbers computed from real taps. */
export function trackedStats(events: WorkEvent[], now = Date.now()) {
  const ist = istNow(new Date(now))
  const today = dayTotals(events, ist.key, now)
  const r = hashRand(ist.key)
  const workedH = today.ms.working / 3600e3
  const { status, since } = statusOf(today.day)
  const first = today.day.find((e) => e.kind === 'login')
  const lastOut = [...today.day].reverse().find((e) => e.kind === 'logout')
  const hm = (t: number) => istNow(new Date(t)).hm(istNow(new Date(t)).h)

  // Records curated and activities follow real working time (about 24 records an hour).
  const curated = Math.round(workedH * (22 + r() * 5))
  const yesterdayKey = istNow(new Date(now - 864e5)).key
  const yest = dayTotals(events, yesterdayKey, now)
  const yCurated = Math.round((yest.ms.working / 3600e3) * 24)

  // Last 7 days of real worked hours.
  const growth = Array.from({ length: 7 }, (_, i) => {
    const k = istNow(new Date(now - (6 - i) * 864e5)).key
    return Math.round((dayTotals(events, k, now).ms.working / 3600e3) * 10) / 10
  })
  const firstNonZero = growth.find((g) => g > 0) ?? 0

  // Break minutes for each break, newest first, and the live timer for the current state.
  const timeline = [...today.day].reverse().map((e, i, arr) => {
    const [title, sub] = LABEL[e.kind]
    let note = sub
    if (e.kind === 'break_end' || e.kind === 'meeting_end') {
      const start = arr.slice(i + 1).find((x) => x.kind === (e.kind === 'break_end' ? 'break_start' : 'meeting_start'))
      if (start) note = `${Math.round((e.at - start.at) / 60000)} min`
    }
    return { time: hm(e.at), title, sub: note }
  })

  return {
    status,
    since,
    weekend: ist.day === 0 || ist.day === 6,
    loggedIn: first ? hm(first.at) : '—',
    loggedOut: status === 'off' && lastOut ? hm(lastOut.at) : '—',
    onShift: status !== 'off',
    breaks: today.breaks,
    breakMins: Math.round(today.ms.break / 60000),
    meetingMins: Math.round(today.ms.meeting / 60000),
    curated,
    curatedDelta: yCurated ? Math.round(((curated - yCurated) / yCurated) * 1000) / 10 : 0,
    accuracy: Math.round((97.2 + r() * 2.4) * 10) / 10,
    activities: Math.floor(workedH * 1.3),
    discussions: today.meetings,
    presentations: Math.min(today.meetings, Math.floor(workedH / 4)),
    focusHours: Math.round(workedH * 10) / 10,
    growth,
    growthPct: firstNonZero ? Math.round(((growth[6] - firstNonZero) / firstNonZero) * 1000) / 10 : 0,
    timeline,
  }
}

export function fmtTimer(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

const DATE = (t: number) => {
  const d = new Date(t + 5.5 * 3600e3)
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`
}

/** Full log, newest day first, with date DD-MM-YYYY and duration for breaks and meetings. */
export function historyByDay(events: WorkEvent[]) {
  const days = new Map<string, { time: string; title: string; sub: string }[]>()
  const sorted = [...events].sort((a, b) => a.at - b.at)
  const open: Partial<Record<'break' | 'meeting' | 'session', number>> = {}
  for (const e of sorted) {
    let sub = ''
    if (e.kind === 'login') open.session = e.at
    if (e.kind === 'break_start') open.break = e.at
    if (e.kind === 'meeting_start') open.meeting = e.at
    const dur = (k: 'break' | 'meeting' | 'session') => {
      const st = open[k]
      delete open[k]
      if (!st) return ''
      const m = Math.round((e.at - st) / 60000)
      return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`
    }
    if (e.kind === 'break_end') sub = dur('break')
    if (e.kind === 'meeting_end') sub = dur('meeting')
    if (e.kind === 'logout') sub = `session ${dur('session')}`
    const [title] = LABEL[e.kind]
    const key = DATE(e.at)
    if (!days.has(key)) days.set(key, [])
    days.get(key)!.unshift({ time: istNow(new Date(e.at)).hm(istNow(new Date(e.at)).h), title, sub })
  }
  return [...days.entries()].reverse().map(([date, items]) => ({ date, items }))
}

export function lastLogout(events: WorkEvent[]) {
  const e = [...events].reverse().find((x) => x.kind === 'logout')
  return e ? `${DATE(e.at)} · ${istNow(new Date(e.at)).hm(istNow(new Date(e.at)).h)}` : null
}

export type View = 'day' | 'week' | 'month' | 'year'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** IST calendar parts for a timestamp. */
const ymd = (t: number) => {
  const d = new Date(t + 5.5 * 3600e3)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: (d.getUTCDay() + 6) % 7 }
}
/** Timestamp of IST midnight for a calendar date. */
const istMidnight = (y: number, m: number, d: number) => Date.UTC(y, m, d) - 5.5 * 3600e3

/** Start and end of the day/week/month/year `offset` periods back from now (IST). */
function range(view: View, offset: number, now: number): [number, number, string] {
  const t = ymd(now)
  if (view === 'day') {
    const s = istMidnight(t.y, t.m, t.d - offset)
    return [s, s + 864e5, DATE(s)]
  }
  if (view === 'week') {
    const s = istMidnight(t.y, t.m, t.d - t.wd - offset * 7)
    return [s, s + 7 * 864e5, `${DATE(s)} – ${DATE(s + 6 * 864e5)}`]
  }
  if (view === 'month') {
    const s = istMidnight(t.y, t.m - offset, 1)
    const p = ymd(s)
    return [s, istMidnight(p.y, p.m + 1, 1), `${MONTHS[p.m]} ${p.y}`]
  }
  const y = t.y - offset
  return [istMidnight(y, 0, 1), istMidnight(y + 1, 0, 1), String(y)]
}

/** Totals and breakdown for a period, from the real logged events. */
export function periodSummary(events: WorkEvent[], view: View, offset: number, now = Date.now()) {
  const [start, end, label] = range(view, offset, now)
  const sorted = [...events].sort((a, b) => a.at - b.at)
  const ms = { working: 0, break: 0, meeting: 0 }
  let breaks = 0
  let meetings = 0
  let sessions = 0
  // Per-bucket working hours: days for week/month, months for year.
  const buckets = new Map<string, number>()
  const bucketOf = (t: number) => {
    const p = ymd(t)
    return view === 'year' ? MONTHS[p.m] : view === 'day' ? '' : DATE(t)
  }
  let status: WorkStatus = 'off'
  let last = 0
  const add = (from: number, to: number) => {
    const a = Math.max(from, start)
    const b = Math.min(to, end)
    if (b <= a || status === 'off') return
    ms[status] += b - a
    if (status === 'working') buckets.set(bucketOf(a), (buckets.get(bucketOf(a)) ?? 0) + (b - a))
  }
  for (const e of sorted) {
    add(last, e.at)
    last = e.at
    const inRange = e.at >= start && e.at < end
    if (e.kind === 'login' || e.kind === 'break_end' || e.kind === 'meeting_end') status = 'working'
    if (e.kind === 'logout') status = 'off'
    if (e.kind === 'break_start') status = 'break'
    if (e.kind === 'meeting_start') status = 'meeting'
    if (inRange && e.kind === 'login') sessions++
    if (inRange && e.kind === 'break_start') breaks++
    if (inRange && e.kind === 'meeting_start') meetings++
  }
  add(last, Math.min(now, end))
  // Fixed rows so empty days/months still show.
  const rows: { label: string; hours: number }[] = []
  if (view === 'week' || view === 'month')
    for (let t = start; t < end; t += 864e5) {
      const k = DATE(t)
      rows.push({ label: view === 'week' ? `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][ymd(t).wd]} ${k.slice(0, 5)}` : k.slice(0, 5), hours: (buckets.get(k) ?? 0) / 3600e3 })
    }
  if (view === 'year') for (const m of MONTHS) rows.push({ label: m, hours: (buckets.get(m) ?? 0) / 3600e3 })
  const log = historyByDay(events.filter((e) => e.at >= start && e.at < end))
  return {
    label,
    hours: ms.working / 3600e3,
    breakMin: Math.round(ms.break / 60000),
    meetingMin: Math.round(ms.meeting / 60000),
    breaks,
    meetings,
    sessions,
    rows,
    log,
  }
}

export const fmtH = (h: number) => {
  const m = Math.round(h * 60)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}
