import { supabase } from './supabase'
import { IS_ADMIN_APP } from './edition'

/**
 * Discreet mode: the app looks like a calculator, alerts are disguised,
 * friends get codenames and messages stay blurred until tapped.
 * The flag is mirrored in localStorage so the disguise shows before anything loads.
 */
const KEY = 'marconi.discreet'
const PIN_KEY = 'marconi.pinHash'
const DISGUISE_KEY = 'marconi.disguise'
const OFFICE_KEY = 'marconi.officeHash'

export type Disguise = 'calculator' | 'assistant' | 'dashboard'

export function getDisguise(): Disguise {
  if (IS_ADMIN_APP) return 'dashboard'
  try {
    const v = localStorage.getItem(DISGUISE_KEY)
    return v === 'assistant' || v === 'dashboard' ? v : 'calculator'
  } catch {
    return 'calculator'
  }
}

export async function setDisguise(userId: string, d: Disguise) {
  try {
    localStorage.setItem(DISGUISE_KEY, d)
  } catch {
    /* private mode */
  }
  applyDisguise(isDiscreet())
  await supabase.from('user_settings').upsert({ user_id: userId, discreet: isDiscreet(), disguise: d, updated_at: new Date().toISOString() })
}

export function isDiscreet() {
  if (IS_ADMIN_APP) return true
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
  await supabase
    .from('user_settings')
    .upsert({ user_id: userId, discreet: on, disguise: getDisguise(), updated_at: new Date().toISOString() })
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('marconi:' + text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Admin app: starting codewords until you set your own in Settings, so COHA can open on first launch
// (chat: "Ninakkan Capsy", Office Point: "gold leaf"). Only their hashes are stored here.
const ADMIN_START_PIN = '600cb88c8237e3ead2c88469e5702ebfbac860309f59a37c946af1f6991c4565'
const ADMIN_START_OFFICE = '61f64db84332f206f40e9074c2451b16942c146f346639eb54841325c053e5c3'
const pinHash = () => localStorage.getItem(PIN_KEY) ?? (IS_ADMIN_APP ? ADMIN_START_PIN : null)
const officeHash = () => localStorage.getItem(OFFICE_KEY) ?? (IS_ADMIN_APP ? ADMIN_START_OFFICE : null)

export function hasPin() {
  try {
    return !!pinHash()
  } catch {
    return false
  }
}

const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ')

/** One secret for both disguises: digits for the calculator, or a phrase typed to the assistant. */
export async function setPin(secret: string) {
  localStorage.setItem(PIN_KEY, await sha256(norm(secret)))
}

export async function checkPin(secret: string) {
  return (await sha256(norm(secret))) === pinHash()
}

/** Second codeword: typed in the Server terminal, it opens Office Point. Must differ from the main one. */
export function hasOfficeWord() {
  try {
    return !!officeHash()
  } catch {
    return false
  }
}
export async function setOfficeWord(secret: string) {
  localStorage.setItem(OFFICE_KEY, await sha256('office:' + norm(secret)))
}
export async function checkOfficeWord(secret: string) {
  const h = officeHash()
  return !!h && (await sha256('office:' + norm(secret))) === h
}

const LOOKS = {
  calculator: { title: 'Calculator', icon: '/calc-192.png', manifest: '/calc.webmanifest', theme: '#202124' },
  assistant: { title: 'Assistant', icon: '/assist-192.png', manifest: '/assist.webmanifest', theme: '#f7f7f8' },
  dashboard: { title: 'COHA Workflow', icon: '/workflow-192.png', manifest: '/workflow.webmanifest', theme: '#1b1b1f' },
}

/** Swap tab title, favicon and install manifest so the app passes as the chosen disguise. */
export function applyDisguise(on: boolean) {
  const look = LOOKS[getDisguise()]
  document.title = on ? look.title : 'Marconi'
  const icon = on ? look.icon : '/icon-192.png'
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((l) => (l.href = icon))
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? look.theme : '#0f766e')
  const m = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  if (m) {
    if (!m.dataset.orig) m.dataset.orig = m.href
    m.href = on ? look.manifest : m.dataset.orig
  }
}

const CODENAMES = ['Alpha', 'Bravo', 'Delta', 'Echo', 'Kilo', 'Lima', 'Nova', 'Orion', 'Sierra', 'Tango', 'Vega', 'Zulu']

/** Stable codename per friend id, e.g. "Orion 7". */
export function codename(id: string) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return `${CODENAMES[h % CODENAMES.length]} ${(h >> 8) % 10}`
}
