import type { CapacitorConfig } from '@capacitor/cli';
import { writeFileSync } from 'node:fs';

// The apps are a thin shell around the live site: one codebase, and a web release reaches the
// phones without a store update. PETXPORT_APP_URL points the shell at another server for testing.
const url = process.env.PETXPORT_APP_URL ?? 'https://petxport.org';

// The offline page's "Try again" must go to the same server, or the phone opens it in its browser instead.
writeFileSync(new URL('./www/server.js', import.meta.url), `window.PETXPORT_URL = ${JSON.stringify(`${url}/app`)};\n`);

const config: CapacitorConfig = {
  appId: 'org.petxport.app',
  appName: 'PetXport',
  // Holds only the page shown when the site cannot be reached.
  webDir: 'www',
  // Lets the site tell it is running inside the app.
  appendUserAgent: 'PetXportApp',
  server: {
    url,
    errorPath: 'offline.html',
    cleartext: url.startsWith('http://'),
  },
  // The scheme is the Xcode target's name, which `cap run ios` needs to be told.
  ios: { contentInset: 'never', scheme: 'PetXport' },
  // Behind the clock on Android phones whose browser engine cannot draw under it: the header's green.
  android: { backgroundColor: '#115e59' },
  plugins: {
    // Light clock and icons, to sit on the green band at the top of every page.
    SystemBars: { style: 'DARK', initialViewportFitValueHint: 'cover' },
    // Show a notification even while the app is open.
    PushNotifications: { presentationOptions: ['badge', 'sound', 'banner', 'list'] },
  },
};

export default config;
