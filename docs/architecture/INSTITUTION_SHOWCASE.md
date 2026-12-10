# Institution showcase, role spaces and value delivered

Status: implemented and committed on branch `feat/institution-showcase` (backend + ERP frontend),
not pushed or released. Audits: §10; pre-existing defects: §14; status: §15. Approved by the owner on 2026-12-04.
Supersedes [product-home-and-branding.md](features/product-home-and-branding.md)
for the ERP home page; its deployment-brand rules still apply elsewhere.
The **visual presentation** of S1 and of the public sign-in pages (3D hero, motion,
fonts, performance budget) is owned by
[public-entry-redesign.md](features/public-entry-redesign.md) since 2026-12-09; the
modes, sections, figure thresholds, truth and fail-closed rules below are unchanged.

## 1. Problem and scope

The ERP home page (`/`) used to present the Wewigo product to buyers. Each
deployment serves one client establishment (one or several campuses), so the
page now presents **that establishment**. It has three audiences:

| Audience | What it must do for them |
|---|---|
| Families, students, partners already on the platform | Show quickly what their space does, so they like it and talk about it |
| Visitors | Explain the benefits and lead to enrollment (campus portal) |
| Director and campus manager | Remind them, every day and with measured figures, what the platform delivers |

A client holding a perpetual licence may ask for the page to be removed or
changed. The platform operator (ADMIN) applies that request.

Three surfaces, decided by the owner on 2026-12-04:

| Surface | Where | Who |
|---|---|---|
| **S1 — Public showcase** | `/`, configured at `/admin/showcase` | Everyone; ADMIN configures |
| **S2 — "Your space" card** | Top of the 8 role dashboards | Every signed-in role |
| **S3 — Value delivered** | `/campus/:campusId/value`, `/director/value`, dashboard summary card | CAMPUS_MANAGER (own campus), DIRECTOR / ADMIN (any campus) |

**Out of scope**, stated so nobody reads them as delivered:
- translating the dashboards that are still hard-coded in English;
- consulting the showcase's audit history on screen (the shared journal has no reader yet, §7);
- online payment, absence alerts, WhatsApp and hosting claims on the public page —
  none is guaranteed for every deployment, so none is promised;
- licence machinery (phase 4-B): a perpetual-licence client asks, the operator applies;
- portal links that lose `?slug` during the portal's internal navigation (portal brick).

## 2. Bricks touched

| Brick | Change |
|---|---|
| Backend | Showcase model, service, public route, ADMIN routes, preview; value report and one `measureValue()` per source module; lot-0 security fixes (§9) |
| ERP frontend | Showcase sections, admin screen with live preview, "Your space" card, value page and summary card, public sign-in identity, 2 new namespaces × 10 locales |
| Public portal | **None.** The contract `{PORTAL_URL}/{locale}?slug={slug}#inscription` is the existing one |
| AI service | None |

## 3. Contract

### 3.1 Routes

| Route | Access | Notes |
|---|---|---|
| `GET /api/campus/showcase?locale=` | Public | Same answer for every visitor of a locale: no identity read, not even optionally. `Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=600`; `no-store` when degraded (§6). Own limiter (`showcaseLimiter`, 600 / 15 min / IP); exempted from the general `apiLimiter` on the exact path only |
| `GET /api/admin/showcase` | ADMIN | Configuration in force + `revision` |
| `PATCH /api/admin/showcase` | ADMIN | Must quote `revision`; stale → `409 SHOWCASE_REVISION_CONFLICT`; invalid → `400` with `errors[{field, message}]`; audited (§7) |
| `POST /api/admin/showcase/preview?locale=` | ADMIN | Same body as the PATCH; returns the public payload the draft would produce, built by the same `buildPublicShowcase()`. Stores, audits and caches nothing; does not compare the revision |
| `GET /api/campus/:campusId/value?period=30d\|90d\|365d` | ADMIN, DIRECTOR (any campus), CAMPUS_MANAGER (own) | `canAccessCampus()` against the token; another campus → 403; bad id/period → 400 |

