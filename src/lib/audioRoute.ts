/**
 * Loudspeaker control.
 *
 * A web app (PWA) cannot choose between earpiece and loudspeaker on Android: Chrome decides.
 * The Android app wrapper (Capacitor) exposes a tiny native plugin, "AudioRoute", that can.
 * When it's present we use it; in a plain browser these calls do nothing and the
 * Speaker button is hidden.
 */
type AudioRoutePlugin = { setSpeakerphone(opts: { on: boolean }): Promise<void> }

function plugin(): AudioRoutePlugin | null {
  const cap = (window as unknown as { Capacitor?: { Plugins?: { AudioRoute?: AudioRoutePlugin } } }).Capacitor
  return cap?.Plugins?.AudioRoute ?? null
}

export const canSwitchSpeaker = () => !!plugin()

export async function setSpeaker(on: boolean) {
  try {
    await plugin()?.setSpeakerphone({ on })
  } catch {
    /* not available */
  }
}
