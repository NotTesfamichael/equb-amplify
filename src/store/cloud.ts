// Cloud mode: the deployed Amplify backend (Cognito, AppSync + DynamoDB, S3,
// and the equb-actions / read-receipt functions).

import { fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito';
import { generateClient } from 'aws-amplify/data';
import { getUrl, uploadData } from 'aws-amplify/storage';
import type { Schema } from '../../amplify/data/resource';
import type { Contribution, DrawProof, Equb, EqubBundle, Member, Note, ReceiptRead, Round } from '../../shared/model';
import { UserFacingError, type CreateEqubInput, type LogPaymentInput, type Me, type Store } from './types';

const client = generateClient<Schema>();

// Every request Amplify sends first reads the session, which on a fresh page load
// means fetching AWS credentials from Cognito Identity. Parallel requests each
// fetched their own copy (13+ Cognito calls per page load). Fetch it once and
// have the first burst of requests wait on that one; later reads hit the cache.
let sessionWarm: Promise<unknown> | null = null;
export function warmSession() {
  sessionWarm ??= fetchAuthSession().catch(() => {
    sessionWarm = null;
  });
  return sessionWarm;
}

type Result<T> = { data?: T | null; errors?: readonly { message: string }[] | null };

function unwrap<T>(res: Result<T>): T {
  if (res.errors?.length) throw new UserFacingError(res.errors[0].message);
  if (res.data == null) throw new UserFacingError('Something went wrong. Try again.');
  return res.data;
}

// AWSJSON values arrive as JSON text; older function versions encoded twice.
function parseJson<T>(v: unknown): T {
  let out = v;
  for (let i = 0; i < 2 && typeof out === 'string'; i++) out = JSON.parse(out);
  return out as T;
}

const clean = <T extends object>(rows: (T | null)[]) => rows.filter((r): r is T => r != null);

// Who is signed in, read from the ID token's claims (no network call).
// Cached until sign-out; a null result isn't cached, so signing in is seen.
let meCache: Promise<Me | null> | null = null;
const LIST_KEY = (userId: string) => `equb-list:${userId}`;
const BUNDLE_KEY = (equbId: string) => `equb-bundle:${equbId}`;
const ME_KEY = 'equb-me';

async function readMe(): Promise<Me | null> {
  try {
    // The user-pool tokens only (refreshed if expired). fetchAuthSession() would also
    // fetch guest AWS credentials from Cognito Identity, two round trips a signed-out
    // visitor waited through on a blank page before the landing page could load.
    const claims = (await cognitoUserPoolsTokenProvider.getTokens())?.idToken?.payload;
    if (!claims?.sub) return null;
    const username = String(claims['cognito:username'] ?? claims.sub);
    const email = typeof claims.email === 'string' ? claims.email : undefined;
    const preferred = typeof claims.preferred_username === 'string' ? claims.preferred_username : '';
    return { userId: `${claims.sub}::${username}`, name: preferred || email?.split('@')[0] || username, email };
  } catch {
    return null;
  }
}

export class CloudStore implements Store {
  readonly mode = 'cloud' as const;

  me(): Promise<Me | null> {
    meCache ??= readMe().then((m) => {
      if (!m) meCache = null;
      if (m) localStorage.setItem(ME_KEY, JSON.stringify(m));
      else localStorage.removeItem(ME_KEY);
      return m;
    });
    return meCache;
  }

  /** Who was signed in last time, so the app can open before the session is checked. */
  cachedMe(): Me | null {
    try {
      return JSON.parse(localStorage.getItem(ME_KEY) ?? 'null') as Me | null;
    } catch {
      return null;
    }
  }

  async signOut() {
    meCache = null;
    localStorage.removeItem(ME_KEY);
    for (const k of Object.keys(localStorage)) if (k.startsWith('equb-bundle:') || k.startsWith('equb-list:')) localStorage.removeItem(k);
    sessionWarm = null;
    await signOut();
  }

  /** The list from this person's last visit, shown while the fresh one loads. */
  cachedEqubs(userId: string): Equb[] | null {
    try {
      return JSON.parse(localStorage.getItem(LIST_KEY(userId)) ?? 'null') as Equb[] | null;
    } catch {
      return null;
    }
  }

  async listEqubs(): Promise<Equb[]> {
    const me = await this.me();
    if (!me) return [];
    await warmSession();
    const members = clean(unwrap(await client.models.Member.listMemberByUserId({ userId: me.userId }, { limit: 1000 })));
    const equbs = await Promise.all(members.map((m) => client.models.Equb.get({ id: m.equbId }).then(unwrap)));
    const list = equbs
      .map((e) => this.toEqub(e))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    localStorage.setItem(LIST_KEY(me.userId), JSON.stringify(list));
    // Fetch each equb in the background so opening one shows it at once.
    setTimeout(() => list.slice(0, 6).forEach((e) => void this.load(e.id).catch(() => {})), 300);
    return list;
  }

  private toEqub(e: Schema['Equb']['type']): Equb {
    return { ...e, frequency: e.frequency!, status: e.status! } as unknown as Equb;
  }

  async load(equbId: string): Promise<EqubBundle> {
    await warmSession();
    const [equb, members, rounds, contributions, notes] = await Promise.all([
      client.models.Equb.get({ id: equbId }).then(unwrap),
      client.models.Member.listMemberByEqubId({ equbId }, { limit: 1000 }).then(unwrap),
      client.models.Round.listRoundByEqubId({ equbId }, { limit: 1000 }).then(unwrap),
      client.models.Contribution.listContributionByEqubId({ equbId }, { limit: 5000 }).then(unwrap),
      client.models.Note.listNoteByEqubId({ equbId }, { limit: 1000 }).then(unwrap),
    ]).catch((e) => {
      throw e instanceof UserFacingError ? e : new UserFacingError('You are not a member of this equb.');
    });
    const bundle: EqubBundle = {
      equb: this.toEqub(equb),
      members: clean(members) as unknown as Member[],
      rounds: clean(rounds).map((r) => ({ ...r, eligibleIds: (r.eligibleIds ?? []).filter(Boolean) })) as unknown as Round[],
      contributions: clean(contributions).map((c) => ({ ...c, aiRead: c.aiRead ? parseJson<ReceiptRead>(c.aiRead) : null })) as unknown as Contribution[],
      notes: clean(notes) as unknown as Note[],
    };
    try {
      localStorage.setItem(BUNDLE_KEY(equbId), JSON.stringify(bundle));
    } catch {
      // Storage full or blocked: the cache is only a head start.
    }
    return bundle;
  }

  /** This equb as it was last seen on this device, shown at once while the fresh copy loads. */
  cachedBundle(equbId: string): EqubBundle | null {
    try {
      const b = JSON.parse(localStorage.getItem(BUNDLE_KEY(equbId)) ?? 'null') as EqubBundle | null;
      return b ? { ...b, fromCache: true } : null;
    } catch {
      return null;
    }
  }

  watch(equbId: string, onChange: () => void) {
    const filter = { equbId: { eq: equbId } };
    let subs: { unsubscribe(): void }[] = [];
    let stopped = false;
    // Subscribe once the shared session is ready, so the seven sockets don't each
    // fetch credentials of their own.
    void warmSession().then(() => {
      if (stopped) return;
      subs = [
        client.models.Round.onCreate({ filter }).subscribe({ next: onChange }),
        client.models.Round.onUpdate({ filter }).subscribe({ next: onChange }),
        client.models.Contribution.onCreate({ filter }).subscribe({ next: onChange }),
        client.models.Contribution.onUpdate({ filter }).subscribe({ next: onChange }),
        client.models.Member.onCreate({ filter }).subscribe({ next: onChange }),
        client.models.Note.onCreate({ filter }).subscribe({ next: onChange }),
        client.models.Equb.onUpdate({ filter: { id: { eq: equbId } } }).subscribe({ next: onChange }),
      ];
    });
    return () => {
      stopped = true;
      subs.forEach((s) => s.unsubscribe());
    };
  }

  async createEqub(input: CreateEqubInput) {
    const out = parseJson<{ equbId: string }>(unwrap(await client.mutations.startEqub(input)));
    return out.equbId;
  }

  async joinEqub(inviteCode: string, displayName: string, phone?: string) {
    const out = parseJson<{ equbId: string }>(unwrap(await client.mutations.joinEqub({ inviteCode, displayName, phone })));
    return out.equbId;
  }

  async uploadReceipt(file: File) {
    if (file.size > 5 * 1024 * 1024) throw new UserFacingError('The receipt image is larger than 5 MB.');
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new UserFacingError('Upload the receipt as a JPG, PNG or WebP image.');
    const ext = file.type.split('/')[1].replace('jpeg', 'jpg');
    const result = await uploadData({
      path: ({ identityId }) => `receipts/${identityId}/${crypto.randomUUID()}.${ext}`,
      data: file,
      options: { contentType: file.type },
    }).result;
    return result.path;
  }

  async receiptUrl(key: string) {
    try {
      return (await getUrl({ path: key, options: { expiresIn: 900 } })).url.toString();
    } catch {
      return null;
    }
  }

  async readReceipt(key: string) {
    return parseJson<ReceiptRead>(unwrap(await client.mutations.readReceipt({ receiptKey: key })));
  }

  async logPayment(input: LogPaymentInput) {
    unwrap(
      await client.mutations.logContribution({
        ...input,
        aiRead: input.aiRead ? JSON.stringify(input.aiRead) : null,
      }),
    );
  }

  async reviewPayment(contributionId: string, decision: 'confirmed' | 'rejected', note?: string) {
    unwrap(await client.mutations.reviewContribution({ contributionId, decision, note }));
  }

  async openRound(equbId: string) {
    unwrap(await client.mutations.openRound({ equbId }));
  }

  async approveEarlyDraw(roundId: string) {
    unwrap(await client.mutations.approveEarlyDraw({ roundId }));
  }

  async runDraw(roundId: string) {
    unwrap(await client.mutations.runDraw({ roundId }));
  }

  async confirmPayout(roundId: string, receiptKey?: string) {
    unwrap(await client.mutations.confirmPayout({ roundId, receiptKey }));
  }

  async postNote(equbId: string, text: string) {
    unwrap(await client.mutations.postNote({ equbId, text }));
  }

  async setPayTo(equbId: string, payTo: string) {
    unwrap(await client.mutations.setPayTo({ equbId, payTo }));
  }

  async drawProof(roundId: string) {
    return parseJson<DrawProof>(unwrap(await client.queries.drawProof({ roundId }, { authMode: 'identityPool' })));
  }
}

/** Signs in to a fresh throwaway account that organizes its own sample equb. */
export async function tryCloudDemo(): Promise<string> {
  const out = parseJson<{ email: string; password: string; equbId: string }>(unwrap(await client.mutations.tryDemo({ authMode: 'identityPool' })));
  meCache = null;
  await signOut().catch(() => {});
  const res = await signIn({ username: out.email, password: out.password });
  sessionWarm = null;
  if (!res.isSignedIn) throw new UserFacingError('Could not sign in to the sample account. Try again.');
  return out.equbId;
}
