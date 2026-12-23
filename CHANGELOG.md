# Changelog

## Identity verification: reviewers are named by somebody else

`errorIDENTITY_REVIEWER_SEPARATE` in 12 locales. The manual (es/en) says so, and no longer says that a copied picture is of no use when the head turn is asked for: it is harder to use.

## Identity verification

`/stir/identity` (consent, camera or file, result, erasure) and `/stir/identity/manage` (reviews, settings, security, roster, requirements), a "Verified identity" badge on profiles and nothing more, a new manual chapter (es/en), 12 locales. Pictures are redrawn in the browser before they are sent, so their metadata stays on the device. `tests/identity.test.mjs`.

## The platform administrator is told they cannot act inside STIR

A notice under the STIR tabs, shown only to a platform superuser, says they can look and manage people and roles but not take part, and to sign in with a member account. A refused write reads as `errorPLATFORM_ADMIN_NOT_PARTICIPANT` instead of "service unavailable". 12 locales; manual troubleshooting row (es/en); `tests/platform-admin.test.mjs`.

## Ordinary governance: the electorate comes first

The server enables ordinary governance only once its electorate holds a member, but the panel showed the electorate only after governance was on: no community could turn it on from the browser, and the attempt answered a generic "Revisa los valores del formulario". The electorate is now built while governance is still off, and the switch stays disabled - with the reason (`govEnableNeedsElectorate`, 12 locales) - until someone is on it. The manual's governance chapter says so (es/en). `tests/ordinary-governance-ui.test.mjs` keeps the order.

## Manual: STIR's roles come from module templates

The administration chapter (es/en) now explains that every workspace has STIR's roles already (Participante STIR, Revisor de casos, Moderación, Publicación de referencias, Electorado), that new people join as participants, how to give the role to people who were already there, and that a disabled template role is given to nobody.

## Shell styles no longer leak into STIR

The Shell styles every `.workspace nav` as its vertical sidebar and every `.surface header` as its white top bar. Both leaked into STIR: the tab bar stacked as full-width buttons, the heading and each offer header turned into white bars, and the tagline shrank to 10px. `style.css` now scopes STIR's own tab bar and headers back.

## User manual

A user manual for non-technical participants, served next to the extension at `/extensions/stir/manual/` and opened from a "Manual de usuario" link at the end of the STIR tabs (12 locales; Iberian languages open the Spanish copy, the rest the English one). In Spanish (`src/manual/es/`) and English (`src/manual/en/`), with real screenshots of the UI in each language under `src/manual/img/<language>/`, produced by `stir-main/scripts/manual_screenshots.py`. Self-contained HTML with its own CSS and JS (no inline code), printable to PDF, 21 chapters from first steps to cases and community administration, with a screen index. `tests/manual.test.mjs` keeps it honest: every route is in the screen index and every label it names exists in the UI of its language, every screenshot exists, and both copies have the same chapters. Each increment updates it.

## Agreement cases

Cases on the obligation board ("ask for a review"), a case list and a case page (`/stir/cases`, `/stir/cases/:id`), and the public reviewer roster (`/stir/case-review`). The case page shows the timeline each person may see, evidence with reviewers-only visibility, the finding, attribution and sanction as separate decisions with accept/appeal, reviewer tools (take, containment, decisions, appeal decision, confirmation) and the adjudicated reversal, which a reviewer reviews in full and signs with the device key - only ever under the `OSTRIS:TX:GOVAUTH:V1` domain. 12 locales; no FreeFolk-specific unit names.

## Usability fixes from the first real E2E review of stir.es

Real end-to-end browser testing against the production stir.es instance found the module's text
nearly unreadable and several first-time-publisher flow gaps. Fixed:

- **Contrast**: `.stir` (the module's own root container) never set a background, so its
  `color:#e9f1ee` (near-white) text sat directly on IDAX Shell's light page background
  (`:root{background:#eef3f4}`) everywhere outside the individual dark-styled cards/panels -
  headings, intro text, empty states. Gave `.stir` its own dark background/border/padding
  matching the rest of its existing card palette, restoring the contrast the color choices
  already assumed.
- **Empty states**: Marketplace and My negotiations showed the exact same "nothing matches"
  message whether nothing existed yet or a filter combination matched nothing, with no way to
  reset filters short of manually clearing every control. Now distinguishes "no listings/
  negotiations yet" from "no match for these filters", the latter with a "Clear filters" action;
  Marketplace's true-empty "Mine" state also offers a direct "Create your first listing" action.
- **First publication → photos**: creating a listing used to bounce straight to "Mine" and force
  hunting down "Edit" again just to unlock the photo uploader (which needs a real listing id a
  brand-new draft doesn't have). A successful create now switches the same open form into edit
  mode in place instead of closing it - photos unlock immediately, with a confirmation message.
  Title/description are now marked required with example placeholders and a required-fields hint
  before submitting, not only via the browser's native validation popup after the fact.
- **Own listing detail had no Edit/Close**: only reachable from "Mine", forcing a detour back to
  the marketplace list to act on a listing already being viewed. Added Edit/Close directly to the
  own-listing detail view (`/stir/mine?edit=<id>` hands off to the existing Mine-tab editor rather
  than duplicating the form).
- **Profile completeness**: an incomplete profile silently shows as "Participante" to everyone
  once you publish or negotiate, with no prompt to fix it. Home now shows a completion prompt
  when the display name is missing, alongside the existing economic-activation prompt; the
  profile form itself now explains the display name is public and independent from the login
  email.

13 new i18n keys across all 12 locales (197 total, `npm run i18n:validate` passing).

## 0.3.0-SNAPSHOT

Economic exchange screens: "Activación económica" (`/stir/economic`, `economic.jsx`) bootstraps the marketplace's community/unit and activates a participant, generating and storing an Ed25519 keypair client-side (`src/signer.js`, WebCrypto, non-extractable, persisted per-tenant-per-user in IndexedDB - never sent to any server). `TradeStatus` (`trade.jsx`) renders on the Agreement page: start exchange, sign (relaying only a client-produced signature), wait for the counterparty, commit, and a COMMITTED receipt (community sequence, protocol digest, timestamp) or a REJECTED notice. RFC 8785 JCS canonicalization (`canonicalize` package) replaces STIR's own hand-rolled canonicalizer, cross-verified against the Java side with a shared test vector. 35 new i18n keys across all 12 locales (132 total). Fixed: the generic API request helper now parses a 200-with-empty-body response as `null` rather than `{}`, and the marketplace-not-yet-bound check now matches the backend's actual 409 status rather than 404.

## 0.2.0-SNAPSHOT

New marketplace screens on top of the existing Listing grid/editor: My profile / public participant profile, Listing detail with a "make an offer" form, My negotiations (thread view with counter/accept/decline), My agreements (with the contractual snapshot digest). Client-side routes are absolute (`/stir/listing/:id`, `/stir/negotiations`, `/stir/negotiations/:id`, `/stir/agreements`, `/stir/agreements/:id`, `/stir/profile`, `/stir/participants/:userId`) via the Shell SDK's `react-router-dom` instance; the existing Marketplace/Mine/create/edit flow is unchanged. 46 new i18n keys across all 12 locales (97 total).

## 0.1.0-SNAPSHOT

Initial public marketplace foundation; development preview.
