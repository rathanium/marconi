/** The name shown under COHA in the Workflow header. Set by the admin in Settings; kept on this device. */
export const WF_NAME_KEY = 'marconi.wfName'
export const WF_NAME_DEFAULT = 'Rathan Kumar Gowda'

export function getWfName(): string {
  try {
    return localStorage.getItem(WF_NAME_KEY) ?? WF_NAME_DEFAULT
  } catch {
    return WF_NAME_DEFAULT
  }
}

export function setWfName(name: string) {
  const v = name.replace(/\s+/g, ' ').trim().slice(0, 40)
  if (v) localStorage.setItem(WF_NAME_KEY, v)
  else localStorage.removeItem(WF_NAME_KEY)
  window.dispatchEvent(new Event('wf-name'))
}