### 3.2 Showcase modes and sections (`modules/campus/showcase.constants.js`)

`SHOWCASE_MODE = { FULL, INSTITUTION, LOGIN }`:
- `full`: establishment showcase plus a discreet "Powered by {product}" and, if the deployment configures one, the commercial contact;
- `institution`: the same showcase, with no mention of the product anywhere;
- `login`: sign-in entry only.

Sections (page order): `figures, benefits, roles, campuses, trust, faq, closing`.
Defaults: everything on except `figures` (opt-in).

Establishment texts: `copy.<locale>.<key>` for `heroTitle` (120), `heroBody` (400),
`closingTitle` (120), `closingBody` (300). Resolution is done server-side: requested
locale, then `defaultLocale`. Each text carries the locale it is written in, so the SPA
sets `lang`/`dir` on the text itself.

Figures: `students`, `teachers`, `campuses`. Institution-wide totals only, never
per campus. Students and teachers are counted as `status: 'active'`. Each figure is
floored to two significant digits, so a published figure is never overstated. It is
suppressed below a floor: 50 students, 50 teachers, 2 campuses.

Campuses listed: active, sorted by name, at most 60. Each card offers:
- `enroll` when the campus' public-portal state is `enabled`;
- `visit` when it is `read_only`;
- nothing when it is `hidden`, or when no HTTPS portal origin is configured.

Portal locale mapping: `zh-CN → zh`; `es`, `pt`, `ru`, `ja → en`.

**Personal data:** the payload carries no e-mail, phone or manager name. An
integration test walks every key of the response to prove it.

### 3.3 Value metrics (`shared/constants/value-metrics.constants.js`)

Seventeen keys, each emitted by its owner module's `measureValue({ campusId, windows })`
through its facade. The rolling UTC windows are hourly-aligned and half-open, and
each is compared with the window before it:

| Module | Keys |
|---|---|
| notification | `familyNotifications` |
| finance | `paymentReminders`, `paymentsRecorded` |
| result | `resultsPublished` |
| student / teacher | `studentAttendance`, `teacherAttendance` |
| document | `documentsCreated`, `documentsShared`, `documentsDownloaded` |
| exam | `examsHeld`, `examSubmissions` |
| gaet | `timetablesPublished`, `sessionsScheduled` |
| partner | `applicationsReceived`, `enrollments` |
| announcement | `announcementsPublished`, `announcementReads` (a lower bound, labelled as such) |

How a metric appears depends on its module's offer state:
- `hidden`: the metric is omitted;
- `read_only`: it is kept, because the history is real.

A source that fails marks the report `incomplete` and is not cached, so the next
request retries.

The SPA renders exactly the keys it receives, grouped by `module` in server order.
It holds no metric list of its own.

**Excluded because no honest measure exists:**
- receipts issued (never stored);
- `reminderCount` (no history);
- logins per period;
- WhatsApp;
- auto-graded exams;
- absence alerts (no template exists);
- "hours saved".

## 4. Campus scope

- The `InstitutionShowcase` singleton is **global**: no campus path. This makes
  **seven** global collections (CLAUDE.md §5).
- Public campus data is limited to name, city, country, logo and portal link.
- The value report is scoped by the `:campusId` checked against the token. Every
  `measureValue()` filters on the module's own campus path: `schoolCampus`, or
  `campusId` for `DocumentAudit`. The deletion fragment is appended last, inside
  the repository.
- The public campus list (`GET /api/campus/all`) is hardened, see §9.

## 5. Deletion

- `InstitutionShowcase` has **no deletion marker**. Clearing a text sets it to
  `null`; the page cannot be "deleted", only switched to `login` mode.
- No soft-delete declaration, and no hard-delete registry entry: the model references
  no campus. `updatedBy` refers to `Admin`, which is not a deletable entity.

## 6. Caching and failure behaviour

