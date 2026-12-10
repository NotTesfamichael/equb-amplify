import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import type { AppSyncIdentityCognito, AppSyncResolverEvent } from 'aws-lambda';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { env } from '$amplify/env/equb-actions';
import type { Schema } from '../../data/resource';
import { chainHashFor, commitmentFor, genesisHash, pickWinner } from '../../../shared/draw';
import {
  addDays,
  drawInstant,
  dueDateFor,
  earlyDrawPending,
  isTrialEmail,
  publicName,
  TRIAL,
  type DrawProof,
  makeInviteCode,
  validateContributionInput,
  validateEqubInput,
  type Equb,
  type Round,
} from '../../../shared/model';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

class UserError extends Error {}

type Args = Record<string, unknown>;

export const handler = async (event: AppSyncResolverEvent<Args>): Promise<string> => {
  // Amplify Gen 2 invokes the function with fieldName at the top level;
  // a direct AppSync Lambda resolver puts it under info.
  const field = (event as unknown as { fieldName?: string }).fieldName ?? event.info?.fieldName;

  // Public operations (guest access through the identity pool).
  if (field === 'drawProof' || field === 'tryDemo') {
    try {
      return json(field === 'drawProof' ? await drawProof(str(event.arguments.roundId)) : await tryDemo());
    } catch (err) {
      if (err instanceof UserError) throw err;
      console.error(field, err);
      throw new Error('Something went wrong on our side. Try again in a minute.');
    }
  }

  const identity = event.identity as AppSyncIdentityCognito | null;
  if (!identity?.sub) throw new UserError('Sign in first.');
  // Same format Amplify uses for owner fields, so `memberIds` grants read access.
  const me = `${identity.sub}::${identity.username}`;
  const a = event.arguments;
  try {
    switch (field) {
      case 'startEqub':
        return json(await createEqub(me, a));
      case 'joinEqub':
        return json(await joinEqub(me, a));
      case 'openRound':
        return json(await openRound(me, str(a.equbId)));
      case 'approveEarlyDraw':
        return json(await approveEarlyDraw(me, str(a.roundId)));
      case 'runDraw':
        return json(await runDraw(me, str(a.roundId)));
      case 'logContribution':
        return json(await logContribution(me, a));
      case 'reviewContribution':
        return json(await reviewContribution(me, a));
      case 'confirmPayout':
        return json(await confirmPayout(me, str(a.roundId), a.receiptKey == null ? undefined : str(a.receiptKey)));
      case 'postNote':
        return json(await postNote(me, str(a.equbId), str(a.text)));
      case 'setPayTo':
        return json(await setPayTo(me, str(a.equbId), str(a.payTo)));
      default:
        throw new UserError(`Unknown operation ${field}.`);
    }
  } catch (err) {
    if (err instanceof UserError) throw err;
    console.error(field, err);
    throw new Error('Something went wrong on our side. Try again in a minute.');
  }
};

// ---------- helpers ----------

// Return the object itself: AppSync serializes AWSJSON results, so a string
// returned here would reach the browser encoded twice. The generated handler
// type says string, hence the cast.
const json = (v: unknown) => v as unknown as string;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const now = () => new Date().toISOString();

function must<T>(res: { data: T | null; errors?: { message: string }[] }, what: string): T {
  if (res.errors?.length || res.data == null) {
    console.error(what, res.errors);
    throw new Error(`${what} failed`);
  }
  return res.data;
}

async function loadEqub(equbId: string) {
  const equb = must(await client.models.Equb.get({ id: equbId }), 'get equb');
  const members = must(await client.models.Member.listMemberByEqubId({ equbId }, { limit: 1000 }), 'list members');
  const rounds = must(await client.models.Round.listRoundByEqubId({ equbId }, { limit: 1000 }), 'list rounds');
  return { equb, members, rounds };
}

function memberFor<T extends { userId: string }>(members: T[], me: string): T | undefined {
  return members.find((m) => m.userId === me);
}

async function requireOrganizer(equbId: string, me: string) {
  const loaded = await loadEqub(equbId).catch(() => null);
  const self = loaded && memberFor(loaded.members, me);
  if (!loaded || !self) throw new UserError('You are not a member of this equb.');
  if (loaded.equb.organizerId !== self.id) throw new UserError('Only the organizer can do this.');
  return loaded;
}

function seedFor(roundId: string): string {
  return createHmac('sha256', env.DRAW_SECRET).update(`equb-draw-seed|${roundId}`).digest('hex');
}

