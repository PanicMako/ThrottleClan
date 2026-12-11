import type { CapacitorConfig } from '@capacitor/cli';

// iOS + Android apps wrap the same UI as the website (dist/), with native
// background GPS, keep-awake, and the convoy:// link Spotify sign-in returns to.
const config: CapacitorConfig = {
  appId: 'app.throttleclan.mobile',
  appName: 'Convoy',
  webDir: 'dist',
  backgroundColor: '#0b0d10',
  android: {
    // The group ride server is often a self-hosted ws:// box on a LAN or Pi.
    allowMixedContent: true,
  },
  ios: {
    contentInset: 'never',
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
