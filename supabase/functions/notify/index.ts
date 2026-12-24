// Sends a Web Push alert to a friend's devices (new message, incoming call, or ping).
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (e.g. mailto:you@example.com)
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'
import { importPKCS8, SignJWT } from 'npm:jose@5'

// Android app alerts go through Firebase Cloud Messaging (secret FCM_SERVICE_ACCOUNT = service account JSON).
const fcmAccount = (() => {
  try {
    return JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '')
  } catch {
    return null
  }
})()
let fcmToken: { value: string; exp: number } | null = null
async function fcmAccessToken() {
  if (fcmToken && fcmToken.exp > Date.now() + 60000) return fcmToken.value
  const key = await importPKCS8(fcmAccount.private_key, 'RS256')
  const now = Math.floor(Date.now() / 1000)
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(fcmAccount.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key)
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  const j = await r.json()
  fcmToken = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 }
  return fcmToken.value
}
async function sendFcm(token: string, p: { title: string; body: string; type: string; from: string }) {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${fcmAccount.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await fcmAccessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        data: { type: p.type, from: p.from },
        android: {
          priority: 'high',
          ttl: p.type === 'call' ? '45s' : '86400s',
          notification: {
            title: p.title,
            body: p.body,
            channel_id: p.type === 'message' ? 'messages' : 'calls',
            tag: p.type === 'message' ? `chat-${p.from}` : `call-${p.from}`,
          },
        },
      },
    }),
  })
  return r.status
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
)

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  const token = req.headers.get('Authorization')?.replace('Bearer ', '')
  const { data: auth } = await admin.auth.getUser(token)
  if (!auth?.user) return json({ error: 'unauthorized' }, 401)
  const from = auth.user.id

  const { to, group, type, body } = await req.json().catch(() => ({}))
  if (!['message', 'call', 'ping'].includes(type)) return json({ error: 'bad request' }, 400)

  // Recipients: one friend, or every other member of a group the sender belongs to.
  let recipients: string[] = []
  let groupName = ''
  if (typeof group === 'string') {
    const { data: members } = await admin.from('group_members').select('user_id').eq('group_id', group)
    const ids = (members ?? []).map((m) => m.user_id as string)
    if (!ids.includes(from)) return json({ error: 'not a member' }, 403)
    recipients = ids.filter((id) => id !== from)
    const { data: g } = await admin.from('groups').select('name').eq('id', group).single()
    groupName = g?.name ?? 'Group'
  } else if (typeof to === 'string') {
    const { data: friends } = await admin.rpc('are_friends', { a: from, b: to })
    if (!friends) return json({ error: 'not friends' }, 403)
    recipients = [to]
  } else return json({ error: 'bad request' }, 400)

  let sent = 0
  await Promise.all(recipients.map(async (rcpt) => (sent += await pushTo(rcpt))))
  return json({ sent })

  async function pushTo(to: string): Promise<number> {

  const { data: profile } = await admin.from('profiles').select('username, display_name').eq('id', from).single()
  const { data: saved } = await admin.from('user_settings').select('discreet, disguise').eq('user_id', to).maybeSingle()
  // The admin (Rathan) only ever gets the COHA Workflow cryptic alerts, whatever their settings say: never a name or a message.
  const { data: isAdmin } = await admin.from('admins').select('user_id').eq('user_id', to).maybeSingle()
  const settings = isAdmin ? { discreet: true, disguise: 'dashboard' } : saved
  const name = profile?.display_name || profile?.username || 'A friend'
  const text = String(body ?? '').slice(0, 140)

  // Discreet mode: the alert must not reveal a name, message, or that it's a call.
  const disguises: Record<string, { icon: string; texts: Record<string, { title: string; body: string }> }> = {
    calculator: {
      icon: '/calc-192.png',
      texts: {
        message: { title: 'Calculator', body: 'History synced' },
        call: { title: 'Calculator', body: 'Sync request pending. Tap to review.' },
        ping: { title: 'Calculator', body: 'Action needed. Tap to review.' },
      },
    },
    dashboard: {
      icon: '/workflow-192.png',
      texts: {
        message: { title: 'P3 · Latency elevated on prod-db-01', body: 'Query latency has exceeded 800 ms for the past 5 minutes. We are monitoring for customer impact.' },
        call: { title: 'Meeting invite · Data review', body: 'Data presentation on ingestion volumes and quality trends is starting now on the ops bridge.' },
        ping: { title: 'CRITICAL · Data integrity alert', body: 'Checksum mismatch detected in patient_records, batch 2412-B. Ingestion has been halted. Immediate attention required. Please acknowledge.' },
      },
    },
    assistant: {
      icon: '/assist-192.png',
      texts: {
        message: { title: 'Assistant', body: 'Your daily tip is ready ✨' },
        call: { title: 'Assistant', body: 'Reminder: you have something scheduled now. Tap to view.' },
        ping: { title: 'Assistant', body: 'A quick question is waiting for you.' },
      },
    },
  }
  const d = disguises[settings?.disguise ?? 'calculator'] ?? disguises.calculator
  // COHA Workflow (admin): messages read as a server incident that escalates while messages stay unread.
  if ((settings?.disguise ?? 'calculator') === 'dashboard' && type === 'message') {
    const since = new Date(Date.now() - 30 * 60000).toISOString()
    const { count } = await admin.from('messages').select('id', { count: 'exact', head: true }).eq('recipient_id', to).is('read_at', null).gte('created_at', since)
    d.texts.message = incidentText(Math.max(1, count ?? 1))
  }
  const who = groupName ? `${name} · ${groupName}` : name
  const payload = JSON.stringify(
    settings?.discreet
      ? { type, from: group ?? from, discreet: true, icon: d.icon, ...d.texts[type], ...(settings?.disguise === 'dashboard' ? { readOnly: true } : {}) }
      : {
          type,
          from: group ?? from,
          group: !!group,
          title: type === 'call' ? (group ? `📞 ${groupName}: conference call` : `📞 ${name} is calling`) : type === 'ping' ? `🔔 ${who}` : who,
          body: type === 'ping' ? `${name} needs you now!` : type === 'call' && group ? `${name} started a call` : text,
        },
  )

  const { data: subs } = await admin.from('push_subscriptions').select('id, kind, endpoint, p256dh, auth').eq('user_id', to)
  const parsed = JSON.parse(payload)
  let n = 0
  await Promise.all(
    (subs ?? []).map(async (s) => {
      if (s.kind === 'fcm') {
        if (!fcmAccount) return
        const status = await sendFcm(s.endpoint, parsed)
        if (status === 404) await admin.from('push_subscriptions').delete().eq('id', s.id)
        else if (status < 300) n++
        return
      }
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: type === 'call' ? 45 : 86400, urgency: type === 'message' ? 'normal' : 'high' },
        )
        n++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id)
        else console.error('push failed', code, e)
      }
    }),
  )
  return n
  }
})

/** Server incident wording for the admin's disguised message alerts; level grows with unread messages. */
function incidentText(level: number) {
  const steps = [
    { title: 'P3 · Latency elevated on prod-db-01', body: 'Query latency has exceeded 800 ms for the past 5 minutes. We are monitoring for customer impact.' },
    { title: 'P2 · prod-db-01 degraded', body: 'Latency continues to rise and the error rate is now 4%. Two downstream services are affected. Please review.' },
    { title: 'P1 · Partial outage on prod-db-01', body: 'Replication has stalled and API errors are at 18%. Branch uploads are failing. Your attention is required.' },
    { title: 'SEV-1 · Major incident declared', body: 'The prod-db-01 cluster is unresponsive and failover has not completed. Data sync is paused across all branches. Join the incident bridge now.' },
  ]
  return steps[Math.min(level, steps.length) - 1]
}
