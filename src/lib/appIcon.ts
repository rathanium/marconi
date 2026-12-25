import { Capacitor, registerPlugin } from '@capacitor/core'

type AppIconPlugin = { setCalculator(o: { on: boolean }): Promise<{ calculator: boolean }> }
const AppIcon = registerPlugin<AppIconPlugin>('AppIcon')

/** Android: show the app on the home screen as "Calculator" (or back to its own name and icon). */
export async function setCalculatorIcon(on: boolean) {
  if (!Capacitor.isNativePlatform()) return
  try {
    await AppIcon.setCalculator({ on })
  } catch {
    /* older build without the plugin */
  }
}
