// Links people pass around: the public proof of a draw, and Telegram shares.
// `location.search` is kept so demo-mode links (?demo) stay in demo mode.

export function appLink(hashPath: string): string {
  return `${location.origin}${location.pathname}${location.search}#${hashPath}`;
}

export const proofLink = (roundId: string) => appLink(`/proof/${roundId}`);
export const drawLink = (equbId: string) => appLink(`/e/${equbId}/draw`);

/** Everything the standalone verifier needs to recompute a winner on its own. */
export interface VerifyPayload {
  seed: string;
  equbId: string;
  roundNumber: number;
  commitment: string;
  prevHash?: string | null;
  winnerId: string;
  eligible: { id: string; name: string }[];
}

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Link to the dependency-free verifier page (public/verify.html), proof encoded in the hash. */
export function verifyLink(p: VerifyPayload): string {
  return `${location.origin}${location.pathname.replace(/[^/]*$/, '')}verify.html#${b64urlEncode(JSON.stringify(p))}`;
}

export function telegramShare(url: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

/** Telegram share with no link preview: the text is the whole message. */
export function telegramText(text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(text)}`;
}
