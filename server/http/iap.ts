/// <reference types="node" />
// Identity-Aware Proxy JWT verification (production identity).
//
// Behind IAP every request carries `x-goog-iap-jwt-assertion`, an ES256 JWT signed by Google.
// The plain `x-goog-authenticated-user-email` header is NOT trusted on its own: anything that can reach
// the service directly (misconfigured ingress, another service in the VPC) could forge it. We verify:
//   signature (ES256, Google's public JWKs), iss = https://cloud.google.com/iap, aud = IAP_AUDIENCE,
//   exp / iat within a small clock skew. The user is the `email` claim of the verified token.
// Docs: https://cloud.google.com/iap/docs/signed-headers-howto
import { createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';

export const IAP_JWK_URL = 'https://www.gstatic.com/iap/verify/public_key-jwk';
const ISSUER = 'https://cloud.google.com/iap';
const SKEW_S = 60;

export type JwkSet = { keys: (JsonWebKey & { kid?: string })[] };
export type KeySource = () => Promise<JwkSet>;

const b64url = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** Fetches Google's IAP keys, cached for an hour (refetched on an unknown kid). */
export function googleKeys(fetchImpl: typeof fetch = fetch): KeySource & { refresh: () => void } {
  let cache: { at: number; set: JwkSet } | undefined;
  const src = async () => {
    if (cache && Date.now() - cache.at < 3_600_000) return cache.set;
    const r = await fetchImpl(IAP_JWK_URL);
    if (!r.ok) throw new Error(`IAP keys: HTTP ${r.status}`);
    cache = { at: Date.now(), set: (await r.json()) as JwkSet };
    return cache.set;
  };
  return Object.assign(src, { refresh: () => { cache = undefined; } });
}

/** Returns the verified e-mail, or null if the token is missing, malformed, forged, expired or for another audience. */
let lastRefresh = 0;

export async function verifyIapJwt(token: string | undefined, audience: string, keys: KeySource, nowS = Math.floor(Date.now() / 1000)): Promise<string | null> {
  if (!token || !audience) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header: { alg?: string; kid?: string }, payload: { iss?: string; aud?: string; exp?: number; iat?: number; email?: string };
  try {
    header = JSON.parse(b64url(parts[0]).toString('utf8'));
    payload = JSON.parse(b64url(parts[1]).toString('utf8'));
  } catch { return null; }
  if (header.alg !== 'ES256' || !header.kid) return null; // no "none", no algorithm confusion
  let jwk = (await keys()).keys.find((k) => k.kid === header.kid);
  // An unknown kid triggers at most one key refetch per minute (no refetch storm from forged tokens).
  if (!jwk && 'refresh' in keys && Date.now() - lastRefresh > 60_000) { lastRefresh = Date.now(); (keys as { refresh: () => void }).refresh(); jwk = (await keys()).keys.find((k) => k.kid === header.kid); }
  if (!jwk) return null;
  let key: KeyObject;
  try { key = createPublicKey({ key: jwk, format: 'jwk' }); } catch { return null; }
  // JWS ES256 signatures are raw r||s (64 bytes): ieee-p1363 encoding.
  const ok = verify('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), { key, dsaEncoding: 'ieee-p1363' }, b64url(parts[2]));
  if (!ok) return null;
  if (payload.iss !== ISSUER || payload.aud !== audience) return null;
  if (typeof payload.exp !== 'number' || payload.exp + SKEW_S < nowS) return null;
  if (typeof payload.iat !== 'number' || payload.iat - SKEW_S > nowS) return null;
  return typeof payload.email === 'string' && payload.email.includes('@') ? payload.email.trim().toLowerCase() : null;
}
