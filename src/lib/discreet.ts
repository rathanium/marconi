import { supabase } from './supabase'

/**
 * Discreet mode: the app looks like a calculator, alerts are disguised,
 * friends get codenames and messages stay blurred until tapped.
 * The flag is mirrored in localStorage so the disguise shows before anything loads.
 */
const KEY = 'marconi.discreet'
const PIN_KEY = 'marconi.pinHash'

export function isDiscreet() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export async function setDiscreet(userId: string, on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* private mode */
  }
  applyDisguise(on)
  await supabase.from('user_settings').upsert({ user_id: userId, discreet: on, updated_at: new Date().toISOString() })
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('marconi:' + text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function hasPin() {
  try {
    return !!localStorage.getItem(PIN_KEY)
  } catch {
    return false
  }
}

export async function setPin(pin: string) {
  localStorage.setItem(PIN_KEY, await sha256(pin))
}

export async function checkPin(pin: string) {
  return (await sha256(pin)) === localStorage.getItem(PIN_KEY)
}

/** Swap tab title, favicon and install manifest so the app passes as a calculator. */
export function applyDisguise(on: boolean) {
  document.title = on ? 'Calculator' : 'Marconi'
  const icon = on ? '/calc-192.png' : '/icon-192.png'
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((l) => (l.href = icon))
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#202124' : '#0f766e')
  const m = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  if (m) {
    if (!m.dataset.orig) m.dataset.orig = m.href
    m.href = on ? '/calc.webmanifest' : m.dataset.orig
  }
}

const CODENAMES = ['Alpha', 'Bravo', 'Delta', 'Echo', 'Kilo', 'Lima', 'Nova', 'Orion', 'Sierra', 'Tango', 'Vega', 'Zulu']

/** Stable codename per friend id, e.g. "Orion 7". */
export function codename(id: string) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return `${CODENAMES[h % CODENAMES.length]} ${(h >> 8) % 10}`
}
