# Public entry redesign — immersive home, sign-in and portal landing

> Status: **IMPLEMENTED — MERGED AND PUSHED, NOT RELEASED** (owner-approved
> 2026-12-09; merged into `main` of the three repositories on 2026-12-10).
> Presentation work across B2 (ERP frontend) and B4 (public portal). No API,
> persistence, scope or entitlement contract changes. Open items: §12.

## 1. Problem and scope

The owner judged the public entry points visually flat: no moment that retains a
visitor or pushes them to act. Measured state on 2026-12-09:

- ERP home `/`: text on white, one CSS radial glow, no imagery, `Inter` declared
  but never loaded (visitors got Arial/Segoe), one entrance effect.
- ERP sign-in (`LoginPage.jsx`): a role grid and a gradient panel, generic.
- Portal landing (`partner/src/app/[locale]/page.tsx`): plain Tailwind, navy
  gradient hero, no motion, no `prefers-reduced-motion` handling.

**Owner decisions (2026-12-09)**

| Question | Decision |
|---|---|
| Direction | Premium, immersive — **truth rules kept**: no testimonial, price, invented claim or invented figure. Only real payload data is shown |
| Pages | ERP home `/`, ERP sign-in pages (`/login`, `/admin/login`, `/activate`), portal landing |
| Backend | Frontend only — no contract extension in this work |
| Hero technique | WebGL 3D (three.js) on the ERP home, lazily loaded behind a capability gate |

**Delivered**

| Surface | Concept |
|---|---|
| ERP home | "Constellation": the establishment as a lit core; the four role spaces orbit it and one body per real campus (`data.campuses.length`) rides the outer ring. WebGL scene over a deterministic SVG poster of the same composition. Bento benefits with coded micro-scenes, device-framed role spaces, odometer figures, "vault" trust band, animated FAQ, aurora closing band, mobile sticky call to action, reading-progress navbar |
| ERP sign-in, admin sign-in, activation | One shell (`EntrySky`): the same constellation in an ambient preset — same gate and poster, no campus bodies, motion settles after 6 s so nothing moves while a password is typed — staggered glass role cards, a role orbit (`RoleOrbit`) in the brand panel |
| Portal landing | "Horizon": an ascending path of light toward a sunrise, converging on the `#inscription` form. **SVG + CSS, no three.js** (§11 deviation 1). Real next-batch date with a server-computed day count, odometer stats, gamified quiz card, mobile sticky call to action |

**Explicitly out of scope**: admin-editable visuals (hero image/video/accent
colour — a later contract extension), testimonials or marketing figures,
native-speaker translation review, the portal's secondary pages (quiz,
competition, FAQ…) beyond inheriting tokens.

This note supersedes the "light institutional presentation, navy typography,
restrained orange actions" decision of
[product-home-and-branding.md](product-home-and-branding.md) for the public
entry pages. Every other rule of [INSTITUTION_SHOWCASE.md](../INSTITUTION_SHOWCASE.md)
stands: modes, fail-closed identity, section switches, figure thresholds,
accessibility, RTL, reduced motion, the four widths.

## 2. Bricks touched

| Brick | Change |
|---|---|
| B1 backend | This note, `INSTITUTION_SHOWCASE.md`, `ERP_ROADMAP.md`, `CLAUDE.md`. No code |
| B2 ERP frontend | `src/client/components/home/hero3d/*` (new), `home/sections/*` (rewritten; `BenefitVisual`, `StickyCta` new), `home/effects.js` (new), `src/client/components/entry/*` (new), `styles/showcase.css`, `public-shell.css`, `entry.css` (new), `utility-components/navbar/Navbar.jsx`, `LoginPage.jsx`, `ActivateAccount.jsx`, `yupSchema/activateSchema.js`, `routes/ClientRoutes.jsx`, `i18n/i18n.js`, `main.jsx`, `vite.config.js`, `home` + `auth` catalogues × 10, `scripts/home-motion-qa.cjs`, `scripts/home-perf-qa.cjs` (new). Dependencies: `three` 0.187.0, `@fontsource-variable/inter` 5.3.0, `@fontsource/ibm-plex-sans-arabic` 5.3.0 |
| B3 ai-service | Nothing |
| B4 portal | `src/app/[locale]/page.tsx`, `src/components/hero/*` (new: `HorizonArt`, `HorizonEffects`, `Odometer`, `QuizPodium`, `horizon.css`), `src/lib/next-batch.ts` + `tests/next-batch.test.ts` (new), `src/components/layout/Navbar.tsx`, `public/sw.js` (`portal-v4`), `home.batch_days` × 8, `docs/current_task.md`. No new dependency, no web font, `globals.css` unchanged |

