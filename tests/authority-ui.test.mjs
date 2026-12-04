// Members only see the community-authority actions they may take. The backend refuses them anyway (stir.references.publish
// for POST /bootstrap, community authority for case review); the screens must not offer what will be refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const governance = read('../src/governance.jsx');
const cases = read('../src/cases.jsx');
const locales = JSON.parse(read('../src/locales.json'));

test('only a delegated publisher is offered the seven-keys ceremony; others see a read-only notice', () => {
  assert.match(governance, /useEffect\(\(\)=>\{refApi\.canPublish\(\)\.then\(setCanPublish\);\},\[refApi\]\);/);
  assert.match(governance, /if\(phase==='noAuthority'\)return canPublish\n\s+\?<BootstrapWizard/);
  assert.match(governance, /data-testid="gov-no-authority-readonly"/);
  for (const [language, texts] of Object.entries(locales)) assert.ok(texts.govNoAuthorityReadOnly, language);
});

test('activation and the guardian panel are for publishers or whoever holds the guardian key on this device', () => {
  assert.match(governance, /hasGovernanceKey\(data\.authorityId,'guardian'\),recalledCredential\(data\.authorityId,'guardian'\)/);
  assert.match(governance, /const canActAsGuardian=canPublish\|\|guardianKeyHere;/);
  assert.match(governance, /\{canActAsGuardian&&<GuardianPanel /);
  assert.match(governance, /proposal\.signatureCount>=proposal\.required&&canActivate&&<details>/);
});

test('changing who reviews cases is offered only to the community authority', () => {
  assert.match(cases, /\{view\.youMayConfigure && <details data-testid="case-review-change">/);
});
