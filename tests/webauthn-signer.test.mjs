import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBase64url, challengeFor, isWebAuthnAvailable, registerCredential, signAssertion, CUSTODY_AUTHENTICATOR_SELECTION } from '../src/webauthn-signer.js';
import { readFileSync } from 'node:fs';
import { base64url } from '../src/signer.js';

test('decodeBase64url round-trips through base64url for arbitrary byte lengths', () => {
  for (const length of [0, 1, 2, 3, 4, 16, 31, 32, 33]) {
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) bytes[i] = (i * 37 + 11) % 256;
    const encoded = base64url(bytes);
    assert.deepEqual(Array.from(decodeBase64url(encoded)), Array.from(bytes));
  }
});

test('decodeBase64url handles values requiring every padding remainder', () => {
  // base64url with no '=' padding characters; lengths 1/2/3 mod 4 all occur across these inputs.
  assert.deepEqual(Array.from(decodeBase64url('QQ')), [65]);
  assert.deepEqual(Array.from(decodeBase64url('QUI')), [65, 66]);
  assert.deepEqual(Array.from(decodeBase64url('QUJD')), [65, 66, 67]);
});

test('challengeFor is the base64url SHA-256 digest of the exact message bytes, never the message itself', async () => {
  const message = new TextEncoder().encode('STIR:MARKET:CONSTITUTION:V1\u0000{"a":1}');
  const challenge = await challengeFor(message);
  const expectedDigest = await crypto.subtle.digest('SHA-256', message);
  assert.equal(challenge, base64url(expectedDigest));
  assert.notEqual(challenge, base64url(message));
});

test('challengeFor differs for any difference in the domain-separated message - the whole point of binding the WebAuthn challenge to it', async () => {
  const a = await challengeFor(new TextEncoder().encode('STIR:MARKET:CONSTITUTION:V1\u0000{"a":1}'));
  const b = await challengeFor(new TextEncoder().encode('STIR:MARKET:CONSTITUTION:V1\u0000{"a":2}'));
  const c = await challengeFor(new TextEncoder().encode('STIR:MARKET:GUARDIAN:V1\u0000{"a":1}'));
  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.notEqual(b, c);
});

test('isWebAuthnAvailable reflects whether the browser API surface is present, never throws', () => {
  assert.equal(typeof isWebAuthnAvailable(), 'boolean');
});

// Seven Keys custody policy (WEBAUTHN_HARDWARE_CUSTODY.md): every registration and assertion asks for
// user verification, no discoverable (synced) passkey is requested, and no attachment is forced, so a
// hardware key and a device's own built-in authenticator both stay possible.
function withFakeCredentials(fn) {
  const calls = {};
  const buffer = (n) => new Uint8Array(n).fill(7).buffer;
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { credentials: {
    create: async (options) => { calls.create = options; return { rawId: buffer(16), response: { attestationObject: buffer(8), clientDataJSON: buffer(8) } }; },
    get: async (options) => { calls.get = options; return { response: { signature: buffer(8), clientDataJSON: buffer(8), authenticatorData: buffer(37) } }; },
  } } });
  return fn(calls).finally(() => { if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete globalThis.navigator; });
}

test('registration requires user verification, discourages resident keys and does not force cross-platform', () =>
  withFakeCredentials(async (calls) => {
    const result = await registerCredential({ challenge: 'AAAA', rpId: 'stir.test', rpName: 'STIR', userHandle: 'AAAA', userName: 'seat-1' });
    const selection = calls.create.publicKey.authenticatorSelection;
    assert.deepEqual(selection, { residentKey: 'discouraged', userVerification: 'required' });
    assert.equal(selection.authenticatorAttachment, undefined);
    assert.deepEqual({ ...CUSTODY_AUTHENTICATOR_SELECTION }, selection);
    assert.deepEqual(calls.create.publicKey.hints, ['security-key', 'client-device'], 'a physical key first, then this device; never a synced passkey first');
    assert.equal(result.userVerificationRequired, true);
    assert.equal(registerCredential.length, 1, 'no option to turn user verification off');
  }));

test('every assertion requires user verification', () =>
  withFakeCredentials(async (calls) => {
    await signAssertion({ challenge: 'AAAA', rpId: 'stir.test', webauthnCredentialId: 'AAAA', algorithm: 'ES256' });
    assert.equal(calls.get.publicKey.userVerification, 'required');
  }));

test('custody refusals reach the screen as translated codes, not as a bare HTTP status', () => {
  const api = readFileSync(new URL('../src/api.js', import.meta.url), 'utf8');
  assert.match(api, /USER_\(\?:VERIFICATION\|PRESENCE\)_REQUIRED\|SYNCED_CREDENTIAL_NOT_ALLOWED/);
  const locales = JSON.parse(readFileSync(new URL('../src/locales.json', import.meta.url), 'utf8'));
  for (const [locale, bundle] of Object.entries(locales))
    for (const key of ['errorUSER_VERIFICATION_REQUIRED', 'errorSYNCED_CREDENTIAL_NOT_ALLOWED', 'errorUSER_PRESENCE_REQUIRED',
      'errorNOTICE_PERIOD_NOT_ELAPSED', 'errorCONTROLLER_REPLACEMENT_OBJECTED']) assert.ok(bundle[key]?.trim(), `${locale}: ${key}`);
});