## 3. Contract

No API contract. The visual contract the browser harnesses rely on is preserved
verbatim (selectors in §8). New, additive test hooks:

| Hook | Meaning |
|---|---|
| `data-hero-3d="static"\|"webgl"` on the hero scene container | Which renderer is active. `static` = the SVG poster only |
| `data-testid="home-sticky-cta"` | Mobile sticky call to action. Never duplicates `home-primary`; steps aside over the hero and the footer |
| `data-testid="home-motion-toggle"` + `.product-home[data-motion-paused]` | The pause control (WCAG 2.2.2) for every looping animation; remembered in `localStorage` `erp_motion_paused` |
| `localStorage` `erp_hero3d` = `off` \| `force` | Per-viewer override: never load the scene / skip the device heuristics (a software rasteriser is accepted only under `force`) |
| Portal `#horizon`, `#horizon-sticky[data-visible]`, `[data-horizon-reveal]`, `.odometer-value` | Hero section, mobile sticky bar, below-the-fold reveal blocks, the odometer's single text node |

Truth rules: the number of campus bodies equals `data.campuses.length`; the four
role satellites are the four role spaces the page documents; decorative
particles carry no meaning and no label. The portal shows the next batch only
when `campus.nextBatchDate` is a valid, non-past date; its day count is computed
once on the server (`resolveNextBatch`, whole UTC days) and never ticks.

## 4. Campus scope · 5. Deletion · 6. Entitlement

Nothing. The public payload is unchanged and read once (`GET /api/campus/showcase`).
No model, no deletion convention, no entitlement key: the public entry pages are
not a sellable unit.

## 7. Performance and resilience budget

Target: millions of visitors, many on entry-level Android phones and slow
networks. Measured by `frontend/scripts/home-perf-qa.cjs` (§10).

- **LCP is always text**, never the canvas, its poster or an image (asserted).
  LCP text never starts at opacity 0 and never waits on a delayed fade: an
  opacity fade run on the compositor is not recorded as painted until a later
  main-thread repaint.
- **Capability gate** (`hero3d/capability.js`) — `three` is fetched only when all
  hold: no `prefers-reduced-motion: reduce`; no `saveData`; `effectiveType` not
  `slow-2g`/`2g`; `deviceMemory ≥ 4` and `hardwareConcurrency ≥ 4` when exposed;
  not framed (the ADMIN live preview); a WebGL2 context obtainable **with**
  `failIfMajorPerformanceCaveat`, and its renderer is not a CPU rasteriser
  (SwiftShader, llvmpipe, softpipe…) unless `erp_hero3d=force`. The probe runs at
  idle (`requestIdleCallback`, 1.5 s timeout), after first paint.
- **Rendering** (`constellation.scene.js`) — device-pixel ratio capped at 1.75;
  rendering stops when the hero leaves the viewport, the tab is hidden or motion
  is paused; adaptive quality after 3 warm-up frames, judged on the median of 45
  frames or 1 s: under 45 fps the scene lightens (fewer stars and stream
  particles), under 30 fps at full quality or 40 fps lightened it hands back to
  the poster; a frame is clamped at 2 s; `webglcontextlost` returns to the poster;
  full `dispose()` on unmount; glow through additive sprites, no post-processing.
- **No extra network request** — geometry is procedural: no model, HDRI or remote
  texture. "Exactly one API request" on the ERP home holds; the portal has no
  third-party origin.
- **Loading order** — on `/` and `/login` the page chunk is preloaded together
  with the shell's chunk (`ClientRoutes.jsx`), one task after the bundle runs, so
  the translation requests leave first; the landing page's namespaces (`home`,
  `auth`) are requested with the eager ones instead of one round trip per
  rendered layer (`i18n.js`, `initAsync: false`).
