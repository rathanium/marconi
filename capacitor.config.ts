import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.marconi.chat',
  appName: 'Marconi',
  webDir: 'dist',
  plugins: {
    // Full edge-to-edge: the app draws under the status and gesture bars; CSS pads with the inset variables.
    SystemBars: { insetsHandling: 'css', style: 'DARK', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
