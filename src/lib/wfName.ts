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

/** The office shown on "At the office now" and in office alerts. Set in Office Point; kept on this device. */
export const WF_PLACE_KEY = 'marconi.wfPlace'
export const WF_PLACE_DEFAULT = 'BM Floor 2'

export function getWfPlace(): string {
  try {
    return localStorage.getItem(WF_PLACE_KEY) ?? WF_PLACE_DEFAULT
  } catch {
    return WF_PLACE_DEFAULT
  }
}

export function setWfPlace(place: string) {
  const v = place.replace(/\s+/g, ' ').trim().slice(0, 30)
  if (v) localStorage.setItem(WF_PLACE_KEY, v)
  else localStorage.removeItem(WF_PLACE_KEY)
  window.dispatchEvent(new Event('wf-name'))
}

/** Swap the default office name in a text for the one set in Office Point. */
export const withPlace = (t: string) => t.split(WF_PLACE_DEFAULT).join(getWfPlace())
