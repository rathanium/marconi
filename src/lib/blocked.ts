import { supabase } from './supabase'

/**
 * Blocked words: friends' apps only receive salted hashes of the words, so they can
 * strip them while typing without ever seeing the list. The database enforces it too.
 */
let hashes = new Set<string>()
let admin = false

export async function loadBlocked() {
  const [{ data: h }, { data: a }] = await Promise.all([
    supabase.rpc('blocked_word_hashes'),
    supabase.rpc('is_admin'),
  ])
  hashes = new Set((h ?? []) as string[])
  admin = !!a
  return admin
}

export const isAdmin = () => admin

async function hash(word: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('marconi:' + word))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

const LOOKALIKE: Record<string, string> = { '4': 'a', '@': 'a', '0': 'o', '1': 'i', '3': 'e', '5': 's', $: 's' }
const norm = (c: string) => LOOKALIKE[c] ?? c.toLowerCase()

/**
 * Returns the text with blocked words removed (same rules as the database:
 * look-alike characters, and spaced-out letters like "r a t h a n").
 */
export async function stripBlocked(text: string, whileTyping = false): Promise<{ text: string; removed: boolean }> {
  if (admin || !hashes.size || !text) return { text, removed: false }
  // Find words as [start, end) ranges over the original text.
  const words: [number, number, string][] = []
  let i = 0
  while (i < text.length) {
    if (!/[a-z]/.test(norm(text[i]))) {
      i++
      continue
    }
    let j = i
    let w = ''
    while (j < text.length && /[a-z]/.test(norm(text[j]))) w += norm(text[j++])
    words.push([i, j, w])
    i = j
  }
  // Candidates: each word, plus runs of single letters joined together.
  const cands: [number, number, string][] = [...words]
  for (let a = 0; a < words.length; a++) {
    if (words[a][2].length !== 1) continue
    let b = a
    let w = ''
    while (b < words.length && words[b][2].length === 1) w += words[b++][2]
    if (w.length > 1) cands.push([words[a][0], words[b - 1][1], w])
    a = b - 1
  }
  const hits: [number, number][] = []
  for (const [s, e, w] of cands) {
    // While typing, wait until the word is finished so "Anna" doesn't eat the start of "Annabel".
    if (whileTyping && e === text.length) continue
    if (hashes.has(await hash(w))) hits.push([s, e])
  }
  if (!hits.length) return { text, removed: false }
  hits.sort((x, y) => y[0] - x[0])
  let out = text
  for (const [s, e] of hits) out = out.slice(0, s) + out.slice(e)
  return { text: out.replace(/ {2,}/g, ' '), removed: true }
}

export async function getBlockedList(): Promise<string[]> {
  const { data } = await supabase.from('blocked_words').select('word').order('word')
  return (data ?? []).map((r: { word: string }) => r.word)
}

export async function saveBlockedList(words: string[]) {
  const clean = [...new Set(words.map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{2,40}$/.test(w)))]
  const current = await getBlockedList()
  const toDelete = current.filter((w) => !clean.includes(w))
  if (toDelete.length) await supabase.from('blocked_words').delete().in('word', toDelete)
  const toAdd = clean.filter((w) => !current.includes(w)).map((word) => ({ word }))
  if (toAdd.length) {
    const { error } = await supabase.from('blocked_words').insert(toAdd)
    if (error) return error.message
  }
  await loadBlocked()
  return null
}