- **Fail closed.** If the showcase read fails and nothing was loaded before, the SPA
  shows the sign-in-only view. Until the answer arrives, nothing shows the product
  name or mark. A client who asked for removal never sees the product reappear
  because the API was briefly unreachable.
- **Process cache.** Keyed by normalized locale (unknown values share one key, so the
  query cannot bust it). TTL 300 s, invalidated on PATCH. Invalidation reaches only the
  process that served the PATCH, the same limit as `entitlement.cache.js`. The admin
  screen says so: "reaches visitors within about 5 minutes".
- **Degraded payloads.** A failing secondary source (campus list, figures) empties its
  own section instead of failing the page. Such a payload is kept 15 s, not 300, and
  is sent `no-store`, so a database blip cannot hide enrollment links for the shared
  cache lifetime. (Audit finding A3, §10.)
- **Unreadable configuration.** The request fails (500, not cacheable). It is never
  replaced by a default FULL showcase.

## 7. Audit

`PATCH /api/admin/showcase` writes the configuration and an `AuditEvent` in one
transaction:
- operation `configure`, action `CONFIGURE`, scope `GLOBAL`, `schoolCampus: null`;
- `ENTITY_MODULE.InstitutionShowcase = 'campus'`;
- `GLOBAL_ENTITY_TYPES = ['Course', 'InstitutionShowcase']` replaces the literal formerly in `audit.validation.js`.

The source (`showcase.audit.js`) declares 52 fields:
- `mode`, `defaultLocale`;
- 7 sections, 3 figures;
- 40 texts (10 locales × 4 keys), declared `REDACTED`: the journal records **that** a text changed, never its content.

Other behaviour:
- A change that changes nothing writes nothing and records nothing.
- Two first-ever saves racing on the singleton key end in 409, not 500.
- No consultation screen exists yet: the shared journal has no reader (phase 1-B row 8).

## 8. Entitlement

- **No new key.** A key would change the 15 / 22 / 26 tiers, and the showcase belongs
  to the deployment, not to a campus.
- The value report lives in `campus`, which is never hidden. Its sources are declared
  in `campus.usesWhenAvailable`: announcement, document, exam, gaet, notification,
  partner, public-portal and result were added to the existing list.

## 9. Lot 0 — security fixes found while designing (each closed by a red-first test)

| # | Defect | Fix | Test |
|---|---|---|---|
| 1 | A CAMPUS_MANAGER could rewrite `entitlement` (self-upgrade to premium), `status`, `campusSlug`, `commissionConfig`, `portalStats` through `PUT /api/campus/:id` | Role-aware allowlist (`validations/campus-update.schema.js`): unknown key → 400, key not allowed for the role → 403 with `errors[{field}]`. `campus_name` is read-only for the manager | `tests/integration/campus-update.test.js` |
| 2 | Anonymous `GET /api/campus/all` searched `email` and `manager_name` (login e-mails could be enumerated), listed archived campuses and exposed `manager_name` | Anonymous / non-privileged: search on `campus_name` only, `active` only, no manager name | `tests/integration/campus-public-list.test.js`, `tests/unit/campus.repository.test.js` |
| 3 | A personal Gmail address was the default sales contact | Removed; no contact unless configured | `tests/unit/frontend-brand.test.js` + visual act |
| 4 | `/allcampus` showed invented figures ("10K+ Students, 98 %") and a 12.5 MB image | Page removed; `/allcampus` redirects to `/#campuses` | Visual act |
| 5 | Editing a campus rewrote an ADMIN / DIRECTOR session with the manager's identity | `updateUser` only for CAMPUS_MANAGER | — (frontend, no runner) |
| 6 | Portal links fell back to `http://localhost:3000` in production | Server-built links from the first `PORTAL_URL` value, HTTPS required outside loopback | `tests/unit/referral.test.js` |

## 10. Audits (§12 steps 6–8) — findings