// ---------- operations ----------

async function createEqub(me: string, a: Args) {
  const input = {
    name: str(a.name).trim(),
    amount: Number(a.amount),
    frequency: str(a.frequency),
    startDate: str(a.startDate),
    drawHour: Number(a.drawHour),
    lateFine: a.lateFine == null || a.lateFine === '' ? 0 : Number(a.lateFine),
  };
  const problem = validateEqubInput(input);
  if (problem) throw new UserError(problem);
  const displayName = str(a.displayName).trim().slice(0, 60);
  if (!displayName) throw new UserError('Enter your name as members will see it.');

  let inviteCode = makeInviteCode();
  for (let i = 0; i < 5; i++) {
    const clash = await client.models.Equb.listEqubByInviteCode({ inviteCode });
    if (!clash.data?.length) break;
    inviteCode = makeInviteCode();
  }

  const equbId = randomUUID();
  const memberId = randomUUID();
  const memberIds = [me];
  const equb = must(
    await client.models.Equb.create({
      id: equbId,
      ...input,
      frequency: input.frequency as Equb['frequency'],
      payTo: str(a.payTo).trim().slice(0, 200) || null,
      inviteCode,
      organizerId: memberId,
      status: 'forming',
      memberIds,
    }),
    'create equb',
  );
  must(
    await client.models.Member.create({
      id: memberId,
      equbId,
      userId: me,
      displayName,
      phone: str(a.phone) || null,
      position: 0,
      joinedAt: now(),
      memberIds,
    }),
    'create member',
  );
  return { equbId: equb.id, inviteCode };
}

async function joinEqub(me: string, a: Args) {
  const inviteCode = str(a.inviteCode).trim().toUpperCase();
  const found = must(await client.models.Equb.listEqubByInviteCode({ inviteCode }), 'find equb');
  const equb = found[0];
  if (!equb) throw new UserError('No equb has that invite code. Check it with your organizer.');
  const { members } = await loadEqub(equb.id);
  if (memberFor(members, me)) return { equbId: equb.id, already: true };
  if (equb.status !== 'forming') throw new UserError('This equb has already started, so it is closed to new members.');
  if (members.length >= 100) throw new UserError('This equb is full.');
  const displayName = str(a.displayName).trim().slice(0, 60);
  if (!displayName) throw new UserError('Enter your name as members will see it.');

  const memberIds = [...(equb.memberIds ?? []).filter((x): x is string => !!x), me];
  must(
    await client.models.Member.create({
      equbId: equb.id,
      userId: me,
      displayName,
      phone: str(a.phone) || null,
      position: members.length,
      joinedAt: now(),
      memberIds,
    }),
    'create member',
  );
  // While forming there are no rounds or contributions yet, so the equb and
  // its member rows are everything that needs the new reader.
  must(await client.models.Equb.update({ id: equb.id, memberIds }), 'update equb');
  for (const m of members) must(await client.models.Member.update({ id: m.id, memberIds }), 'update member');
  return { equbId: equb.id, already: false };
}

async function openRound(me: string, equbId: string) {
  const { equb, members, rounds } = await requireOrganizer(equbId, me);
  if (rounds.some((r) => r.status === 'open')) throw new UserError('Finish the current round with its draw before opening the next one.');
  if (equb.status === 'finished' || rounds.length >= members.length) throw new UserError('Every member has received the pot. This equb is finished.');
  if (members.length < 2) throw new UserError('Invite at least one more member before the first round.');

  const winners = new Set(rounds.map((r) => r.winnerMemberId).filter(Boolean));
  const eligibleIds = members.filter((m) => !winners.has(m.id)).map((m) => m.id);
  const number = rounds.length + 1;
  const id = randomUUID();
  // Chain: bind this round's commitment to the previous round's chain hash.
  const prev = rounds
    .filter((r) => r.status === 'drawn' && r.seed && r.winnerMemberId)
    .sort((a, b) => b.number - a.number)[0];
  const prevHash = prev
    ? await chainHashFor({ prevHash: prev.prevHash, commitment: prev.commitment, seed: prev.seed!, winnerId: prev.winnerMemberId!, roundNumber: prev.number })
    : await genesisHash(equbId);
  const commitment = await commitmentFor(seedFor(id), prevHash);
  const round = must(
    await client.models.Round.create({
      id,
      equbId,
      number,
      dueDate: dueDateFor(equb as unknown as Equb, number),
      status: 'open',
      commitment,
      prevHash,
      eligibleIds,
      memberIds: equb.memberIds,
    }),
    'create round',
  );
  if (equb.status === 'forming') must(await client.models.Equb.update({ id: equbId, status: 'running' }), 'start equb');
  // Tell members the draw is open so they can watch it live (best-effort).
  await notifyDrawOpen(equb, members, number).catch((err) => console.error('notifyDrawOpen', err));
  return { roundId: round.id, number, commitment, prevHash };
}

