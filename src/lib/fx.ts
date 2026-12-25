/**
 * Currency rates for the calculator's converter.
 * Live rates come from open.er-api.com (free, no key, updated daily), cached on the phone for 12 hours.
 * Without a connection it uses the last cached rates, or the built-in approximate ones below.
 */
export type Rates = { base: 'USD'; rates: Record<string, number>; at: number; offline?: boolean }

// [code, flag, name] — Indian shop/travel favourites first.
export const CURRENCIES: [string, string, string][] = [
  ['INR', '🇮🇳', 'Indian rupee'],
  ['USD', '🇺🇸', 'US dollar'],
  ['EUR', '🇪🇺', 'Euro'],
  ['GBP', '🇬🇧', 'British pound'],
  ['AED', '🇦🇪', 'UAE dirham'],
  ['SAR', '🇸🇦', 'Saudi riyal'],
  ['QAR', '🇶🇦', 'Qatari riyal'],
  ['KWD', '🇰🇼', 'Kuwaiti dinar'],
  ['OMR', '🇴🇲', 'Omani rial'],
  ['SGD', '🇸🇬', 'Singapore dollar'],
  ['MYR', '🇲🇾', 'Malaysian ringgit'],
  ['THB', '🇹🇭', 'Thai baht'],
  ['JPY', '🇯🇵', 'Japanese yen'],
  ['KRW', '🇰🇷', 'South Korean won'],
  ['CNY', '🇨🇳', 'Chinese yuan'],
  ['AUD', '🇦🇺', 'Australian dollar'],
  ['CAD', '🇨🇦', 'Canadian dollar'],
  ['CHF', '🇨🇭', 'Swiss franc'],
  ['LKR', '🇱🇰', 'Sri Lankan rupee'],
  ['NPR', '🇳🇵', 'Nepalese rupee'],
  ['BDT', '🇧🇩', 'Bangladeshi taka'],
]

// Rough rupees per unit, only used before the first successful fetch.
const INR_PER: Record<string, number> = {
  INR: 1, USD: 86, EUR: 94, GBP: 110, AED: 23.4, SAR: 22.9, QAR: 23.6, KWD: 280, OMR: 223, SGD: 64, MYR: 19.5,
  THB: 2.5, JPY: 0.57, KRW: 0.062, CNY: 11.8, AUD: 56, CAD: 61, CHF: 98, LKR: 0.29, NPR: 0.625, BDT: 0.71,
}
const FALLBACK: Rates = {
  base: 'USD',
  rates: Object.fromEntries(Object.entries(INR_PER).map(([c, v]) => [c, INR_PER.USD / v])),
  at: 0,
  offline: true,
}
const KEY = 'marconi.fxRates'
const FRESH = 12 * 3600_000

export async function loadRates(): Promise<Rates> {
  let cached: Rates | null = null
  try {
    cached = JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    cached = null
  }
  if (cached && Date.now() - cached.at < FRESH) return cached
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 6000)
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: ctl.signal })
    clearTimeout(t)
    const j = await r.json()
    if (j?.result !== 'success' || !j.rates?.INR) throw new Error('bad rates')
    const fresh: Rates = { base: 'USD', rates: j.rates, at: Date.now() }
    localStorage.setItem(KEY, JSON.stringify(fresh))
    return fresh
  } catch {
    return cached ? { ...cached, offline: true } : FALLBACK
  }
}

export function convert(amount: number, from: string, to: string, r: Rates): number {
  const a = r.rates[from]
  const b = r.rates[to]
  if (!a || !b) return 0
  return (amount / a) * b
}