| # | Finding | Fix | Red-first proof |
|---|---|---|---|
| A1 | In `institution` / `login` mode, `/login`, `/admin/login` and `/activate` still showed the product name and mark (body and tab title) — one click away from the showcase | `usePublicIdentity()` (`ShowcaseContext`) drives `LoginPage` and `ActivateAccount`; `BrandMetadata` treats `/admin/login` and `/activate*` as public | `product-home.visual.js` "INSTITUTION /login, /admin/login, /activate never names the product": 3 red on the previous build |
| A2 | The admin preview was meant to stay pinned beside the settings, but `overflow-x: hidden` on `AppShell`'s `<main>` turned it into a non-scrolling scroll container. Every `position: sticky` in a page was silently disabled, including the student exam timer bar. The frame (680 px) was also taller than a laptop window | `overflowX: 'clip'` on `<main>`; preview frame height `clamp(360px, 100dvh - 200px, 680px)` | `showcase-admin.visual.js` "the preview stays in view while the settings scroll" (640 px window): red twice (controls at −239 then −133 px), green after both fixes |
| A3 | A payload degraded by a failing campus list / figures source was cached as a success, for 5 min in-process and up to 15 min in shared caches | Degraded payloads: 15 s TTL, `no-store` | `showcase.service.test.js`, `showcase.test.js` "degraded": both red first |
| A4 | Harness: the new acts' sign-ins exhausted the login limiter (10 / 15 min / IP). The staff and locked-out mentor sign-ins then failed | The value act reuses the harness's manager session; the director signs in from another client address (`X-Forwarded-For`, trusted one hop). The limiter itself is unchanged | Full `test:visual` run |

Platform review (step 7), recorded "nothing":
- no cron;
- no quota;
- no campus cascade (the singleton references no campus);
- no change to the entitlement tiers;
- the general limiter exemption matches one exact path: a variant path is metered by **both** limiters, never by none;
- arbitrary `?locale=` values share one cache key.

New indexes on large collections are prepared by `scripts/prepare-institution-showcase.js`
(dry run by default, `--apply`), run **before** the deploy so the server's boot finds them in
place. `server.js` keeps Mongoose's `autoIndex` on in every environment (owner decision,
2026-12-10): if the script was skipped, the first boot builds them instead, on live traffic.
(Until 2026-12-10 this note said "never by `autoIndex`", which the boot contradicted.)
- `Notification{schoolCampus, channel, createdAt}`;
- `FeePayment{schoolCampus, paidAt}`;
- `Result{schoolCampus, publishedAt}`;
- `ExamSubmission{schoolCampus, submittedAt}`;
- `UserNotification{schoolCampus, readAt}`;
- the singleton's unique key.

## 11. Registries walked (§12.5)

| # | Registry | Result |
|---|---|---|
| 1 | `app.js` | Nothing: the routes live in the already-mounted `campus` and `admin` routers |
| 2 | Facades | `campus.service` exposes the showcase config / update / preview; ten source modules expose `measureValue` (`facades.test.js` updated) |
| 3 | `features.constants.js` | `campus.usesWhenAvailable` extended; no new key |
| 4 | `hard-delete.registry.js` | Nothing: the singleton references no campus and no deletable entity |
| 5 | `STRATEGY_OVERRIDES` | Nothing: no deletion marker |
| 6 | Crons | Nothing |
| 7 | `seed.config.js` `COUNTS` | Nothing: the fixture creates no showcase document; the default behaviour is what is tested |
| 8 | i18n | ERP `space` and `value` namespaces (10 locales each); `home`, `admin` (`nav.showcase`, `nav.value`, `showcase.*`) |
| 9 | Frontend services and navigation | `showcaseService.js`, `campusValueService.js`; `space:` keys on role navigation entries; nav entries Admin "Showcase", Campus / Director "Value delivered" |
| 10 | `COURSE_HOOKS.md` | Lesson 14.3 cited the removed `AllCampus.jsx` (see §12) |
| 11 | CLAUDE.md | §1, §5 (seven global collections), §9, §10, product presentation |

## 12. Deviations from the approved plan

