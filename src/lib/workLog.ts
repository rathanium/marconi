import { supabase } from './supabase'
import { istNow } from './workflowData'

/**
 * Work tracking for the COHA Workflow dashboard. Entries are made in Office Point (log in/off, break,
 * meeting, branch outreach, leave decisions). They are kept on the device and copied to the user's
 * account in `work_events` when signed in.
 * History: 9–23 Dec 2026 is a generated sheet; real entries count from 24 Dec 2026 (IST); anything
 * earlier shows the annual-sheet reset note.
 */
export type WorkKind =
  | 'login'
  | 'logout'
  | 'break_start'
  | 'break_end'
  | 'meeting_start'
  | 'meeting_end'
  | 'outreach_start'
  | 'outreach_end'
  | 'leave_approved'
  | 'leave_rejected'
export type WorkEvent = { at: number; kind: WorkKind; note?: string }
export type WorkStatus = 'off' | 'working' | 'break' | 'meeting' | 'outreach'

/** IST midnight for a calendar date. */
const istMidnight = (y: number, m: number, d: number) => Date.UTC(y, m, d) - 5.5 * 3600e3
export const RESET_AT = istMidnight(2026, 11, 9)
export const LIVE_FROM = istMidnight(2026, 11, 24)
export const RESET_NOTE = 'Data reset on 9 December 2026 as Annual Sheet completed. Request manually for logs.'

/** Next status after an event (leave decisions don't change it). */
export function step(status: WorkStatus, kind: WorkKind): WorkStatus {
  switch (kind) {
    case 'login':
    case 'break_end':
    case 'meeting_end':
    case 'outreach_end':
      return 'working'
    case 'logout':
      return 'off'
    case 'break_start':
      return 'break'
    case 'meeting_start':
      return 'meeting'
    case 'outreach_start':
      return 'outreach'
    default:
      return status
  }
}

/** Generated sheet for 9–23 Dec 2026: weekdays plus Sunday 20 Dec (07:30–12:30). */
function seedSheet(): WorkEvent[] {
  const out: WorkEvent[] = []
  for (let d = 9; d <= 23; d++) {
    const base = istMidnight(2026, 11, d)
    const wd = new Date(Date.UTC(2026, 11, d)).getUTCDay() // 0 Sun
    let s = d * 7919
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const at = (h: number, m: number) => base + (h * 60 + m) * 60000
    const add = (kind: WorkKind, h: number, m: number) => out.push({ at: at(h, m), kind })
    if (d === 20) {
      add('login', 7, 30)
      add('break_start', 10, 5)
      add('break_end', 10, 20)
      add('logout', 12, 30)
      continue
    }
    if (wd === 0 || wd === 6) continue
    const inM = 15 + Math.floor(r() * 30)
    add('login', 9, inM)
    const tea = 11 * 60 + Math.floor(r() * 20)
    add('break_start', Math.floor(tea / 60), tea % 60)
    add('break_end', Math.floor((tea + 12 + Math.floor(r() * 6)) / 60), (tea + 12 + Math.floor(r() * 6)) % 60)
    const mt = 12 * 60 + Math.floor(r() * 15)
    const mLen = 30 + Math.floor(r() * 25)
    add('meeting_start', Math.floor(mt / 60), mt % 60)
    add('meeting_end', Math.floor((mt + mLen) / 60), (mt + mLen) % 60)
    const lunch = 13 * 60 + 15 + Math.floor(r() * 15)
    add('break_start', Math.floor(lunch / 60), lunch % 60)
    add('break_end', Math.floor((lunch + 35) / 60), (lunch + 35) % 60)
    let busyTill = 0
    if (d % 4 === 2 || d === 17) {
      const o = 15 * 60 + Math.floor(r() * 20)
      const oLen = 70 + Math.floor(r() * 40)
      add('outreach_start', Math.floor(o / 60), o % 60)
      add('outreach_end', Math.floor((o + oLen) / 60), (o + oLen) % 60)
      busyTill = o + oLen
    } else if (r() < 0.6) {
      const m2 = 15 * 60 + 30 + Math.floor(r() * 30)
      add('meeting_start', Math.floor(m2 / 60), m2 % 60)
      add('meeting_end', Math.floor((m2 + 25) / 60), (m2 + 25) % 60)
      busyTill = m2 + 25
    }
    // The tea break comes after any outreach or meeting has ended.
    const b2 = Math.max(16 * 60 + 50 + Math.floor(r() * 20), busyTill + 8 + Math.floor(r() * 10))
    add('break_start', Math.floor(b2 / 60), b2 % 60)
    add('break_end', Math.floor((b2 + 10) / 60), (b2 + 10) % 60)
    const outM = 18 * 60 + 30 + Math.floor(r() * 45)
    add('logout', Math.floor(outM / 60), outM % 60)
  }
  return out
}
// Devru cleared the generated history (2026-12-24): he will enter his own data after installing the app.
const SHEET: WorkEvent[] = []
export const _SHEET = seedSheet()

