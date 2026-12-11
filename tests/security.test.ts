import { describe, expect, it } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyIapJwt, type JwkSet } from '../server/http/iap';
import { isSafeUrl } from '../src/core/validation';
import { buildSeed } from '../src/seed/seed';
import { DEMO_TODAY } from '../src/config/settings';
import { MemoryRepository } from '../src/core/repository';

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const keys = async (): Promise<JwkSet> => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
const AUD = '/projects/1/global/backendServices/2';
const NOW = 1_800_000_000;
const jwt = (payload: object, header: object = { alg: 'ES256', kid: 'k1' }, key = privateKey) => {
  const h = b64u(JSON.stringify(header)), p = b64u(JSON.stringify(payload));
  return `${h}.${p}.${b64u(sign('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }))}`;
};
const good = { iss: 'https://cloud.google.com/iap', aud: AUD, iat: NOW - 10, exp: NOW + 600, email: 'User@Example.test' };

describe('IAP JWT verification', () => {
  it('accepts a valid token and returns the lower-cased e-mail', async () => {
    expect(await verifyIapJwt(jwt(good), AUD, keys, NOW)).toBe('user@example.test');
  });
  it('rejects forged, expired, wrong-audience, wrong-issuer, alg:none and missing tokens', async () => {
    expect(await verifyIapJwt(jwt(good, undefined, other.privateKey), AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt({ ...good, exp: NOW - 120 }), AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt({ ...good, aud: '/projects/9/x' }), AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt({ ...good, iss: 'https://evil.example' }), AUD, keys, NOW)).toBeNull();
    const none = `${b64u(JSON.stringify({ alg: 'none', kid: 'k1' }))}.${b64u(JSON.stringify(good))}.`;
    expect(await verifyIapJwt(none, AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(undefined, AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt(good), '', keys, NOW)).toBeNull();
    const [h, , s] = jwt(good).split('.');
    expect(await verifyIapJwt(`${h}.${b64u(JSON.stringify({ ...good, email: 'admin@example.test' }))}.${s}`, AUD, keys, NOW)).toBeNull();
  });
});

describe('stored links', () => {
  it('only http(s) URLs are accepted', () => {
    expect(isSafeUrl('https://example.org/a')).toBe(true);
    for (const u of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>', 'vbscript:x', '//evil', 'file:///etc/passwd']) expect(isSafeUrl(u)).toBe(false);
  });
  it('the repository refuses a javascript: document link', () => {
    const t = buildSeed();
    const repo = new MemoryRepository(t, { today: DEMO_TODAY, now: () => '2026-12-11T09:00:00.000Z' });
    const lead = t.people.find((p) => p.role === 'arrangements_lead')!;
    expect(() => repo.create('documents', { item_id: 'it01', kind: 'memo', title: 'x', url: 'javascript:alert(document.cookie)' } as never, lead)).toThrow();
  });
});