- **Fonts** — ERP: `Inter` variable and `IBM Plex Sans Arabic`, self-hosted
  through Fontsource with `unicode-range` subsets, served with
  **`font-display: optional`** (a Vite transform in `vite.config.js`): a face is
  used only if ready for the first render, otherwise the system font stays for
  that page and the cached face serves the next. Decorations that would pull
  other scripts' faces (the language `<select>`, the ten-language ticker) use
  system fonts. Portal: **no web font**, its first-load rule stands.
- **Budget** — initial JS of `/` +8 kB gzip (index 214.2 → 214.4, Home 42.6 →
  46.4, Client 2.5 → 2.7, Hero3D 3.8 new); initial CSS +13 kB gzip, of which +8 kB
  is the `@font-face` declarations. The `three` chunk (`constellation.scene`,
  135.8 kB gzip) loads only behind the gate.

## 8. Selectors and invariants preserved

ERP: `[data-testid="product-home"][data-mode]`, `.product-home` (background
exactly white in light, not white in dark), `home-theme`, `home-language`
(`<select>`), `home-menu` (Escape closes and returns focus), `home-sign-in`,
`home-my-space`, `home-primary` (href = first enrollment URL),
`home-powered-by`, `home-sales`, `home-enrollment`, `.showcase-figures dd`
(one per published figure, text = final formatted value), `#benefits`,
`#spaces`, `#campuses`, `#faq`, `#product-navigation`, `#role-tab-*` /
`#role-panel-*`, one `<footer>`, `.product-admin-shortcut` (three activations
within two seconds), `.product-brand`, `[data-login-role]`,
`login-change-role`, `html[lang|dir]`, no horizontal overflow at
360/390/768/1440 px, every section at opacity 1 after its entrance, **no running
animation under reduced motion**, one API request on `/`.

Portal: `#inscription`, `?slug`, the pre-registration form stays the **first**
`<form>` and holds the **first** `button[type=submit]`, fields
`firstName`/`lastName`/`email`, `body` background white under both OS
preferences, `public/icon-192.png`, `src/lib/brand.ts` exports.

## 9. Registries walked (§12.5)

| # | Registry | Receives |
|---|---|---|
| 1 | `app.js` | nothing — no route |
| 2 | module `index.js` | nothing |
| 3 | `features.constants.js` | nothing — not sellable |
| 4 | `hard-delete.registry.js` | nothing — no model |
| 5 | `STRATEGY_OVERRIDES` | nothing |
| 6 | `register-jobs.js` | nothing — no cron |
| 7 | fixture `COUNTS` | nothing |
| 8 | i18n | ERP `home` and `auth` × 10 (rewritten hero, benefits, closing copy; activation keys); portal `home.batch_days` × 8 (ICU plural, Arabic with all six categories) |
| 9 | frontend services / `feature:` keys | nothing — no route consumed beyond the existing read |
| 10 | `COURSE_HOOKS.md` | nothing — no cited file moved |
| 11 | `CLAUDE.md` | "Deployment product presentation" points here |

## 10. Evidence

**Harnesses** (2026-12-09 on the feature branches; the three ERP browser
harnesses and `test:visual` rerun on 2026-12-10 against the merged frontend
`main`, which adds `chore/frontend-lint`, `fix/announcement-edit-label` and the
dependency patches. `home-perf-qa`, `test:showcase`, `test:portal` and the portal
checks were not rerun: the portal merge changes its handoff note only):