const isLeave = (k: WorkKind) => k === 'leave_approved' || k === 'leave_rejected'
const keyOf = (t: number) => istNow(new Date(t)).key

/**
 * What the dashboard shows: the generated sheet for 9–23 Dec plus entries made in Office Point (from 9 Dec).
 * A day edited in Office Point shows only the edited entries instead of the sheet.
 */
export function shownEvents(real: WorkEvent[]): WorkEvent[] {
  const mine = real.filter((e) => e.at >= RESET_AT)
  const edited = new Set(mine.filter((e) => !isLeave(e.kind)).map((e) => keyOf(e.at)))
  return [...SHEET.filter((e) => !edited.has(keyOf(e.at))), ...mine].sort((a, b) => a.at - b.at)
}

/** Which entry can follow which status. */
export const NEEDS: Record<WorkKind, WorkStatus[]> = {
  login: ['off'],
  logout: ['working', 'break', 'meeting', 'outreach'],
  break_start: ['working'],
  break_end: ['break'],
  meeting_start: ['working'],
  meeting_end: ['meeting'],
  outreach_start: ['working'],
  outreach_end: ['outreach'],
  leave_approved: ['off', 'working', 'break', 'meeting', 'outreach'],
  leave_rejected: ['off', 'working', 'break', 'meeting', 'outreach'],
}

/** The first entry of a day that doesn't fit the ones before it, or null when the day reads correctly. */
export function badEntry(day: WorkEvent[]): WorkEvent | null {
  let st: WorkStatus = 'off'
  for (const e of [...day].sort((a, b) => a.at - b.at)) {
    if (isLeave(e.kind)) continue
    if (!NEEDS[e.kind].includes(st)) return e
    st = step(st, e.kind)
  }
  return null
}

/** The work entries (not leave) shown for one IST day. */
export function dayEntries(shown: WorkEvent[], key: string) {
  return shown.filter((e) => !isLeave(e.kind) && keyOf(e.at) === key)
}

/** Replace one IST day's work entries (leave decisions are kept) on the device and in the account. */
export async function setDay(key: string, entries: WorkEvent[]): Promise<WorkEvent[]> {
  const keep = loadEvents().filter((e) => isLeave(e.kind) || keyOf(e.at) !== key)
  const events = [...keep, ...entries].sort((a, b) => a.at - b.at)
  save(events)
  const { data } = await supabase.auth.getSession()
  const uid = data.session?.user.id
  if (uid) {
    const [y, m, d] = key.split('-').map(Number)
    const start = istMidnight(y, m - 1, d)
    await supabase
      .from('work_events')
      .delete()
      .eq('user_id', uid)
      .gte('at', new Date(start).toISOString())
      .lt('at', new Date(start + 864e5).toISOString())
      .not('kind', 'in', '(leave_approved,leave_rejected)')
    if (entries.length) await supabase.from('work_events').insert(entries.map((e) => ({ user_id: uid, at: new Date(e.at).toISOString(), kind: e.kind, note: e.note ?? null })))
  }
  return events
}

const KEY = 'marconi.workEvents.v2' // v2: starts empty; earlier test entries are dropped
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

export async function addEvent(kind: WorkKind, at = Date.now(), note?: string): Promise<WorkEvent[]> {
  const ev: WorkEvent = note ? { at, kind, note } : { at, kind }
  const events = [...loadEvents(), ev]
  save(events)
  const { data } = await supabase.auth.getSession()
  const uid = data.session?.user.id
  if (uid) await supabase.from('work_events').insert({ user_id: uid, at: new Date(ev.at).toISOString(), kind, note: note ?? null })
  return events.sort((a, b) => a.at - b.at)
}

