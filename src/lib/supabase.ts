import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.')
}

// Empty values (no secrets set yet in CI) must not crash the app: the COHA screens work without a server.
export const supabase = createClient(url || 'http://localhost', key || 'missing')

export type Profile = { id: string; username: string; display_name: string | null; approved?: boolean }
export type Message = {
  id: number
  sender_id: string
  recipient_id: string
  body: string
  created_at: string
  read_at: string | null
}

/** Ask the server to push an alert to a friend, or to everyone else in a group. */
export async function notify(to: string | undefined, type: 'message' | 'call' | 'ping', body?: string, group?: string) {
  const { error } = await supabase.functions.invoke('notify', { body: { to, group, type, body } })
  if (error) console.warn('notify failed', error)
}

export type Group = { id: string; name: string; created_by: string }
export type GroupMessage = { id: number; group_id: string; sender_id: string; body: string; created_at: string }
