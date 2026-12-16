/**
 * Loudspeaker control.
 *
 * In the Android app, the native "AudioRoute" plugin decides earpiece vs loudspeaker and can
 * lock a call to the earpiece (used for 1:1 calls with the admin). In a plain browser these
 * calls do nothing and the Speaker button is hidden, because Chrome decides the route there.
 */
type AudioRoutePlugin = {
  setSpeakerphone(opts: { on: boolean }): Promise<void>
  lockEarpiece(opts: { locked: boolean }): Promise<void>
  reset(): Promise<void>
}

function plugin(): AudioRoutePlugin | null {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { AudioRoute?: AudioRoutePlugin } } }).Capacitor
  return cap?.isNativePlatform?.() ? (cap.Plugins?.AudioRoute ?? null) : null
}

export const isNativeApp = () => !!plugin()
export const canSwitchSpeaker = isNativeApp

export async function setSpeaker(on: boolean) {
  try {
    await plugin()?.setSpeakerphone({ on })
  } catch {
    /* refused while locked, or not available */
  }
}

/** Earpiece only, and switch back if anything tries to move audio to a loudspeaker. */
export async function lockEarpiece(locked: boolean) {
  try {
    await plugin()?.lockEarpiece({ locked })
  } catch {
    /* not available */
  }
}

export async function resetAudio() {
  try {
    await plugin()?.reset()
  } catch {
    /* not available */
  }
}