async function approveEarlyDraw(me: string, roundId: string) {
  const round = must(await client.models.Round.get({ id: roundId }), 'get round') as unknown as Round;
  if (!round) throw new UserError('That round does not exist.');
  const { members } = await loadEqub(round.equbId).catch(() => {
    throw new UserError('You are not a member of this equb.');
  });
  const self = memberFor(members, me);
  if (!self) throw new UserError('You are not a member of this equb.');
  if (round.status !== 'open') throw new UserError('This round has already been drawn.');
  const votes = Array.from(new Set([...(round.earlyDrawVotes ?? []).filter((v): v is string => !!v), self.id]));
  must(await client.models.Round.update({ id: roundId, earlyDrawVotes: votes }), 'record early-draw approval');
  return { votes, total: members.length };
}

async function runDraw(me: string, roundId: string) {
  const round = must(await client.models.Round.get({ id: roundId }), 'get round') as unknown as Round & { memberIds: string[] };
  if (!round) throw new UserError('That round does not exist.');
  const { equb, members } = await requireOrganizer(round.equbId, me);
  if (round.status !== 'open') throw new UserError('This round has already been drawn.');

  // Drawing before the scheduled time needs every member to agree first.
  const early = Date.now() < drawInstant(round.dueDate, (equb as unknown as Equb).drawHour);
  if (early) {
    const pending = earlyDrawPending(members, round.earlyDrawVotes);
    // Try-it accounts can draw right away: their other members are sample seats that
    // can't agree, and the point is to see the draw.
    if (pending.length && !isTrialEmail((await emailOf(me)) ?? undefined)) {
      const agreed = members.length - pending.length;
      throw new UserError(`An early draw needs every member to agree first (${agreed} of ${members.length} so far).`);
    }
  }

  const seed = seedFor(round.id);
  if ((await commitmentFor(seed, round.prevHash)) !== round.commitment) throw new Error('commitment mismatch');
  const result = await pickWinner({
    seed,
    equbId: round.equbId,
    roundNumber: round.number,
    eligibleIds: round.eligibleIds.filter(Boolean),
  });
  must(
    await client.models.Round.update({ id: round.id, status: 'drawn', seed, winnerMemberId: result.winnerId, drawnAt: now() }),
    'save draw',
  );
  if (round.number >= members.length) must(await client.models.Equb.update({ id: equb.id, status: 'finished' }), 'finish equb');
  return { winnerMemberId: result.winnerId, seed, index: result.index };
}

async function logContribution(me: string, a: Args) {
  const equbId = str(a.equbId);
  const { equb, members, rounds } = await loadEqub(equbId).catch(() => {
    throw new UserError('You are not a member of this equb.');
  });
  const self = memberFor(members, me);
  if (!self) throw new UserError('You are not a member of this equb.');
  const round = rounds.find((r) => r.id === str(a.roundId));
  if (!round) throw new UserError('That round is not part of this equb.');

  const input = {
    amount: Number(a.amount),
    method: str(a.method),
    paidOn: str(a.paidOn),
    reference: str(a.reference).trim() || null,
  };
  const problem = validateContributionInput(input);
  if (problem) throw new UserError(problem);
  const receiptKey = str(a.receiptKey) || null;
  if (receiptKey && (!receiptKey.startsWith('receipts/') || receiptKey.includes('..'))) throw new UserError('That receipt upload is not valid.');

  const isOrganizer = equb.organizerId === self.id;
  const aiRead = typeof a.aiRead === 'string' ? a.aiRead : a.aiRead ? JSON.stringify(a.aiRead) : null;
  const created = must(
    await client.models.Contribution.create({
      equbId,
      roundId: round.id,
      memberId: self.id,
      amount: input.amount,
      method: input.method as 'telebirr',
      reference: input.reference,
      paidOn: input.paidOn,
      receiptKey,
      aiRead,
      // The organizer's own payment needs nobody else's check.
      status: isOrganizer ? 'confirmed' : 'pending',
      reviewedAt: isOrganizer ? now() : null,
      memberIds: equb.memberIds,
    }),
    'create contribution',
  );
  return { contributionId: created.id, status: created.status };
}

