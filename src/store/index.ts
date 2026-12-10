import { Amplify } from 'aws-amplify';
// Completes a Google / hosted-UI sign-in when the browser comes back with ?code=.
// Without this the exchange code only ships in the lazy sign-in chunk (with the
// Authenticator), which App doesn't render during the redirect, so the code was
// never exchanged and the visitor bounced back to the landing page.
import 'aws-amplify/auth/enable-oauth-listener';
import { CloudStore, warmSession } from './cloud';
import { DemoStore } from './demo';
import type { Store } from './types';

// amplify_outputs.json is written by `npx ampx sandbox` or an Amplify Hosting
// build. Without it (or with ?demo in the URL) the app runs in demo mode.
const outputs = import.meta.glob('../../amplify_outputs.json', { eager: true, import: 'default' });
const config = Object.values(outputs)[0] as Record<string, unknown> | undefined;
const forceDemo = new URLSearchParams(location.search).has('demo');

// A failed deploy leaves a stub file with only a version; treat that as not configured.
export const cloudConfigured = !!config?.auth && !forceDemo;
if (cloudConfigured) Amplify.configure(config!);

export const store: Store = cloudConfigured ? new CloudStore() : new DemoStore();

// A returning signed-in visitor: start the one session fetch now, while the app renders.
if (cloudConfigured && store.cachedMe?.() && !new URLSearchParams(location.search).has('code')) void warmSession();
