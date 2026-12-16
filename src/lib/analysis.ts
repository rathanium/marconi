import { supabase } from './supabase'

export type CallLog = {
  id: string
  caller: string
  callee: string
  video: boolean
  started_at: string
  answered_at: string | null
  ended_at: string | null
  status: 'ringing' | 'answered' | 'declined' | 'missed' | 'cancelled'
}

export async function loadCallLogs(days = 120): Promise<CallLog[]> {
  const since = new Date(Date.now() - days * 864e5).toISOString()
  const { data } = await supabase.from('call_logs').select('*').gte('started_at', since).order('started_at', { ascending: false })
  return (data ?? []) as CallLog[]
}

export const PARTS = ['Morning', 'Afternoon', 'Evening', 'Night'] as const
/** Morning 5–12, Afternoon 12–17, Evening 17–21, Night 21–5 (local time). */
export function partOfDay(d: Date) {
  const h = d.getHours()
  return h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 21 ? 2 : 3
}

const talkSecs = (c: CallLog) =>
  c.answered_at && c.ended_at ? Math.max(0, (Date.parse(c.ended_at) - Date.parse(c.answered_at)) / 1000) : 0

function startOfDay(d = new Date()) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export function analyse(logs: CallLog[], me: string) {
  const today = startOfDay()
  const week = startOfDay()
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7)) // Monday
  const month = new Date(today.getFullYear(), today.getMonth(), 1)

  const out = {
    talk: { today: 0, week: 0, month: 0 },
    parts: [0, 0, 0, 0],
    dialled: 0,
    incoming: 0,
    attended: 0,
    declined: 0,
    missed: 0,
    cancelled: 0,
    longest: 0,
    answeredCount: 0,
    last7: [] as { label: string; secs: number }[],
    perFriend: {} as Record<string, { secs: number; calls: number }>,
  }
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    out.last7.push({ label: d.toLocaleDateString([], { weekday: 'short' }), secs: 0 })
  }

  for (const c of logs) {
    const outgoing = c.caller === me
    const peer = outgoing ? c.callee : c.caller
    const start = new Date(c.started_at)
    // A row still "ringing" after 2 minutes was never picked up.
    const status = c.status === 'ringing' && Date.now() - start.getTime() > 120000 ? 'missed' : c.status
    if (outgoing) out.dialled++
    else {
      out.incoming++
      if (status === 'answered') out.attended++
      if (status === 'declined') out.declined++
      if (status === 'missed') out.missed++
    }
    if (outgoing && status === 'cancelled') out.cancelled++

    const secs = talkSecs(c)
    if (!secs) continue
    const at = new Date(c.answered_at!)
    out.answeredCount++
    out.longest = Math.max(out.longest, secs)
    if (at >= today) out.talk.today += secs
    if (at >= week) out.talk.week += secs
    if (at >= month) out.talk.month += secs
    out.parts[partOfDay(at)] += secs
    const dayIdx = 6 - Math.floor((today.getTime() - startOfDay(at).getTime()) / 864e5)
    if (dayIdx >= 0 && dayIdx < 7) out.last7[dayIdx].secs += secs
    const f = (out.perFriend[peer] ??= { secs: 0, calls: 0 })
    f.secs += secs
    f.calls++
  }
  return out
}

export function fmtDuration(secs: number) {
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  if (h) return `${h}h ${m}m`
  if (m) return `${m}m ${Math.round(secs % 60)}s`
  return `${Math.round(secs)}s`
}