async function reviewContribution(me: string, a: Args) {
  const decision = str(a.decision);
  if (decision !== 'confirmed' && decision !== 'rejected') throw new UserError('Choose confirm or reject.');
  const c = must(await client.models.Contribution.get({ id: str(a.contributionId) }), 'get contribution');
  if (!c) throw new UserError('That payment does not exist.');
  await requireOrganizer(c.equbId, me);
  if (c.status !== 'pending') throw new UserError('This payment has already been checked.');
  must(
    await client.models.Contribution.update({ id: c.id, status: decision, reviewedAt: now(), note: str(a.note).slice(0, 200) || null }),
    'review contribution',
  );
  return { contributionId: c.id, status: decision };
}

async function confirmPayout(me: string, roundId: string, receiptKey?: string) {
  const round = must(await client.models.Round.get({ id: roundId }), 'get round');
  if (!round) throw new UserError('That round does not exist.');
  const { equb, members } = await loadEqub(round.equbId).catch(() => {
    throw new UserError('You are not a member of this equb.');
  });
  const self = memberFor(members, me);
  if (!self) throw new UserError('You are not a member of this equb.');
  if (round.status !== 'drawn' || !round.winnerMemberId) throw new UserError('This round has not been drawn yet.');
  if (self.id !== round.winnerMemberId && self.id !== equb.organizerId) throw new UserError('Only the winner or the organizer can confirm the payout.');
  if (round.payoutConfirmedAt) return { roundId, already: true };
  must(
    await client.models.Round.update({ id: roundId, payoutConfirmedAt: now(), payoutConfirmedBy: self.id, payoutReceiptKey: receiptKey?.trim() || null }),
    'confirm payout',
  );
  return { roundId, already: false };
}

async function setPayTo(me: string, equbId: string, payTo: string) {
  await requireOrganizer(equbId, me);
  const value = payTo.trim().slice(0, 200) || null;
  must(await client.models.Equb.update({ id: equbId, payTo: value }), 'set payTo');
  return { equbId, payTo: value };
}

async function postNote(me: string, equbId: string, text: string) {
  const { equb, members } = await loadEqub(equbId).catch(() => {
    throw new UserError('You are not a member of this equb.');
  });
  const self = memberFor(members, me);
  if (!self) throw new UserError('You are not a member of this equb.');
  const body = text.trim().slice(0, 500);
  if (!body) throw new UserError('Write something first.');
  const note = must(
    await client.models.Note.create({ equbId, memberId: self.id, text: body, memberIds: equb.memberIds }),
    'post note',
  );
  return { noteId: note.id };
}

// ---------- public ----------

async function drawProof(roundId: string): Promise<DrawProof> {
  const round = roundId ? (await client.models.Round.get({ id: roundId })).data : null;
  if (!round) throw new UserError('There is no draw at this link.');
  const { equb, members } = await loadEqub(round.equbId);
  const names = new Map(members.map((m) => [m.id, publicName(m.displayName)]));
  const drawn = round.status === 'drawn';
  return {
    equbId: equb.id,
    equbName: equb.name,
    roundNumber: round.number,
    totalRounds: members.length,
    dueDate: round.dueDate,
    pot: equb.amount * members.length,
    status: round.status!,
    commitment: round.commitment,
    prevHash: round.prevHash ?? null,
    // The seed stays secret until the draw: revealing it early would let
    // anyone compute the winner in advance.
    seed: drawn ? (round.seed ?? null) : null,
    eligible: round.eligibleIds.filter((x): x is string => !!x).map((id) => ({ id, name: names.get(id) ?? 'Member' })),
    winnerId: drawn ? (round.winnerMemberId ?? null) : null,
    drawnAt: round.drawnAt ?? null,
    payoutConfirmedAt: round.payoutConfirmedAt ?? null,
  };
}

const cognito = new CognitoIdentityProviderClient({});
const ses = new SESv2Client({});

// Look up a member's email from Cognito (members store only their sub/username).
async function emailOf(userId: string): Promise<string | null> {
  if (userId.startsWith('demo-seat:')) return null;
  const username = userId.split('::')[1];
  if (!username) return null;
  try {
    const u = await cognito.send(new AdminGetUserCommand({ UserPoolId: process.env.USER_POOL_ID, Username: username }));
    return u.UserAttributes?.find((a) => a.Name === 'email')?.Value ?? null;
  } catch {
    return null;
  }
}

