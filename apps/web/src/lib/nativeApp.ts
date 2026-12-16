import { api } from './api';
import { inApp } from './native';

/**
 * What only the iPhone and Android apps can do: their own notifications, and links that open the
 * app. The plugins are loaded on demand, so a browser never downloads them.
 */

const TOKEN_KEY = 'petxport.deviceToken';
const OFF_KEY = 'petxport.appNotificationsOff';

export const appPlatform: 'ios' | 'android' = /android/i.test(navigator.userAgent) ? 'android' : 'ios';
export const deviceToken = () => (inApp ? localStorage.getItem(TOKEN_KEY) : null);

// A plugin must never be the value an async function returns: awaiting one asks the phone for a
// method called "then" and waits for ever. So they are handed over inside an object.
const pushPlugin = async () => ({ push: (await import('@capacitor/push-notifications')).PushNotifications });
const appPlugin = async () => ({ app: (await import('@capacitor/app')).App });
type Push = Awaited<ReturnType<typeof pushPlugin>>['push'];

/** Only ever a page of this site, whatever a notification or link says. */
function ownPath(url: unknown): string | null {
  if (typeof url !== 'string' || !url) return null;
  try {
    const target = new URL(url, location.origin);
    return target.origin === location.origin ? target.pathname + target.search + target.hash : null;
  } catch {
    return null;
  }
}

let waiting: { resolve: () => void; reject: (err: Error) => void } | null = null;
let started = false;

/** Listens for taps on notifications and for links that open the app. Call once, early. */
export async function startNativeApp(go: (path: string) => void): Promise<void> {
  if (!inApp || started) return;
  started = true;
  const [{ push }, { app }] = await Promise.all([pushPlugin(), appPlugin()]);
  await push.addListener('registration', ({ value }) => {
    localStorage.setItem(TOKEN_KEY, value);
    api('/devices', { body: { platform: appPlatform, token: value } }).then(
      () => waiting?.resolve(),
      (err: Error) => waiting?.reject(err),
    );
  });
  await push.addListener('registrationError', ({ error }) => waiting?.reject(new Error(error || 'The phone could not register for notifications.')));
  await push.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const path = ownPath((notification.data as { url?: unknown } | undefined)?.url);
    if (path) go(path);
  });
  await app.addListener('appUrlOpen', ({ url }) => {
    const path = ownPath(url);
    if (path) go(path);
  });
  // The link that started the app, if one did.
  const launch = ownPath((await app.getLaunchUrl())?.url);
  if (launch && launch !== location.pathname + location.search + location.hash) go(launch);
}

export type AppPushState = 'on' | 'off' | 'blocked';

export async function appPushState(): Promise<AppPushState> {
  const { push } = await pushPlugin();
  const { receive } = await push.checkPermissions();
  if (receive === 'denied') return 'blocked';
  return receive === 'granted' && localStorage.getItem(TOKEN_KEY) && !localStorage.getItem(OFF_KEY) ? 'on' : 'off';
}

function register(push: Push): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The phone did not answer. Check that it is online and try again.')), 20_000);
    const done = (fn: () => void) => () => {
      clearTimeout(timer);
      waiting = null;
      fn();
    };
    waiting = { resolve: done(resolve), reject: (err) => done(() => reject(err))() };
    push.register().catch((err: Error) => waiting?.reject(err));
  });
}

/** Asks the phone's permission if needed, then registers this phone for the account. */
export async function enableAppPush(): Promise<AppPushState> {
  const { push } = await pushPlugin();
  let { receive } = await push.checkPermissions();
  if (receive !== 'granted') ({ receive } = await push.requestPermissions());
  if (receive !== 'granted') return receive === 'denied' ? 'blocked' : 'off';
  localStorage.removeItem(OFF_KEY);
  await register(push);
  return 'on';
}

export async function disableAppPush(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  localStorage.setItem(OFF_KEY, '1');
  if (token) await api('/devices', { method: 'DELETE', body: { token } });
}

/**
 * After logging in on a phone that already allows notifications, registers it for this account
 * without asking again. Tokens change now and then, so this also runs each time the app starts.
 */
export async function refreshAppPush(): Promise<void> {
  // Only on a phone that has had notifications turned on before: a first registration is always
  // somebody pressing the button, which is shown only when the server can send to this kind of phone.
  if (!inApp || localStorage.getItem(OFF_KEY) || !localStorage.getItem(TOKEN_KEY)) return;
  const { push } = await pushPlugin();
  if ((await push.checkPermissions()).receive !== 'granted') return;
  await register(push).catch(() => undefined);
}
