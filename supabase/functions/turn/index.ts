// Returns short-lived TURN credentials from Cloudflare so calls connect across mobile networks.
// Secrets: CF_TURN_KEY_ID, CF_TURN_API_TOKEN (Cloudflare dashboard > Realtime > TURN).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  const token = req.headers.get('Authorization')?.replace('Bearer ', '')
  const { data: auth } = await admin.auth.getUser(token)
  if (!auth?.user) return json({ error: 'unauthorized' }, 401)

  const keyId = Deno.env.get('CF_TURN_KEY_ID')
  const apiToken = Deno.env.get('CF_TURN_API_TOKEN')
  if (!keyId || !apiToken) return json({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })

  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 3600 }),
  })
  if (!r.ok) {
    console.error('turn error', r.status, await r.text())
    return json({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })
  }
  return json(await r.json())
})
