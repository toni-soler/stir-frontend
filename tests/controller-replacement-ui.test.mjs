// Replacing a departed seat holder (REPLACE_CONTROLLER, CREDENTIAL_RECOVERY.md): the screen must build
// the exact payload the server accepts, show the public notice and its countdown, let the replaced
// holder object with the old key in its own signing domain, and only offer activation once the notice
// is over. The server enforces all of it again; the screen must not offer what it will refuse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const governance = read('../src/governance.jsx');
const api = read('../src/api.js');
const locales = JSON.parse(read('../src/locales.json'));

test('the proposal names the old and new holder, evidence and the 7-day notice, never a client-claimed final resolution', () => {
  assert.match(governance, /const REPLACEMENT_NOTICE_DAYS=7;/);
  assert.match(governance, /after=\{affectedSeat:Number\(seatOrdinal\),oldControllerId:seat\.controller_id,oldCredentialId:seat\.credential_id,\s*controllerId:newControllerId\.trim\(\),newCredentialId,newPublicKey:newCredential\?\.publicKey,replacementEvidenceRefs:refs,reason,\s*noticePeriodDays:REPLACEMENT_NOTICE_DAYS,/);
  assert.doesNotMatch(governance, /finalResolution/);
  assert.match(governance, /action==='REPLACE_CONTROLLER'&&\(!newControllerValid\|\|!evidenceRefs\.trim\(\)\)/, 'no submit without a valid new holder and evidence');
  assert.match(governance, /setNewControllerId\(uuid\(\)\);setReason\(''\);setEvidenceRefs\(''\);setOpen\(false\);\s*onCreated\(created\);/, 'a sent proposal closes and clears the form');
  assert.match(governance, /useState\(uuid\(\)\);\n  const newControllerValid=UUID_PATTERN\.test\(newControllerId\.trim\(\)\);/, 'the new holder identifier is generated, never invented by a person');
  for (const bundle of Object.values(locales)) assert.equal(bundle.govFinalResolutionId, undefined);
});

test('the Guardian and new-key signatures start the notice; they do not activate the replacement', () => {
  assert.match(api, /startReplacementNotice:\(id,r\)=>request\('\/proposals\/'\+encodeURIComponent\(id\)\+'\/replacement-notice',body\('POST',r\)\)/);
  assert.match(governance, /const startNotice=\(\)=>run\(async\(\)=>api\.startReplacementNotice\(proposal\.id,executionSignatures\(\)\)\);/);
  assert.match(governance, /\{!isReplacement&&proposal\.state!=='ACTIVATED'&&proposal\.signatureCount>=proposal\.required&&canActivate&&<details>/);
  assert.match(governance, /isReplacement&&\['PROPOSED','PARTIALLY_SIGNED'\]\.includes\(proposal\.state\)&&proposal\.signatureCount>=proposal\.required&&canActivate&&<details data-testid="replacement-start-notice">/);
});

test('the notice is public with a countdown, and activation is offered only once it is over, with no new signature', () => {
  assert.match(governance, /data-testid="replacement-countdown"/);
  assert.match(governance, /const noticeOver=proposal\.state==='NOTICE_PERIOD'&&\(replacement\.noticeElapsed\|\|remaining<=0\);/);
  assert.match(governance, /<button disabled=\{busy\|\|!noticeOver\} onClick=\{activateReplacement\}>/);
  assert.match(governance, /const activateReplacement=\(\)=>run\(async\(\)=>api\.activate\(proposal\.id,undefined\),\{heavy:true\}\);/);
});

test('the replaced holder objects with the OLD seat key, in the objection domain, while the notice is open', () => {
  assert.match(governance, /OBJECTION_DOMAIN/);
  assert.match(governance, /const oldRole='seat-'\+replacement\.affectedSeat;/);
  assert.match(governance, /signer\.sign\(messageForStoredPayload\(OBJECTION_DOMAIN,r\.payloadJson\)\)/);
  assert.match(governance, /challengeFor\(messageForStoredPayload\(OBJECTION_DOMAIN,r\.payloadJson\)\)/);
  assert.match(governance, /if\(!await hasGovernanceKey\(authorityId,oldRole\)\) throw new Error/, 'never creates a fresh key to object with');
  assert.match(governance, /const objectionOpen=isReplacement&&\['PROPOSED','PARTIALLY_SIGNED','NOTICE_PERIOD'\]\.includes\(proposal\.state\)&&!noticeOver&&oldSeat\?\.status==='EMERGENCY_SUSPENDED';/);
  assert.match(api, /object:\(id,r\)=>request\('\/proposals\/'\+encodeURIComponent\(id\)\+'\/objection',body\('POST',r\)\)/);
  assert.match(api, /objectionPayload:id=>request\('\/proposals\/'\+encodeURIComponent\(id\)\+'\/objection-payload'\)/);
});

test('every new label is translated in all twelve languages', () => {
  for (const key of ['govNewControllerId', 'govNewControllerIdHint', 'govNewControllerIdInvalid', 'govCredentialHistoryHint', 'errorCREDENTIAL_ALREADY_PROPOSED', 'govOldController', 'govNewController', 'govStartNotice', 'govNoticeEndsAt',
    'govNoticeRemaining', 'govNoticeElapsed', 'govObjectWithOldKey', 'govObjectHint', 'govObjectionSubmit',
    'govReplacementObjected', 'govStateNOTICE_PERIOD', 'govStateOBJECTED']) {
    for (const [locale, bundle] of Object.entries(locales)) assert.ok(bundle[key]?.trim(), `${locale}: ${key}`);
  }
  assert.equal(Object.keys(locales).length, 12);
});