// Best-effort: email members a link to watch when a round's draw opens. Never
// throws (a failed send must not stop a round from opening).
async function notifyDrawOpen(equb: { id: string; name: string }, members: { userId: string; displayName: string }[], roundNumber: number) {
  const from = process.env.REMINDER_FROM;
  if (!from) return;
  const link = `${process.env.APP_URL ?? 'https://equb.kiyadur.com'}/#/e/${equb.id}/draw`;
  await Promise.allSettled(
    members.map(async (m) => {
      const email = await emailOf(m.userId);
      if (!email || isTrialEmail(email)) return;
      const subject = `${equb.name}: the round ${roundNumber} draw is live`;
      const text = [
        `Selam ${m.displayName.split(/\s+/)[0]},`,
        '',
        `The draw for ${equb.name}, round ${roundNumber}, is open. The winner is picked live from a sealed seed, so anyone can check it.`,
        '',
        `Open the app to watch it: ${link}`,
        '',
        `የ${equb.name} የ${roundNumber}ኛ ዙር ዕጣ ተከፍቷል። በቀጥታ ይከታተሉ።`,
      ].join('\n');
      await ses.send(
        new SendEmailCommand({
          FromEmailAddress: from,
          Destination: { ToAddresses: [email] },
          Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text } } } },
        }),
      );
    }),
  );
}

const SAMPLE_PEOPLE = ['Dawit Bekele', 'Hiwot Girma', 'Yonas Alemu', 'Meseret Haile', 'Biniam Tadesse', 'Selam Worku', 'Rahel Desta'];

/**
 * A throwaway sign-in that organizes its own sample equb: 8 members, rounds 1
 * and 2 drawn (with real sealed seeds), round 3 open and due in two days, one
 * payment waiting for a check and two members still to pay.
 */
/** How many try-it accounts exist now, counting up to the limit. */
async function trialCount() {
  let count = 0;
  let token: string | undefined;
  do {
    const page = await cognito.send(
      new ListUsersCommand({ UserPoolId: process.env.USER_POOL_ID, Filter: 'email ^= "try-"', AttributesToGet: ['email'], PaginationToken: token }),
    );
    count += page.Users?.length ?? 0;
    token = page.PaginationToken;
  } while (token && count < TRIAL.limit);
  return count;
}

