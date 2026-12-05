// The governed credit floor screen (CREDIT_FLOOR_POLICY.md): amounts typed as a depth below zero, and
// the screen only offers the path the backend allows (direct while ordinary governance is off, a vote after).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { floorToMinor, depthOf } from '../src/credit-floor-amounts.js';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('a typed depth becomes a non-positive floor in minor units', () => {
  assert.equal(floorToMinor('500', 2), '-50000');
  assert.equal(floorToMinor('250,5', 2), '-25050');
  assert.equal(floorToMinor(' 0 ', 2), '0');
  assert.equal(floorToMinor('0.00', 2), '0');
  assert.equal(floorToMinor('007', 0), '-7');
  for (const bad of ['', '-5', '1.234', 'abc', '1e3', '5.5.5']) assert.equal(floorToMinor(bad, 2), null, bad);
});

test('a floor reads back as the depth it allows', () => {
  assert.equal(depthOf('-50000', 2), '500.00');
  assert.equal(depthOf('-5', 2), '0.05');
  assert.equal(depthOf('0', 2), '0.00');
  assert.equal(depthOf('-7', 0), '7');
  assert.equal(floorToMinor(depthOf('-123456', 2), 2), '-123456');
});

test('the screen offers the direct path only while ordinary governance is off, and a proposal only after', () => {
  const source = read('../src/credit-floor.jsx');
  assert.match(source, /\{!view\.ordinaryGovernanceEnabled && can\('stir\.governance\.manage'\) && <details data-testid="credit-floor-direct">/);
  assert.match(source, /\{view\.ordinaryGovernanceEnabled && can\('stir\.governance\.vote'\) && <details data-testid="credit-floor-propose">/);
  assert.match(source, /proposeCreditFloorChange\(view\.communityId, r\)/);
  assert.match(source, /data-testid="credit-floor-provenance"/);
});

test('the economic profile shows where the floor comes from and links to who decides it', () => {
  const source = read('../src/economic.jsx');
  assert.match(source, /<CreditFloorProvenance /);
  assert.match(source, /navigate\('\/stir\/credit-floor'\)/);
});
