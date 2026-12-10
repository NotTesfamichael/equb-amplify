// The provably fair draw. Used by the browser (demo mode, "check it yourself")
// and by the equb-actions Lambda, so both compute the winner the same way.
//
// 1. When a round opens, the server picks a secret seed and publishes only
//    its fingerprint: sha256(seed).
// 2. At draw time it reveals the seed. Anyone can check the fingerprint and
//    recompute the winner from the seed and the published list of eligible
//    members, so nobody (organizer included) can pick the winner.

const enc = new TextEncoder();

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomSeed(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface DrawInput {
  seed: string;
  equbId: string;
  roundNumber: number;
  /** Member ids still eligible (have not won yet). Order doesn't matter: they are sorted. */
  eligibleIds: string[];
}

export interface DrawResult {
  winnerId: string;
  index: number;
  /** The exact text that was hashed, so people can repeat it. */
  message: string;
  digest: string;
  /** First 16 hex characters of the digest, as a decimal string. */
  number: string;
  sortedIds: string[];
}

export function drawMessage(input: DrawInput): { message: string; sortedIds: string[] } {
  const sortedIds = [...input.eligibleIds].sort();
  const message = `${input.seed}|${input.equbId}|round-${input.roundNumber}|${sortedIds.join(',')}`;
  return { message, sortedIds };
}

export async function pickWinner(input: DrawInput): Promise<DrawResult> {
  if (input.eligibleIds.length === 0) throw new Error('Nobody is left in the draw.');
  const { message, sortedIds } = drawMessage(input);
  const digest = await sha256Hex(message);
  // 64 bits keeps the modulo bias far below anything that matters for groups of people.
  const n = BigInt('0x' + digest.slice(0, 16));
  const index = Number(n % BigInt(sortedIds.length));
  return { winnerId: sortedIds[index], index, message, digest, number: n.toString(), sortedIds };
}

// ---- Hash chain --------------------------------------------------------
// Each round's sealed commitment binds the previous round's chain hash, so the
// whole sequence of rounds is one tamper-evident chain: change any past draw and
// every later commitment stops matching. Rounds made before the chain carry no
// prevHash and keep the original sha256(seed), so old proofs still verify.

/** The chain value an equb's very first round links back to. */
export async function genesisHash(equbId: string): Promise<string> {
  return sha256Hex(`equb-chain-genesis|${equbId}`);
}

/** The text whose SHA-256 is a round's commitment. With a prevHash the seed is
 *  bound to the chain; without one it is the legacy seed-only form. */
export function commitmentInput(seed: string, prevHash?: string | null): string {
  return prevHash ? `${seed}|${prevHash}` : seed;
}

export async function commitmentFor(seed: string, prevHash?: string | null): Promise<string> {
  return sha256Hex(commitmentInput(seed, prevHash));
}

/** The chain hash a drawn round passes on as the next round's prevHash. */
export async function chainHashFor(r: {
  prevHash?: string | null;
  commitment: string;
  seed: string;
  winnerId: string;
  roundNumber: number;
}): Promise<string> {
  return sha256Hex(`${r.prevHash ?? ''}|${r.commitment}|${r.seed}|${r.winnerId}|round-${r.roundNumber}`);
}

export async function verifyDraw(
  input: DrawInput & { commitment: string; claimedWinnerId: string; prevHash?: string | null },
): Promise<{ commitmentOk: boolean; winnerOk: boolean; result: DrawResult }> {
  const commitmentOk = (await commitmentFor(input.seed, input.prevHash)) === input.commitment;
  const result = await pickWinner(input);
  return { commitmentOk, winnerOk: result.winnerId === input.claimedWinnerId, result };
}
