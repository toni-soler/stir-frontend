// Identity verification: what must never reach this screen, what every locale must be able to say, and the pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COUNTRIES, countryName, fit, isWorking } from '../src/identity-pictures.js';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const page = read('../src/identity.jsx'), manage = read('../src/identity-manage.jsx'), api = read('../src/api.js'), pictures = read('../src/identity-pictures.js');
const bundles = JSON.parse(read('../src/locales.json'));

test('every text these screens can ask for exists', () => {
  const keys = new Set([...(page + manage).matchAll(/'(id[A-Z][A-Za-z0-9]*)'(?! \+)/g)].map(m => m[1]));
  const families = {
    idLevel: ['IA0', 'IA2', 'IA3', 'IA4'], idStatus: ['COLLECTING', 'SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'FAILED', 'CANCELLED', 'EXPIRED'],
    idOutcome: ['DOCUMENT_EXPIRED', 'DOCUMENT_UNREADABLE', 'FACE_NOT_VISIBLE', 'NOT_CONFIRMED', 'TRY_AGAIN', 'SESSION_EXPIRED', 'REVIEW_EXPIRED', 'CANCELLED_BY_PERSON', 'RESTARTED'],
    idPicture: ['DOCUMENT_FRONT', 'DOCUMENT_BACK', 'SELFIE', 'SELFIE_CHALLENGE'], idPictureHint: ['DOCUMENT_FRONT', 'DOCUMENT_BACK', 'SELFIE', 'TURN_LEFT', 'TURN_RIGHT'],
    idDocument: ['ID_CARD', 'PASSPORT', 'RESIDENCE_PERMIT'], idConsent: ['1', '2', '3', '4'], idState: ['ENABLED', 'DISABLED', 'COMPROMISED'], idCredential: ['REVOKED', 'SUPERSEDED', 'EXPIRED'], idHow: ['IA2', 'IA3', 'IA4'], idMark: ['ENABLED', 'DISABLED', 'COMPROMISED'],
    idRoleHint: ['KYC_REVIEWER', 'KYC_ADMIN', 'SECURITY_ADMIN'],
    idSignal: ['DOCUMENT_REUSED', 'DOCUMENT_EXPIRED', 'DOCUMENT_UNREADABLE', 'OCR_MISMATCH', 'COUNTRY_MISMATCH', 'TYPE_MISMATCH', 'FACE_MISMATCH', 'FACE_UNCERTAIN', 'FACE_NOT_FOUND', 'LIVENESS_FAILED', 'HIGH_VELOCITY',
      'REPLAY_SUSPECTED', 'PROVIDER_REJECTED'],
  };
  for (const [prefix, codes] of Object.entries(families)) codes.forEach(code => keys.add(prefix + code));
  const enums = [['ROLES', 'idRole'], ['OPERATIONS', 'idOperation'], ['APPROVE', 'idReason'], ['REJECT', 'idReason'], ['FIGURES', 'idFigure']];
  for (const [name, prefix] of enums) for (const [, code] of manage.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`))[1].matchAll(/'([^']+)'/g)) keys.add(prefix + code);
  assert.ok(keys.size > 120);
  for (const [locale, bundle] of Object.entries(bundles)) assert.deepEqual([...keys].filter(k => !bundle[k]), [], locale);
});

test('the person sees no score, signal or reviewer reason', () => {
  assert.doesNotMatch(page, /faceScore|signals|idSignal|idReason|threshold/);
});

test('tokens travel in headers and pictures are never kept in the browser', () => {
  assert.match(api, /'X-Identity-Session':session/); assert.match(api, /'X-Identity-Upload':slot\.uploadToken/);
  assert.doesNotMatch(page + manage + pictures, /localStorage|sessionStorage|indexedDB|console\./);
  assert.match(manage, /URL\.revokeObjectURL\(current\)/);
  assert.match(page, /getTracks\(\)\.forEach\(track => track\.stop\(\)\)/, 'the camera is released');
});

test('a chosen file is redrawn before it is sent, so its metadata stays on the device', () => {
  assert.match(page, /onPicture\(await pictureBlob\(file\)\)/); assert.match(pictures, /toBlob\(.*'image\/jpeg'/);
  assert.deepEqual(fit(4000, 3000), [2000, 1500]); assert.deepEqual(fit(800, 600), [800, 600]);
});

test('consent is asked every time and starts unticked', () => {
  assert.match(page, /consent: false/); assert.match(page, /disabled=\{busy \|\| !form\.consent\}/);
});

test('countries are real and named in the reader\'s language', () => {
  assert.ok(COUNTRIES.length > 180); assert.equal(new Set(COUNTRIES).size, COUNTRIES.length);
  assert.equal(countryName('ES', 'es'), 'España'); assert.equal(countryName('ES', bundles.jp.languageCode), 'スペイン');
  for (const [locale, bundle] of Object.entries(bundles)) assert.equal(Intl.DisplayNames.supportedLocalesOf([bundle.languageCode]).length, 1, locale);
  assert.ok(isWorking('SUBMITTED')); assert.ok(!isWorking('PENDING_REVIEW'));
});

test('others learn only that an identity is verified', () => {
  const badge = page.slice(page.indexOf('export function VerifiedBadge'), page.indexOf('/** One picture'));
  assert.doesNotMatch(badge, /assurance|country|expires|IA\d/i);
});
