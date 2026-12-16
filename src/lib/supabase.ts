import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.')
}

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing')

export type Profile = { id: string; username: string; display_name: string | null }
export type Message = {
  id: number
  sender_id: string
  recipient_id: string
  body: string
  created_at: string
  read_at: string | null
}

/** Ask the server to push an alert to a friend (message, call or ping). */
export async function notify(to: string, type: 'message' | 'call' | 'ping', body?: string) {
  const { error } = await supabase.functions.invoke('notify', { body: { to, type, body } })
  if (error) console.warn('notify failed', error)
}