| Check | Result |
|---|---|
| Frontend `home-motion-qa` (role tabs, admin shortcut, touch, responsive, RTL, keyboard, reduced motion, WebGL hero, figures, sticky bar) | PASS (branch and merged `main`) |
| Frontend `public-entry-qa` (10 locales × home, seven roles/forms, light/dark, responsive/RTL) | PASS, 1370 assertions (branch and merged `main`) |
| Frontend `home-contact-theme-qa` (contact, theme, persistence, system preference, keyboard, FR/AR, five widths) | PASS (branch and merged `main`) |
| Frontend `home-perf-qa` against the pre-redesign build | Every criterion green except mobile `/` TBT (§12); branch build |
| Backend `test:showcase` | 15 / 15 |
| Backend `test:visual` | **294 / 294** on the merged frontend `main`. On the branch build it was 290 / 294: the four misses were the announcement act's Edit step, the pre-existing missing accessible name of `INSTITUTION_SHOWCASE.md` §14, fixed on frontend `fix/announcement-edit-label` and now merged |
| Backend `test:portal` (built portal, third-party origins aborted) | 18 / 18 |
| Portal `lint`, `typecheck`, `test` (Vitest), `build` | green; 10 files / 69 tests; `/[locale]` 4.65 kB |
| Portal browser pass (session script, fr + ar, with and without stats/logo/batch: entrance animations done within ~4.5 s, every reveal played, figures read as final values, first form and submit are the pre-registration ones and never covered, mobile bar hidden at the top / over the form / over the footer and shown past the form, no horizontal overflow 360–1440 px, nothing animated or armed under reduced motion, no console error) | 45 / 45 |
| Frontend `lint` | no new finding: 77 before (base `4f422fc`), 77 after on the branch. On the merged `main` (with `chore/frontend-lint`): 0 errors, 10 `react-hooks/exhaustive-deps` warnings, none in a file this work touched |

**Seen red first (R1)** — each new check was made to fail once:
`home-motion-qa` mutations `hero-software` (a CPU rasteriser never downloads the
scene), `hero-offscreen` (no frame rendered off screen), `hero-pause` (paused:
every looping animation holds still), `figures-final` (a figure reads its final
value), `pause-freezes-entrance` (a remembered pause never leaves the hero text
on its first frame), `sticky-over-footer` (the sticky bar steps aside for the
footer). Portal `next-batch.test.ts`: both mutations red — a past date accepted
(`days < -1`), and the date formatted without `timeZone: 'UTC'`; the latter is
caught only because the test pins `TZ=America/Los_Angeles`, since it was vacuous
in the machine's own zone.
`home-perf-qa`: its assertions were red on real regressions before each fix below.

**Defects found by measurement and fixed**

| Found | Fix |
|---|---|
| Mobile LCP 8.0 s vs 6.3 s: delayed fade on the LCP paragraph, per-frame `filter: blur` on the hero words | LCP text slides in without opacity; blur removed from the word reveal |
| Sign-in title faded in on the compositor, LCP recorded only at a later repaint (desktop 1.73 s) | Entry rise animates transform only |
| ~60 kB of Arabic and Cyrillic faces downloaded on every page: `<select>` options are shaped even when closed | The language selector and the ticker use system fonts |
| Nested `lazy()` waterfall: the page chunk waited for the shell chunk | Both preloaded together on the landing URL |
| The preload then queued `common.json` behind ~40 chunk requests (4 s on "Fast 3G") and i18n loaded `common → home → auth` one after another | Preload one task later; landing namespaces requested at startup |
| The navbar's progress read `scrollHeight` synchronously on mount: a forced full layout, redone after the other mount effects | First reading on the next frame |
| The ten-language ticker cost ~130 ms of layout (fallback-font lookups per script) on a throttled phone | `content-visibility: auto` on its fixed-size, clipped box |
| Font swap shifted the hero (CLS 0.14 on mobile `/`) | `font-display: optional` (no metric-adjusted fallback can match Roboto, Segoe UI and SF at once) |
| Poster with 133 SVG nodes, QR mark with one node per cell | One path per star opacity level (46 nodes), one path for the QR |
| `home-perf-qa` read LCP at `load` + 6 s: lazy routes do not delay `load`, so the **baseline's** mobile `/login` was credited 5.5 s for a span of its shell while its page painted at ~9 s | LCP read after 1 s of network idle + 3 s settle; failures are collected, not stopped at the first |

Earlier lots also fixed: the pause control freezing entrance animations on their
first frame, a `color-mix()` dependency, software-GL jank (CPU rasterisers now
refused), and a portal Navbar overflow between 768 and 960 px that predates this
work (links now collapse below 1024 px).

**Performance of record** (`home-perf-qa`, 5 cold loads, median; mobile = 390×844,
DPR 2, "Fast 3G", CPU × 4; desktop = 1440×900, unthrottled; WebGL refused in
headless, so the poster path is measured — the path of every visitor the gate
turns away):

