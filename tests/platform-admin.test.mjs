// A platform administrator can look at STIR but never act inside it (V17). The UI says so before they try, and a
// refused write arrives as a translated reason (PLATFORM_ADMIN_NOT_PARTICIPANT), never as "service unavailable".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const extension = read('../src/extension.jsx');
const api = read('../src/api.js');
const bundles = JSON.parse(read('../src/locales.json'));

test('both tab bars are followed by the platform administrator notice, shown only to a superuser', () => {
  assert.equal((extension.match(/<\/nav>\r?\n\s*<PlatformAdminNotice t=\{t\}\/>/g) || []).length, 2);
  assert.match(extension, /useAuth\?\.\(\);if\(!auth\?\.isSuperuser\)return null;/);
});

test('the refusal code becomes a translated message in every locale', () => {
  assert.match(api, /\/\^\(\[A-Z_\]\+\): \//, 'CODE: detail messages map to stir.errorCODE');
  for (const [locale, bundle] of Object.entries(bundles)) {
    assert.ok(bundle.platformAdminNotice, locale);
    assert.ok(bundle.errorPLATFORM_ADMIN_NOT_PARTICIPANT, locale);
  }
});