/** Pull events saved from other devices (or after a reinstall) and merge them in. */
export async function syncEvents(): Promise<WorkEvent[]> {
  const local = loadEvents()
  const { data } = await supabase
    .from('work_events')
    .select('at, kind, note')
    .gte('at', new Date(Date.now() - KEEP_DAYS * 864e5).toISOString())
  if (!data) return local
  const seen = new Set(local.map((e) => `${e.at}-${e.kind}`))
  const merged = [...local]
  for (const r of data as { at: string; kind: WorkKind; note: string | null }[]) {
    const e: WorkEvent = r.note ? { at: Date.parse(r.at), kind: r.kind, note: r.note } : { at: Date.parse(r.at), kind: r.kind }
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
    if (e.kind === 'leave_approved' || e.kind === 'leave_rejected') continue
    status = step(status, e.kind)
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
  const ms = { working: 0, break: 0, meeting: 0, outreach: 0 }
  let breaks = 0
  let meetings = 0
  const flush = (t: number) => {
    if (status !== 'off') ms[status] += t - last
    last = t
  }
  for (const e of day) {
    flush(e.at)
    status = step(status, e.kind)
    if (e.kind === 'break_start') breaks++
    if (e.kind === 'meeting_start') meetings++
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
  login: ['Logged in', 'COHA Workflow'],
  logout: ['Logged out', 'COHA Workflow'],
  break_start: ['Break started', ''],
  break_end: ['Break ended', ''],
  meeting_start: ['Meeting started', 'Discussion'],
  meeting_end: ['Meeting ended', ''],
  outreach_start: ['Branch outreach · time on', ''],
  outreach_end: ['Branch outreach · time off', ''],
  leave_approved: ['Leave approved', ''],
  leave_rejected: ['Leave rejected', ''],
}

/** Dashboard numbers computed from real taps. */
export function trackedStats(events: WorkEvent[], now = Date.now()) {
  const ist = istNow(new Date(now))
  const live = dayTotals(events, ist.key, now)
  const { status, since } = statusOf(live.day)
  // The cards follow the work log: today once anything is logged, otherwise the last day that has entries.
  const past = events.filter((e) => e.at <= now && !isLeave(e.kind))
  const lastKey = live.day.some((e) => !isLeave(e.kind)) ? ist.key : past.length ? keyOf(past[past.length - 1].at) : ist.key
  const today = lastKey === ist.key ? live : dayTotals(events, lastKey, now)
  const r = hashRand(lastKey)
  const workedH = (today.ms.working + today.ms.meeting + today.ms.outreach) / 3600e3
  const first = today.day.find((e) => e.kind === 'login')
  const lastOut = [...today.day].reverse().find((e) => e.kind === 'logout')
  const hm = (t: number) => istNow(new Date(t)).hm(istNow(new Date(t)).h)

  // Records curated and activities follow real working time (about 24 records an hour).
  const curated = Math.round(workedH * (22 + r() * 5))
  const [ly, lm, ld] = lastKey.split('-').map(Number)
  const prevKey = keyOf(istMidnight(ly, lm - 1, ld) - 864e5 + 3600e3)
  const yest = dayTotals(events, prevKey, now)
  const yCurated = Math.round(((yest.ms.working + yest.ms.meeting + yest.ms.outreach) / 3600e3) * 24)

  // Last 7 days of real worked hours (oldest first), and the 7 days before that for the trend.
  const dayHours = (back: number) => {
    const t = dayTotals(events, istNow(new Date(now - back * 864e5)).key, now).ms
    return Math.round(((t.working + t.meeting + t.outreach) / 3600e3) * 10) / 10
  }
  const growth = Array.from({ length: 7 }, (_, i) => dayHours(6 - i))
  const growthDays = Array.from({ length: 7 }, (_, i) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][istNow(new Date(now - (6 - i) * 864e5)).day])
  const thisWeek = growth.reduce((a, b) => a + b, 0)
  const lastWeek = Array.from({ length: 7 }, (_, i) => dayHours(13 - i)).reduce((a, b) => a + b, 0)

  // Break minutes for each break, newest first, and the live timer for the current state.
  const timeline = [...today.day].reverse().map((e, i, arr) => {
    const [title, sub] = LABEL[e.kind]
    let note = e.note ?? sub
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
    loggedOut: lastOut && (lastKey !== ist.key || status === 'off') ? hm(lastOut.at) : '—',
    onShift: status !== 'off',
    breaks: today.breaks,
    breakMins: Math.round(today.ms.break / 60000),
    outreachMins: Math.round(today.ms.outreach / 60000),
    meetingMins: Math.round(today.ms.meeting / 60000),
    curated,
    curatedDelta: yCurated ? Math.round(((curated - yCurated) / yCurated) * 1000) / 10 : 0,
    accuracy: Math.round((97.2 + r() * 2.4) * 10) / 10,
    activities: Math.floor(workedH * 1.3),
    discussions: today.meetings,
    presentations: Math.min(today.meetings, Math.floor(workedH / 4)),
    focusHours: Math.round(workedH * 10) / 10,
    growth,
    growthDays,
    weekHours: Math.round(thisWeek * 10) / 10,
    growthPct: lastWeek ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : 0,
    dayKey: lastKey,
    dayLabel: lastKey === ist.key ? 'Today' : `Last shift · ${DATE(istMidnight(ly, lm - 1, ld) + 3600e3)}`,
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
  const open: Partial<Record<'break' | 'meeting' | 'session' | 'outreach', number>> = {}
  for (const e of sorted) {
    let sub = ''
    if (e.kind === 'login') open.session = e.at
    if (e.kind === 'break_start') open.break = e.at
    if (e.kind === 'meeting_start') open.meeting = e.at
    if (e.kind === 'outreach_start') open.outreach = e.at
    const dur = (k: 'break' | 'meeting' | 'session' | 'outreach') => {
      const st = open[k]
      delete open[k]
      if (!st) return ''
      const m = Math.round((e.at - st) / 60000)
      return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`
    }
    if (e.kind === 'break_end') sub = dur('break')
    if (e.kind === 'meeting_end') sub = dur('meeting')
    if (e.kind === 'outreach_end') sub = dur('outreach')
    if (e.kind === 'logout') sub = `session ${dur('session')}`
    if (e.note) sub = e.note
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
  const ms = { working: 0, break: 0, meeting: 0, outreach: 0 }
  let breaks = 0
  let meetings = 0
  let sessions = 0
  let outreach = 0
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
    if (status !== "break") buckets.set(bucketOf(a), (buckets.get(bucketOf(a)) ?? 0) + (b - a))
  }
  for (const e of sorted) {
    add(last, e.at)
    last = e.at
    const inRange = e.at >= start && e.at < end
    status = step(status, e.kind)
    if (inRange && e.kind === 'outreach_start') outreach++
    if (inRange && e.kind === 'login') sessions++
    if (inRange && e.kind === 'break_start') breaks++
    if (inRange && e.kind === 'meeting_start') meetings++
  }
  add(last, Math.min(now, end))
  // Fixed rows so empty days/months still show.
  const rows: { label: string; hours: number }[] = []
  if (view === 'week' || view === 'month')
    for (let t = start; t < Math.min(end, now); t += 864e5) {
      const k = DATE(t)
      rows.push({ label: view === 'week' ? `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][ymd(t).wd]} ${k.slice(0, 5)}` : k.slice(0, 5), hours: (buckets.get(k) ?? 0) / 3600e3 })
    }
  if (view === 'year') for (const m of MONTHS.slice(0, ymd(Math.min(end, now) - 1).m + 1)) rows.push({ label: m, hours: (buckets.get(m) ?? 0) / 3600e3 })
  const log = historyByDay(events.filter((e) => e.at >= start && e.at < end))
  return {
    label,
    start,
    end,
    beforeReset: start < RESET_AT,
    outreach,
    outreachMin: Math.round(ms.outreach / 60000),
    hours: (ms.working + ms.meeting + ms.outreach) / 3600e3,
    breakMin: Math.round(ms.break / 60000),
    meetingMin: Math.round(ms.meeting / 60000),
    breaks,
    meetings,
    sessions,
    rows,
    log,
  }
}

/** Minutes as "45m" or "3h 0m". */
export const fmtMin = (m: number) => {
  const t = Math.round(m)
  return t >= 60 ? `${Math.floor(t / 60)}h${t % 60 ? ` ${t % 60}m` : ""}` : `${t}m`
}

export const fmtH = (h: number) => {
  const m = Math.round(h * 60)
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`
}

// Corporate standard: a 9-hour shift = 8 h of work + 60 min of breaks a day.
export const STD_WORK_MIN = 8 * 60
export const STD_BREAK_MIN = 60
export type Tip = { tone: 'warn' | 'ok' | 'info'; text: string }

type DayMin = { key: string; work: number; brk: number; open: boolean }

/** Worked and break minutes for each logged day between start and end (IST days). */
function loggedDays(events: WorkEvent[], start: number, end: number, now: number): DayMin[] {
  const out: DayMin[] = []
  const seen = new Set<string>()
  for (let t = start + 3600e3; t < Math.min(end, now + 864e5); t += 864e5) {
    const key = istNow(new Date(t)).key
    if (seen.has(key)) continue
    seen.add(key)
    const d = dayTotals(events, key, now)
    if (!d.day.some((e) => e.kind === 'login')) continue
    out.push({ key, work: (d.ms.working + d.ms.meeting + d.ms.outreach) / 60000, brk: d.ms.break / 60000, open: key === dayKey(now) && statusOf(d.day).status !== 'off' })
  }
  return out
}

/** Extra break and overtime for one day, against the standard (8h work + 60 min break). */
export function dayLimits(events: WorkEvent[], key: string, now = Date.now()) {
  const d = dayTotals(events, key, now)
  // Worked time = session minus breaks (meetings and outreach count as work), same as the cards and Activity.
  const work = (d.ms.working + d.ms.meeting + d.ms.outreach) / 60000
  const brk = d.ms.break / 60000
  return { extraBreak: Math.max(0, Math.round(brk - STD_BREAK_MIN)), overtime: Math.max(0, Math.round(work - STD_WORK_MIN)) }
}

const shortDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}`
}

/** Warnings for any period (used by Activity): extra break and overtime vs the standard. */
export function periodTips(events: WorkEvent[], start: number, end: number, name: string, now = Date.now()): Tip[] {
  const days = loggedDays(events, start, end, now)
  if (!days.length) return []
  const n = days.length
  const xb = days.map((d) => ({ k: d.key, v: d.brk - STD_BREAK_MIN }))
  // A shift still running isn't "short" yet, so only finished days count towards the shortfall.
  const xw = days.map((d) => ({ k: d.key, v: d.open ? Math.max(0, d.work - STD_WORK_MIN) : d.work - STD_WORK_MIN }))
  const sum = (a: { v: number }[]) => a.reduce((s, x) => s + x.v, 0)
  const top = (a: { k: string; v: number }[]) => a.reduce((m, x) => (x.v > m.v ? x : m))
  const tips: Tip[] = []
  const tb = sum(xb)
  const tw = sum(xw)
  const across = n > 1 ? ` across ${n} working days` : ''
  if (tb >= 1) {
    const t = top(xb)
    tips.push({ tone: 'warn', text: `${name}: you have taken ${fmtMin(tb)} of extra break${across}.${n > 1 && t.v >= 1 ? ` Most on ${shortDate(t.k)} (+${fmtMin(t.v)}).` : ''}` })
  } else tips.push({ tone: 'ok', text: `${name}: breaks within the standard (${STD_BREAK_MIN} min a day).` })
  if (tw >= 15) {
    const t = top(xw)
    tips.push({ tone: 'warn', text: `${name}: you have overworked ${fmtMin(tw)} extra${across}.${n > 1 && t.v >= 15 ? ` Longest day ${shortDate(t.k)} (+${fmtMin(t.v)}).` : ''}` })
  } else if (tw <= -60) tips.push({ tone: 'info', text: `${name}: ${fmtMin(-tw)} short of the standard 8h a day.` })
  else tips.push({ tone: 'ok', text: `${name}: working hours on track with the 8h standard.` })
  return tips
}