| Page | LCP current / baseline | CLS current / baseline | TBT current / baseline |
|---|---|---|---|
| mobile `/` | **5644 / 6324 ms** | 0.000 / 0.000 | **726 / 446 ms** ✘ |
| mobile `/login` | 8832 / 8880 ms | 0.000 / 0.000 | 511 / 396 ms |
| desktop `/` | 872 / 684 ms (≤ 2.5 s) | 0.003 / 0.205 | 102 / 28 ms |
| desktop `/login` | 744 / 584 ms | 0.003 / 0.003 | 58 / 27 ms |

## 11. Deviations from the approved plan

1. **Portal hero in SVG + CSS, not three.js.** The portal's first-load rule
   (entry-level Android, no web font) and its form-first layout left no budget for
   a 136 kB scene above the pre-registration form. "Horizon" is a static SVG
   (sky, three parallax ridges, a light path that draws itself, waypoints) with
   finite CSS animations (≤ 3.5 s) and a scroll-depth parallax.
2. **No ticking countdown on the portal.** A live countdown is a moving element
   without a pause control (WCAG 2.2.2) and re-renders every second; the batch
   chip shows the date and a day count computed once on the server, so
   `components/competition/CountdownTimer.tsx` is not reused (and is unchanged).

## 12. Open items

- **Mobile `/` total blocking time: +280 ms** over the pre-redesign page under CPU
  × 4 (tolerance +150). The main render task is ~260 ms against ~125 ms, spread
  over the layout of a richer page (no single section dominates when hidden in
  turn); text shaping while the web fonts are pending is about a third of it.
  The remaining levers are structural — mounting below-the-fold sections over
  several tasks, or `content-visibility` on whole sections — and both risk
  in-page anchors (`#faq`, `#campuses`) landing at estimated positions. The
  harness keeps its tolerance; the trade-off is the owner's to decide.
- **Translations** of the rewritten `home` / `auth` keys and the portal's
  `batch_days` are not reviewed by native speakers.
- **Portal `audit:ci`** is red on three `cross-spawn` advisories
  (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f), reached only
  through `eslint` (development). Pre-existing: the portal lockfile is unchanged by
  this work. Fix for a separate branch: lockfile update to `cross-spawn` 7.1.2,
  inside `eslint`'s range, as the backend did on 2026-12-05.
- **Backend `audit:ci`** is red on seven advisories published after the
  2026-12-05 dependency pass (MongoDB driver GHSA-qmhq-mh7j-xr7c critical and
  GHSA-77w5-j825-v4qm; `unzipper` GHSA-2756-j7rr-9464; `glob`
  GHSA-3g3m-2fjr-6pw4 and GHSA-c6wh-w8c3-cv3g; `minimatch` GHSA-g3hv-75wg-m249
  and GHSA-c859-jr93-m5j4). Untouched by this work; a separate dependency pass.
- In development, the pre-existing barrel imports of the MUI icon package cost
  ~4.5 s of module evaluation on the first dev-server load; the production build
  is unaffected. Not changed here.

## 13. Definition of done — status

| Item | Status |
|---|---|
| Design note, updated with what the build proved (§10–§12) | Done |
| No contract change; no literal duplicated (renderer and motion hooks are exported constants) | Done |
| Campus scope, deletion, entitlement | Not applicable (§4–§6) |
| Registries walked (§9) | Done — two receive something, nine recorded as nothing |
| Consuming bricks wired; i18n × 10 (ERP) and × 8 (portal) | Done; native review open (§12) |
| New checks seen red first | Done (§10) |
| Harnesses green | ERP harnesses green; `test:visual` 294 / 294 on the merged `main` (§10); perf gate red on mobile `/` TBT (§12) |
| `lint` / `build` / `audit:ci` | Frontend lint on merged `main`: 0 errors, no warning in this work's files; builds green; frontend `npm audit` clean; `audit:ci` red in backend and portal on advisories this work did not introduce (§12) |
| Browser QA: both themes, fr/en/ar, 390 and 1440 px, sign-in roles, reduced motion | Done through the harness captures and a visual read of them |
| `CLAUDE.md`, `ERP_ROADMAP.md` §0, `INSTITUTION_SHOWCASE.md` | Done in the same commit |
