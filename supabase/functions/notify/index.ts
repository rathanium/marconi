// Sends a Web Push alert to a friend's devices (new message, incoming call, or ping).
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (e.g. mailto:you@example.com)
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'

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

  const { to, type, body } = await req.json().catch(() => ({}))
  if (typeof to !== 'string' || !['message', 'call', 'ping'].includes(type)) return json({ error: 'bad request' }, 400)

  const { data: friends } = await admin.rpc('are_friends', { a: from, b: to })
  if (!friends) return json({ error: 'not friends' }, 403)

  const { data: profile } = await admin.from('profiles').select('username, display_name').eq('id', from).single()
  const { data: settings } = await admin.from('user_settings').select('discreet, disguise').eq('user_id', to).maybeSingle()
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
  const payload = JSON.stringify(
    settings?.discreet
      ? { type, from, discreet: true, icon: d.icon, ...d.texts[type] }
      : {
          type,
          from,
          title: type === 'call' ? `📞 ${name} is calling` : type === 'ping' ? `🔔 ${name}` : name,
          body: type === 'ping' ? `${name} needs you now!` : text,
        },
  )

  const { data: subs } = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', to)
  let sent = 0
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: type === 'call' ? 45 : 86400, urgency: type === 'message' ? 'normal' : 'high' },
        )
        sent++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id)
        else console.error('push failed', code, e)
      }
    }),
  )
  return json({ sent })
})
