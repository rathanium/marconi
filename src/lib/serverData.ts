import { istNow } from './workflowData'

/**
 * Live-looking numbers for the Server tab of COHA Workflow. Everything is generated on the device
 * from IST time with smooth noise, so values drift believably and stay stable between refreshes.
 */

const noise = (seed: number, t: number) => {
  // Sum of slow sines: smooth, never jumpy.
  return (Math.sin(t / 37 + seed) + Math.sin(t / 91 + seed * 2.3) * 0.6 + Math.sin(t / 13 + seed * 0.7) * 0.25) / 1.85
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** Office load through the IST day: 0.2 at night up to 1 in core hours. */
const load = (h: number) => (h < 7 ? 0.25 : h < 10 ? 0.25 + ((h - 7) / 3) * 0.7 : h < 19 ? 0.95 : h < 23 ? 0.95 - ((h - 19) / 4) * 0.65 : 0.3)

export const HOSTS = ['prod-api-01', 'prod-api-02', 'prod-db-01', 'etl-batch-02', 'gpu-node-11', 'curation-worker-07', 'backup-nas-01', 'gw-edge-04']

export function hostStats(now = Date.now()) {
  const t = now / 1000
  const h = istNow(new Date(now)).h
  const l = load(h)
  return HOSTS.map((name, i) => {
    const cpu = clamp(Math.round(18 + l * 55 + noise(i, t) * 18 + (name.startsWith('gpu') ? 20 : 0)), 3, 99)
    const mem = clamp(Math.round(42 + l * 25 + noise(i + 9, t / 3) * 10), 10, 97)
    const disk = clamp(Math.round(48 + i * 5 + noise(i + 3, t / 50) * 4), 20, 96)
    const temp = Math.round(38 + cpu * 0.32 + noise(i + 5, t) * 3)
    return { name, cpu, mem, disk, temp, up: cpu < 98 }
  })
}

/** Data uploaded today in TB: grows through the IST day. */
export function dataUploaded(now = Date.now()) {
  const h = istNow(new Date(now)).h
  let tb = 0
  for (let x = 0; x < h; x += 0.25) tb += load(x) * 0.09
  return Math.round(tb * 100) / 100
}

/** Network throughput in Gbit/s, in and out. */
export function network(now = Date.now()) {
  const t = now / 1000
  const l = load(istNow(new Date(now)).h)
  return { inG: Math.round((1.2 + l * 6.4 + noise(21, t) * 0.8) * 10) / 10, outG: Math.round((0.6 + l * 3.1 + noise(22, t) * 0.5) * 10) / 10 }
}

/** Medicines dispensed today across partner branch pharmacies (units, growing through the IST day). */
export function medicineSales(now = Date.now()) {
  const f = dataUploaded(now) / 1.9 + 0.02
  const meds: [string, string, number, number][] = [
    // name, class, base units (thousands) for a full day, avg price per unit in ₹
    ['Paracetamol 650', 'Analgesic', 41, 2.1],
    ['Metformin 500', 'Antidiabetic', 34, 1.8],
    ['Amlodipine 5', 'Antihypertensive', 27, 2.4],
    ['Pantoprazole 40', 'Antacid', 22, 6.5],
    ['Atorvastatin 10', 'Statin', 18, 7.2],
    ['Telmisartan 40', 'Antihypertensive', 16, 5.9],
    ['Azithromycin 500', 'Antibiotic', 9, 21],
    ['Insulin glargine', 'Antidiabetic', 2.4, 690],
  ]
  const rows = meds.map(([name, cls, base, price], i) => {
    const k = Math.round(base * f * (1 + noise(30 + i, now / 400000) * 0.08) * 10) / 10
    return { name, cls, k, inr: Math.round(k * 1000 * price) }
  })
  const totalInr = rows.reduce((a, r) => a + r.inr, 0)
  return { rows, totalInr, branches: 38 }
}

/** Hourly GPU hours by pipeline for today (stacked bars), 24 values each. */
export function gpuBreakdown(now = Date.now()) {
  // Rolling last 24 hours ending with the current hour, so the chart is always full.
  const series = ['nlp-extract', 'ocr-labs', 'curation-etl', 'api-sentinel']
  const weights = [0.38, 0.27, 0.22, 0.13]
  const hourStart = Math.floor(now / 3600e3) * 3600e3
  const hours = Array.from({ length: 24 }, (_, i) => {
    const t = hourStart - (23 - i) * 3600e3
    let s = Math.floor(t / 3600e3)
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const hr = Math.floor(istNow(new Date(t)).h)
    const part = i === 23 ? Math.max(0.15, (now - hourStart) / 3600e3) : 1
    const total = (6 + load(hr + 0.5) * 18) * (0.85 + r() * 0.3) * part
    return weights.map((w) => Math.round(total * w * (0.8 + r() * 0.4) * 10) / 10)
  })
  const labels = Array.from({ length: 24 }, (_, i) => String(Math.floor(istNow(new Date(hourStart - (23 - i) * 3600e3)).h)).padStart(2, '0'))
  return { series, hours, labels }
}

/** Research and patent feed shown as headlines from the literature watch. */
export const RESEARCH = [
  ['Literature watch', 'New papers indexed on SGLT2 inhibitors and kidney outcomes'],
  ['Trials registry', 'Phase III oncology entries updated this week'],
  ['Patent watch', 'New filings tagged mRNA delivery and lipid nanoparticles'],
  ['Literature watch', 'Dengue vaccine efficacy reviews added to the corpus'],
  ['Patent watch', 'Filings tagged long-acting insulin analogues'],
  ['Trials registry', 'TB treatment-shortening regimens: status changes'],
  ['Literature watch', 'Anaemia screening in pregnancy: new cohort studies'],
  ['Patent watch', 'Diagnostic AI for retinal imaging: new applications'],
]

const START = Date.UTC(2026, 10, 2, 3, 30) // last reboot of the cluster
export function uptime(now = Date.now()) {
  const s = Math.floor((now - START) / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  return { d, h, m, text: `${d} days, ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` }
}
