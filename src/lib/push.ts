import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { supabase } from './supabase'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

export function pushSupported() {
  if (Capacitor.isNativePlatform()) return true
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

/** Android app: register with Firebase Cloud Messaging and save the device token. */
async function enableNativePush(userId: string): Promise<string> {
  const perm = await PushNotifications.requestPermissions()
  if (perm.receive !== 'granted') return 'Notifications were blocked. Allow them in Android settings.'
  // Separate channels so calls can ring loudly while messages stay gentle.
  await PushNotifications.createChannel({ id: 'calls', name: 'Calls', importance: 5, vibration: true, visibility: 1 })
  await PushNotifications.createChannel({ id: 'messages', name: 'Messages', importance: 4, vibration: true })
  // App open on the COHA Workflow screen: Android doesn't show the system alert, so show it inside the app (read-only).
  PushNotifications.addListener('pushNotificationReceived', (n) => {
    window.dispatchEvent(new CustomEvent('wf-alert', { detail: { title: n.title ?? n.data?.title ?? '', body: n.body ?? n.data?.body ?? '' } }))
  })
  return new Promise((resolve) => {
    PushNotifications.addListener('registration', async ({ value }) => {
      const { error } = await supabase
        .from('push_subscriptions')
        .upsert({ user_id: userId, endpoint: value, kind: 'fcm', user_agent: 'android-app' }, { onConflict: 'endpoint' })
      resolve(error ? `Could not save device: ${error.message}` : 'Alerts are on for this device.')
    })
    PushNotifications.addListener('registrationError', (e) => resolve(`Could not turn on alerts: ${e.error}`))
    PushNotifications.register()
  })
}

/** Ask for notification permission and save this device's push subscription. */
export async function enablePush(userId: string): Promise<string> {
  if (Capacitor.isNativePlatform()) return enableNativePush(userId)
  if (!pushSupported()) return 'This browser does not support push alerts.'
  if (!VAPID) return 'Missing VITE_VAPID_PUBLIC_KEY.'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'Notifications were blocked. Allow them in browser settings.'
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID) }))
  const json = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      user_agent: navigator.userAgent.slice(0, 200),
    },
    { onConflict: 'endpoint' },
  )
  return error ? `Could not save subscription: ${error.message}` : 'Alerts are on for this device.'
}
