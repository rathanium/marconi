// The admin (Rathan) only ever gets COHA Workflow cryptic alerts. Everything here is fixed text:
// no sender name, message text or group name can ever be placed into an admin alert.

export type AlertType = 'message' | 'call' | 'ping'
export type Alert = { title: string; body: string }

export const INCIDENT: readonly Alert[] = [
  { title: 'P3 · Latency elevated on prod-db-01', body: 'Query latency has exceeded 800 ms for the past 5 minutes. We are monitoring for customer impact.' },
  { title: 'P2 · prod-db-01 degraded', body: 'Latency continues to rise and the error rate is now 4%. Two downstream services are affected. Please review.' },
  { title: 'P1 · Partial outage on prod-db-01', body: 'Replication has stalled and API errors are at 18%. Branch uploads are failing. Your attention is required.' },
  { title: 'SEV-1 · Major incident declared', body: 'The prod-db-01 cluster is unresponsive and failover has not completed. Data sync is paused across all branches. Join the incident bridge now.' },
]
export const MEETING: Alert = { title: 'Meeting invite · Data review', body: 'Data presentation on ingestion volumes and quality trends is starting now on the ops bridge.' }
export const CRITICAL: Alert = { title: 'CRITICAL · Data integrity alert', body: 'Checksum mismatch detected in patient_records, batch 2412-B. Ingestion has been halted. Immediate attention required. Please acknowledge.' }

/** Every title an admin alert may carry. Anything else is replaced before it is shown. */
export const ADMIN_TITLES: readonly string[] = [...INCIDENT.map((a) => a.title), MEETING.title, CRITICAL.title]

/** Server incident wording for messages; the level grows while messages stay unread (1 = P3 … 4 = SEV-1). */
export function incidentText(level: number): Alert {
  const i = Math.max(1, Math.min(Math.floor(level) || 1, INCIDENT.length)) - 1
  return INCIDENT[i]
}

/** The only alert an admin can receive. Takes no name or text on purpose. */
export function adminAlert(type: AlertType, unread = 1): Alert {
  return type === 'call' ? MEETING : type === 'ping' ? CRITICAL : incidentText(unread)
}

/** Last check before showing: if a title isn't one of the fixed admin titles, show the plain incident alert instead. */
export function safeAdminAlert(a: Partial<Alert> | null | undefined, type: AlertType = 'message'): Alert {
  if (a?.title && ADMIN_TITLES.includes(a.title)) {
    const fixed = [...INCIDENT, MEETING, CRITICAL].find((x) => x.title === a.title)!
    return fixed
  }
  return adminAlert(type)
}
