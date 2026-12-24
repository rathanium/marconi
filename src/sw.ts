/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'
import { safeAdminAlert } from '../supabase/functions/_shared/adminAlerts'

declare const self: ServiceWorkerGlobalScope

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

type PushPayload = { readOnly?: boolean;
  type: 'message' | 'call' | 'ping'
  title: string
  body: string
  from: string
  discreet?: boolean
  icon?: string
}

self.addEventListener('push', (event) => {
  let data: PushPayload = event.data?.json() ?? { type: 'message', title: 'Marconi', body: '', from: '' }
  // Admin app (COHA Workflow): never show anything but the fixed cryptic alerts, even if the server sent a name.
  if (import.meta.env.VITE_EDITION === 'admin') {
    const type = data.type === 'call' || data.type === 'ping' ? data.type : 'message'
    data = { ...safeAdminAlert(data, type), type, from: '', discreet: true, readOnly: true, icon: '/workflow-192.png' }
  }
  const isCall = data.type === 'call'
  const quiet = !!data.discreet
  const options: NotificationOptions & { vibrate?: number[]; requireInteraction?: boolean; renotify?: boolean } = {
    body: data.body,
    icon: quiet ? (data.icon ?? '/calc-192.png') : '/icon-192.png',
    badge: quiet ? (data.icon ?? '/calc-192.png') : '/icon-192.png',
    // In discreet mode every alert shares one generic tag and opens the app without naming anyone.
    tag: quiet ? 'disguise' : isCall ? `call-${data.from}` : `chat-${data.from}`,
    renotify: true,
    requireInteraction: isCall || data.type === 'ping',
    vibrate: quiet ? [60] : isCall ? [400, 200, 400, 200, 400, 200, 400] : [200, 100, 200],
    data: { readOnly: !!data.readOnly, url: quiet ? '/' : `/?chat=${encodeURIComponent(data.from)}${isCall ? '&call=1' : ''}` },
  }
  event.waitUntil(self.registration.showNotification(data.title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // COHA Workflow alerts are read-only: tapping only dismisses them.
  if (event.notification.data?.readOnly) return
  const url: string = event.notification.data?.url ?? '/'
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const c of all) {
        if ('focus' in c) {
          await (c as WindowClient).focus()
          c.postMessage({ type: 'open', url })
          return
        }
      }
      await self.clients.openWindow(url)
    })(),
  )
})
