/**
 * Believable, self-consistent numbers for the Workflow Analysis disguise.
 * Everything is generated on the device from the current India time (IST) and a
 * per-day seed, so numbers grow through the working day and stay stable on refresh.
 */

export function istNow(d = new Date()) {
  const t = new Date(d.getTime() + 5.5 * 3600e3)
  return {
    h: t.getUTCHours() + t.getUTCMinutes() / 60,
    day: t.getUTCDay(), // 0 Sun … 6 Sat
    key: `${t.getUTCFullYear()}-${t.getUTCMonth() + 1}-${t.getUTCDate()}`,
    hm: (h: number) => {
      const hh = Math.floor(h)
      const mm = Math.floor((h - hh) * 60)
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    },
  }
}

function rand(seed: string) {
  let s = 0
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

/** People in the office right now: 20 at night, up to 120 in core IST hours. */
export function workforce(d = new Date()) {
  const { h, day } = istNow(d)
  let base: number
  if (h < 7) base = 22
  else if (h < 10) base = lerp(24, 108, (h - 7) / 3)
  else if (h < 13) base = 112
  else if (h < 14) base = 96 // lunch
  else if (h < 18) base = 110
  else if (h < 21) base = lerp(104, 30, (h - 18) / 3)
  else base = 24
  if (day === 0 || day === 6) base = Math.min(base, 20 + (base - 20) * 0.15)
  // Small jitter that changes once a minute.
  const r = rand(`${istNow(d).key}-${Math.floor(d.getTime() / 60000)}`)
  return Math.round(Math.min(120, Math.max(20, base + (r() - 0.5) * 8)))
}

export type Stats = ReturnType<typeof dayStats>

export function dayStats(d = new Date()) {
  const ist = istNow(d)
  const r = rand(ist.key)
  const loginH = 9 + r() * 0.6 // 09:00–09:36
  const logoutH = 18.4 + r() * 0.8
  const weekend = ist.day === 0 || ist.day === 6
  // How far through my working day we are (0–1).
  const p = weekend ? 0 : Math.min(1, Math.max(0, (ist.h - loginH) / (logoutH - loginH)))
  const total = { curated: 150 + Math.floor(r() * 90), activities: 6 + Math.floor(r() * 5), discussions: 3 + Math.floor(r() * 3), presentations: Math.floor(r() * 2.2), breaks: 3 + Math.floor(r() * 2) }
  const growth = Array.from({ length: 7 }, (_, i) => 55 + Math.round(r() * 35) + i * 2)
  const yesterday = 140 + Math.floor(r() * 90)
  const curated = Math.round(total.curated * p)
  return {
    weekend,
    loggedIn: weekend || ist.h < loginH ? '—' : ist.hm(loginH),
    loggedOut: !weekend && ist.h >= logoutH ? ist.hm(logoutH) : '—',
    onShift: !weekend && ist.h >= loginH && ist.h < logoutH,
    breaks: Math.round(total.breaks * p),
    breakMins: Math.round(total.breaks * p * 14),
    curated,
    curatedDelta: yesterday ? Math.round(((total.curated - yesterday) / yesterday) * 1000) / 10 : 0,
    accuracy: Math.round((97.2 + r() * 2.4) * 10) / 10,
    activities: Math.round(total.activities * p),
    discussions: Math.round(total.discussions * p),
    presentations: Math.round(total.presentations * Math.min(1, p * 1.4)),
    focusHours: Math.round(p * 6.4 * 10) / 10,
    growth,
    growthPct: Math.round(((growth[6] - growth[0]) / growth[0]) * 1000) / 10,
    timeline: buildTimeline(ist, loginH, logoutH, r),
  }
}

function buildTimeline(ist: ReturnType<typeof istNow>, loginH: number, logoutH: number, r: () => number) {
  const events: [number, string, string][] = [
    [loginH, 'Logged in', 'Badge scan · Floor 3'],
    [loginH + 0.4, 'Stand-up', 'Curation squad · 15 min'],
    [loginH + 0.9, 'Workflow activity', `Batch #${4800 + Math.floor(r() * 90)} annotation review`],
    [loginH + 1.8, 'Break', '12 min'],
    [loginH + 2.3, 'Discussion', 'Schema mapping for lab reports'],
    [loginH + 3.4, 'Records curated', `${30 + Math.floor(r() * 20)} records · QA passed`],
    [13.1, 'Lunch break', '35 min'],
    [14.3, 'Presentation', 'Weekly data-quality review'],
    [15.2, 'Workflow activity', 'Pipeline test run · 128 passed'],
    [16.0, 'Break', '10 min'],
    [16.6, 'Discussion', 'Edge cases: discharge summaries'],
    [17.5, 'Records curated', `${25 + Math.floor(r() * 20)} records · QA passed`],
    [logoutH, 'Logged out', 'Badge scan'],
  ]
  return events.filter(([h]) => h <= ist.h).map(([h, t, s]) => ({ time: ist.hm(h), title: t, sub: s })).reverse()
}

const NAMES = ['Aarav M.', 'Sneha R.', 'Vikram P.', 'Meera K.', 'Rohit S.', 'Divya N.', 'Karthik V.', 'Ananya G.', 'Farhan A.', 'Lakshmi T.']
const PINGS: ((n: string) => [string, string])[] = [
  (n) => [n, `pushed update to curation-pipeline (#${200 + Math.floor(Math.random() * 90)})`],
  () => ['New task assigned', `Review annotations for batch #${4800 + Math.floor(Math.random() * 99)}`],
  (n) => [n, 'requested your review on "ICD-10 mapping fixes"'],
  () => ['Workflow', `${12 + Math.floor(Math.random() * 30)} new records are ready for curation`],
  (n) => [n, 'shared "QA checklist v3" in #data-quality'],
  () => ['Reminder', 'Sync with clinical team at ' + (Math.random() < 0.5 ? '4:30 PM' : '11:00 AM')],
  (n) => [n, `completed ${20 + Math.floor(Math.random() * 40)} records · accuracy 98.${Math.floor(Math.random() * 9)}%`],
  () => ['Build passed', `curation-pipeline · ${100 + Math.floor(Math.random() * 40)} tests passed`],
  (n) => [n, 'mentioned you: "can you check the lab-report parser?"'],
  () => ['New task assigned', 'Validate de-identification on discharge summaries'],
]

export function randomPing(): { title: string; body: string } {
  const n = NAMES[Math.floor(Math.random() * NAMES.length)]
  const [title, body] = PINGS[Math.floor(Math.random() * PINGS.length)](n)
  return { title, body }
}

export const TEAM = NAMES.slice(0, 6)

/** Code shown being "typed" in the Code tab, followed by a test run. */
export const CODE_FILES: { name: string; code: string; tests: string[] }[] = [
  {
    name: 'curate/normalize.py',
    code: `from dataclasses import dataclass
from typing import Iterable

ICD_ALIASES = {"htn": "I10", "t2dm": "E11.9", "ckd3": "N18.30"}


@dataclass
class Record:
    patient_ref: str
    notes: str
    codes: list[str]


def normalize_codes(raw: Iterable[str]) -> list[str]:
    out = []
    for code in raw:
        c = code.strip().lower()
        out.append(ICD_ALIASES.get(c, c.upper()))
    return sorted(set(out))


def curate(records: list[Record]) -> list[Record]:
    curated = []
    for r in records:
        if not r.notes.strip():
            continue  # skip empty notes
        r.codes = normalize_codes(r.codes)
        curated.append(r)
    return curated
`,
    tests: [
      'tests/test_normalize.py::test_aliases_map_to_icd PASSED',
      'tests/test_normalize.py::test_codes_deduplicated PASSED',
      'tests/test_normalize.py::test_unknown_codes_upper PASSED',
      'tests/test_curate.py::test_empty_notes_skipped PASSED',
      'tests/test_curate.py::test_order_preserved PASSED',
      'tests/test_curate.py::test_batch_4821_snapshot PASSED',
    ],
  },
  {
    name: 'pipeline/deidentify.ts',
    code: `const PHONE = /\\b\\d{10}\\b/g
const EMAIL = /[\\w.+-]+@[\\w-]+\\.[\\w.]+/g

export interface Note {
  id: string
  text: string
}

export function deidentify(note: Note): Note {
  const text = note.text
    .replace(PHONE, '[PHONE]')
    .replace(EMAIL, '[EMAIL]')
  return { ...note, text }
}

export function batch(notes: Note[]): Note[] {
  return notes.map(deidentify)
}
`,
    tests: [
      '✓ deidentify › masks phone numbers (3 ms)',
      '✓ deidentify › masks email addresses (1 ms)',
      '✓ deidentify › keeps clinical terms intact (1 ms)',
      '✓ batch › processes 500 notes under 50ms (22 ms)',
    ],
  },
]
