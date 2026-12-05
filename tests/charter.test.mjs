// R14/R15: who decides what is a page every participant can read, reachable from every STIR screen; the
// statement form is offered only on the path the backend allows.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/charter.jsx');

test('the charter is a route reachable from every STIR screen', () => {
  const extension = read('../src/extension.jsx');
  assert.match(extension, /<Route path="\/stir\/charter" element=\{<CharterRoute\/>\}\/>/);
  assert.match(extension, /navigate\('\/stir\/charter'\)\} data-testid="nav-charter"/);
});

test('direct statement only while ordinary governance is off; a proposal once it is on', () => {
  assert.match(page, /\{!og\.enabled && can\('stir\.governance\.manage'\) && <details data-testid="charter-direct">/);
  assert.match(page, /\{og\.enabled && can\('stir\.governance\.vote'\) && <details data-testid="charter-propose">/);
});

test('a technical role is never presented as a vote, in every language', () => {
  assert.match(page, /t\('charterRoleIsNotVote'\)/);
  for (const [language, bundle] of Object.entries(JSON.parse(read('../src/locales.json')))) {
    for (const c of ['FIAT_ORIENTATION', 'TIME', 'BASKET', 'NO_NUMBER']) assert.ok(bundle['charterConvention' + c], `${language}: ${c}`);
    assert.ok(bundle.charterRoleIsNotVote && bundle.govTypeCOMMUNITY_CHARTER_CHANGE, language);
  }
});
