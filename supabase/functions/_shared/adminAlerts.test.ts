// Run: node supabase/functions/_shared/adminAlerts.test.ts  (Node 22.6+ strips the types)
import assert from 'node:assert/strict'
import { ADMIN_TITLES, adminAlert, safeAdminAlert } from './adminAlerts.ts'

const leaks = ['Manu', 'Adi', 'Vasu', 'Manasa', 'needs you', 'is calling', 'conference call', 'started a call', '🔔', '📞', 'hey', 'Tap to join']
let checked = 0
for (const type of ['message', 'call', 'ping'] as const)
  for (let unread = -3; unread <= 50; unread++) {
    const a = adminAlert(type, unread)
    const s = JSON.stringify(a)
    for (const w of leaks) assert.ok(!s.includes(w), `admin ${type} alert leaked "${w}": ${s}`)
    assert.ok(ADMIN_TITLES.includes(a.title), `unexpected admin title ${a.title}`)
    checked++
  }
// Anything that isn't a fixed admin alert is replaced, whatever the server or a bug sends.
for (const bad of [{ title: '🔔 Manu', body: 'Manu needs you now!' }, { title: 'Adi', body: 'hey are you free' }, { title: '📞 Vasu is calling', body: '' }, null, undefined, {}]) {
  const out = safeAdminAlert(bad as never)
  assert.ok(ADMIN_TITLES.includes(out.title))
  for (const w of leaks) assert.ok(!JSON.stringify(out).includes(w), `safeAdminAlert let "${w}" through`)
  checked++
}
// A real admin alert with a tampered body gets its fixed body back.
assert.equal(safeAdminAlert({ title: 'CRITICAL · Data integrity alert', body: 'Manu needs you now!' }).body.includes('Manu'), false)
console.log(`admin alerts: ${checked + 1} checks passed, no names or message text can reach the admin`)