- **S2** reads the drawer's filtered entries through `NavItemsContext` (provided by
  `AppShell`) instead of a `useVisibleNavItems` hook extracted from `AppShell`. One
  filter, one list, no second feature list.
- **S3** uses stat tiles, not recharts: a KPI row is the right form for a count against
  the previous period. Change is shown as neutral text with an arrow icon, never as
  success or failure colours. `KpiCard` is not shared; `ValueTile` is new.
- `ShowcaseProvider` sits at the root, so the browser metadata can read it, but it is
  **lazy**: signed-in workspaces never request the showcase.
- The preview endpoint (`POST /api/admin/showcase/preview`) was added, so the preview
  is built by the server's own code rather than re-implemented in the SPA.
- The notification index includes `channel` (one in-app row per logical send).
- The `space` namespace needs no registration in `i18n.js` (namespaces load on demand).
- The index script is `prepare-institution-showcase.js` (it prepares both the
  singleton and the value indexes), not `prepare-campus-value.js`.

## 13. Configuration

| Variable | Brick | Meaning |
|---|---|---|
| `BRAND_NAME` | Backend | Establishment name served as `institutionName`. Without it, a single-campus deployment is named after its campus |
| `PRODUCT_BRAND_NAME` | Backend | Product name for "Powered by" (`full` mode only); default Wewigo |
| `PORTAL_URL` | Backend | First comma-separated value is the public portal origin used in links; HTTPS required outside loopback |
| `VITE_INSTITUTION_NAME` | Frontend | Establishment name in the HTML itself, for link previews (WhatsApp, Facebook run no JavaScript) |
| `VITE_SALES_URL` / `VITE_SALES_EMAIL` | Frontend | Commercial contact, shown in `full` mode only; none by default |

**Release operations**, after merge:
1. Run `node scripts/prepare-institution-showcase.js`, review the planned indexes, then
   run it again with `--apply`.
2. Set `VITE_INSTITUTION_NAME` and `BRAND_NAME`.
3. Check that the first `PORTAL_URL` value is HTTPS.

## 14. Pre-existing defects found during verification — not fixed here

The owner decided on 2026-12-04 that defects predating this work are reported and
handled separately, not folded into this branch.

