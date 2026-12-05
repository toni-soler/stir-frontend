// R3 "why this band?" as a route: every reader can object; only the community authority sees the answer
// form; the panel is on every reference; a notification about an answer opens that reference.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const panel = read('../src/reference-objections.jsx');
const bundles = JSON.parse(read('../src/locales.json'));

test('every reader gets the objection form; only the authority answers, never their own', () => {
  assert.match(panel, /data-testid="objection-form"/);
  assert.match(panel, /item\.status === 'OPEN' && canAnswer && !item\.mine && <AnswerForm/);
  assert.match(panel, /item\.status === 'OPEN' && item\.mine && <button/);
  assert.match(read('../src/references.jsx'), /<ObjectionPanel key=\{'objections-'\+selected\} sdk=\{sdk\} t=\{t\} definitionId=\{selected\} canAnswer=\{publisher\}\/>/);
});

test('an answered objection notification opens the reference it is about', () => {
  assert.match(read('../src/notifications.jsx'), /REFERENCE: '\/stir\/references\?definition='/);
  assert.match(read('../src/references.jsx'), /new URLSearchParams\(window\.location\.search\)\.get\('definition'\)/);
});

test('every ground, outcome and follow-up has a label in every language', () => {
  const keys = [...['VALUE', 'BAND', 'CATEGORY', 'ELIGIBILITY', 'OTHER'].map(g => 'objGround' + g),
    ...['UPHELD', 'PARTLY_UPHELD', 'NOT_UPHELD'].map(o => 'objOutcome' + o),
    ...['NONE', 'POLICY_REVIEW', 'REFERENCE_REVIEW', 'CATEGORY_REVIEW'].map(f => 'objFollowUp' + f),
    'notificationTypeOBJECTION_ANSWERED'];
  for (const [language, bundle] of Object.entries(bundles)) for (const key of keys) assert.ok(bundle[key], `${language}: ${key}`);
});