async function tryDemo() {
  const email = `try-${randomUUID().slice(0, 12)}@${TRIAL.domain}`;
  const password = `Eq-${randomBytes(12).toString('base64url')}9a`;
  // Counting try-it accounts pages through the user pool one page at a time, so
  // run it alongside creating this account instead of before it, and undo the
  // account if the cap turns out to be reached.
  const counting = trialCount();
  const creating = cognito.send(
    new AdminCreateUserCommand({
      UserPoolId: process.env.USER_POOL_ID,
      Username: email,
      MessageAction: 'SUPPRESS',
      UserAttributes: [
        { Name: 'email', Value: email },
        { Name: 'email_verified', Value: 'true' },
        { Name: 'preferred_username', Value: 'Almaz Tesfaye' },
      ],
    }),
  );
  const [count, created] = await Promise.all([counting, creating]);
  if (count >= TRIAL.limit) {
    await cognito.send(new AdminDeleteUserCommand({ UserPoolId: process.env.USER_POOL_ID, Username: email })).catch(() => {});
    throw new UserError('A lot of people are trying Equb right now. Try again tomorrow, or open the offline demo below.');
  }
  // Setting the password doesn't block writing the sample equb; awaited before returning.
  const settingPassword = cognito.send(
    new AdminSetUserPasswordCommand({ UserPoolId: process.env.USER_POOL_ID, Username: email, Password: password, Permanent: true }),
  );
  const username = created.User!.Username!;
  const sub = created.User!.Attributes?.find((x) => x.Name === 'sub')?.Value ?? username;
  const me = `${sub}::${username}`;
  const memberIds = [me];

  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const equbId = randomUUID();
  const people = [{ name: 'Almaz Tesfaye', userId: me }, ...SAMPLE_PEOPLE.map((name) => ({ name, userId: `demo-seat:${randomUUID()}` }))];
  const members = people.map((p, i) => ({ id: randomUUID(), name: p.name, userId: p.userId, position: i }));
  const equbRow = {
    id: equbId,
    name: 'Merkato Traders Equb',
    amount: 2000,
    frequency: 'weekly' as const,
    startDate: addDays(today, 2 - 14),
    drawHour: 18,
    inviteCode: makeInviteCode(),
    organizerId: members[0].id,
    status: 'running' as const,
    lateFine: 100,
    payTo: 'telebirr 0911 223 344 · sample organizer',
    memberIds,
  };
  // The sample equb is one equb, 10 members, 3 rounds and ~25 contributions.
  // None of those writes depend on each other; only the draw's hash chain is
  // sequential, and that is pure computation. So compute the chain in the loop
  // but collect every write and run them all at once at the end: setting up the
  // demo then costs about one round-trip instead of one per round. AppSync gives
  // a resolver 30 seconds, which is ample for the batch.
  // The equb row goes in the same batch: the other rows only carry its id.
  const writes: Array<() => Promise<unknown>> = [async () => must(await client.models.Equb.create(equbRow), 'create equb')];
  writes.push(...members.map((m) => async () =>
    must(
      await client.models.Member.create({
        id: m.id,
        equbId,
        userId: m.userId,
        displayName: m.name,
        phone: m.position === 0 ? null : `+251 9${String(11000000 + m.position * 734521).slice(0, 8)}`,
        position: m.position,
        joinedAt: addDays(today, -30) + 'T09:00:00.000Z',
        memberIds,
      }),
      'create member',
    ),
  ));

  const winners = new Set<string>();
  let prevHash = await genesisHash(equbId);
  for (let n = 1; n <= 3; n++) {
    const id = randomUUID();
    const seed = seedFor(id);
    const eligibleIds = members.filter((m) => !winners.has(m.id)).map((m) => m.id);
    const dueDate = dueDateFor(equbRow as unknown as Equb, n);
    const roundPrevHash = prevHash;
    const commitment = await commitmentFor(seed, roundPrevHash);
    let drawn: { seed: string; winnerMemberId: string; drawnAt: string; payoutConfirmedAt: string | null; payoutConfirmedBy: string | null } | null = null;
    if (n < 3) {
      const r = await pickWinner({ seed, equbId, roundNumber: n, eligibleIds });
      winners.add(r.winnerId);
      drawn = {
        seed,
        winnerMemberId: r.winnerId,
        drawnAt: `${dueDate}T15:00:00.000Z`,
        payoutConfirmedAt: n === 1 ? `${dueDate}T17:30:00.000Z` : null,
        payoutConfirmedBy: n === 1 ? r.winnerId : null,
      };
    }
    const roundDrawn = drawn;
    writes.push(async () =>
      must(
        await client.models.Round.create({
          id,
          equbId,
          number: n,
          dueDate,
          status: roundDrawn ? 'drawn' : 'open',
          commitment,
          prevHash: roundPrevHash,
          eligibleIds,
          ...(roundDrawn ?? {}),
          memberIds,
        }),
        'create round',
      ),
    );
    if (drawn) prevHash = await chainHashFor({ prevHash: roundPrevHash, commitment, seed, winnerId: drawn.winnerMemberId, roundNumber: n });
    for (const m of members) {
      // Round 3: Yonas and Biniam haven't paid; Rahel's payment waits for a check.
      if (n === 3 && (m.position === 3 || m.position === 5)) continue;
      const pending = n === 3 && m.position === 7;
      const paidOn = addDays(dueDate, -((m.position % 3) + (n === 3 ? 0 : 1)));
      const reference = m.position % 3 === 0 ? `FT${n}${7 + m.position}Q2LX${90 + m.position}` : `CH${n}${7 + m.position}K4ZP${60 + m.position}`;
      writes.push(async () =>
        must(
          await client.models.Contribution.create({
            equbId,
            roundId: id,
            memberId: m.id,
            amount: 2000,
            method: m.position % 3 === 0 ? 'cbe' : 'telebirr',
            reference,
            paidOn,
            status: pending ? 'pending' : 'confirmed',
            reviewedAt: pending ? null : `${paidOn}T12:00:00.000Z`,
            aiRead: pending
              ? JSON.stringify({ amount: 2000, reference, paidOn, payer: m.name, payee: 'Almaz Tesfaye', method: 'telebirr', confidence: 'high', notes: null })
              : null,
            memberIds,
          }),
          'create contribution',
        ),
      );
    }
  }
  await Promise.all([settingPassword, ...writes.map((w) => w())]);
  return { email, password, equbId };
}