| Defect | Evidence | Proposed fix |
|---|---|---|
| The announcement **Edit** icon button has no accessible name: `AnnouncementAdmin.jsx` wraps it in a `<span>` under the `Tooltip`, which puts `aria-label` on the span | `tests/fixtures/announcement-audit.visual.js` (added 2026-11-22) waits for `button[aria-label="Edit"]` and times out. The component has been unchanged since 2026-10-01, so the act never passed this step. Its pending `waitForResponse` then rejects unhandled and stops `npm run test:visual` before the session, AI, admission and WhatsApp acts | **Fixed 2026-12-05.** Frontend `fix/announcement-edit-label`: `aria-label` on the `IconButton` itself (the act's edit step fails without it, both roles, both themes). Act, on this branch: unawaited response promises carry a rejection handler, steps are named with a failure screenshot, `document` is declared as a browser global (it failed backend CI lint), and labels are read from the catalogue of the language the page renders — the campus manager reads French, so the English labels never matched its buttons. Focused act 8 / 8 |
| 3 backend FTP dependency test failures; frontend lint errors in files this work does not touch (`main.jsx`, `vite.config.js`, `PhoneInput.jsx`, `EntitlementContext.jsx`, `AppShell.jsx` `catch {}`, several dashboards) | Present at `HEAD` before this branch | FTP: fixed on `fix/dependency-advisories`. Frontend lint: all 65 errors cleared on frontend `chore/frontend-lint` (51, then the last 14 React-compiler errors through a shared `useLoader` hook and render-time state adjustment); fifteen browser checks over the restructured parent, teacher, staff and campus-manager screens match the previous build. 10 pre-existing `exhaustive-deps` warnings remain |
| `npm run audit:ci` red on 7 advisories published since the last green gate (8 by 2026-12-05, a third `cross-spawn` one): `basic-ftp` GHSA-5pm8-86m8-9m6r and GHSA-r4jh-29pc-gfqr, `cross-spawn` GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f, `mongoose` GHSA-25v4-hrwm-qj9f and GHSA-xfcm-rmv3-crmq, `ws` GHSA-37g9-w4hg-h9qr | The lockfile is unchanged by this branch. The 3 FTP failures above test exactly the two `basic-ftp` advisories | **Fixed on `fix/dependency-advisories`** (2026-12-05): patch releases only, real-library regressions seen red first, gate green with the same three exceptions; CLAUDE.md §8.1 |
| Eleven local `isGlobalRole` definitions in eight modules (`announcement`, `class`, `course`, `exam`, `partner` ×4, `result`, `student`, `teacher`) | This branch exports the shared one from `validation-helpers.js` (behind `buildCampusFilter()`); the local copies predate it and lesson 11.4 now counts them as shadows | **Fixed 2026-12-05** on `refactor/shared-is-global-role`: all eleven import the shared export (the result, course and exam helpers still re-export it to their callers), and `subject`'s inline copy of the role list uses it too. Lesson 11.4 counts 19 shadowing definitions again, none of them `isGlobalRole`. Inline `['ADMIN', 'DIRECTOR']` checks remain in `admin`, `department` and `document`; several gate a permission rather than campus scope and are not part of this change |
| Two QA scripts were stale before this branch: `home-contact-theme-qa.cjs` opened the menu at ≤ 800 px while the CSS collapses it at 1100 px; `public-entry-qa.cjs` answered a preflight without `access-control-allow-credentials` and checked the login POST before it left | Both fail on `main`; repaired here because this branch rewrites both scripts (the menu is opened when its toggle is visible, the preflight echoes the requested headers, the POST is awaited) | Done |

## 15. Definition of done — status

| Item | Status |
|---|---|
| Design note; registries walked (§11) | Done |
| Contract frozen on the backend; the SPA mirrors the mode and section enums in one file (`config/showcaseConstants.js`) and holds no metric list | Done |
| Campus scope through `canAccessCampus` / campus filters; isolation tests | Done |
| Audits A1–A4 closed by red-first tests (§10) | Done |
| Browser QA: 3 modes, public sign-in pages, admin screen (both themes, RTL preview, conflict), value page (manager + director, both themes, isolation), "Your space" (parent, mentor, staff, both themes, campus offer) | Done in `test:visual`. 2026-12-05 full run with the label fix: 290 / 292, the run no longer stops early; the two misses were the act's English labels against the French-speaking manager, fixed since (focused act 8 / 8, §14) |
| Backend `npm test` | 2164 / 2168: the 3 FTP failures of §14, and `pdf-protocol` timed out launching Chrome under full-suite load (passes alone). On `fix/dependency-advisories`: 2173 / 2173 |
| `npm run test:showcase` (real replica set) | 15 / 15 |
| `npm run audit:ci` | Red on 7 new upstream advisories (§14), none introduced here. Green on `fix/dependency-advisories` |
| Frontend QA scripts against Vite: `home-motion-qa` (and its mutation), `home-contact-theme-qa` (and its mutation), `public-entry-qa` 1370 assertions (and its mutation), `product-brand.visual.js` (FULL, INSTITUTION, failure, portal resolver) | Done |
| Lint of changed files; 10-locale key check | Clean; the pre-existing errors elsewhere are cleared on frontend `chore/frontend-lint` (§14) |
| `docs/cours/check-solutions.sh` | Green, 67 / 67, after the 2026-12-05 course refresh (lessons 10.1, 10.2, 11.1–11.4, 15.1, 18.1, f2.2, f2.4, f2.5 and the regenerated `COURSE_HOOKS.md`), committed from `docs/cours/`. Lesson 11.4 now audits `isGlobalRole`; lesson 12.4 stayed green once the value read moved to the GAET repository's Reads section |
| Translation review by native speakers of the 10 locales | Not done: texts are machine-checked for keys and ICU syntax only |
