// R13: proving a need never means exposing it. The statement is typed only in the claimant's own form,
// shown only to the authority; the public badge carries the category and declared access, nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../src/essential-needs.jsx');

test('the public badge shows the category and declared access, never the statement', () => {
  const badge = page.slice(page.indexOf('export function EssentialBadge'), page.indexOf('export function EssentialClaimForm'));
  assert.doesNotMatch(badge, /statement|decisionNote|claimant/i);
  assert.match(badge, /status\.categoryName/);
});

test('only the owner of an open need sees the claim form; anyone sees a verified badge', () => {
  const listing = read('../src/listing.jsx');
  assert.match(listing, /\{own && listing\.direction === 'WANTED' && listing\.status === 'ACTIVE' && <EssentialClaimForm/);
  assert.match(listing, /<EssentialStatus sdk=\{sdk\} t=\{t\} listingId=\{listing\.id\} \/>/);
});

test('the policy form is offered only on the path the backend allows; access is declared, not automated', () => {
  assert.match(page, /view && !view\.ordinaryGovernanceEnabled && can\('stir\.governance\.manage'\) && <details data-testid="essential-direct">/);
  assert.match(page, /view && view\.ordinaryGovernanceEnabled && can\('stir\.governance\.vote'\) && <details data-testid="essential-propose">/);
  assert.match(page, /t\('essDeclaredNotAutomated'\)/);
  assert.match(read('../src/extension.jsx'), /<Route path="\/stir\/essential-needs" element=\{<EssentialNeedsRoute\/>\}\/>/);
});
