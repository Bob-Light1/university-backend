# Feuille de route produit — phases, charges et offre

> Rédigé le 2026-08-21. Document de **pilotage produit** : il décrit *ce qui est
> construit*, *ce qui reste à construire*, *dans quel ordre*, *pour quelle
> charge* et *sous quelle offre*, sur les **quatre briques** de la plateforme.
>
> **Public visé** : le porteur du projet, et tout intervenant qui reprend une
> phase sans contexte de la discussion d'origine. Ce document est la source de
> vérité de l'avancement produit — au même titre que le §0 de
> `QA_TEST_STRATEGY.md` l'est pour le dispositif de test, dont il reprend
> volontairement la convention.
>
> **Status**: v4.2 — phase 1-A delivered; phase 1-B in progress, with rows
> 2, 3, 5, 6, 7, 13, 14 and 16 delivered. Current 1-B remaining-effort forecast:
> **25–38 person-days**, dated **2026-10-23** (§5.1). Phases 2–4 have not started.
> Original four-brick measurements (§15) and programme/cost baselines remain
> dated snapshots; §0 owns current delivery status.
>
> **Prérequis de lecture** : `CLAUDE.md` (les quatre briques, les invariants
> d'isolation et de suppression). Documents dont cette feuille de route dérive :
> `QA_TEST_STRATEGY.md` (chantiers CH-0 à CH-7),
> `FEATURE_DELIVERY_DESIGN.md` (livraison sous licence, phases 0 à 6),
> `CAMPUS_ENTITLEMENT_DESIGN.md` (le registre de modules et ses paliers).
>
> **Il remplace `ERP_2026_v2.pdf`** (édition 2025–2027) comme référence de
> planification. Ses écarts au code sont traités au §11, aucun n'est laissé
> ouvert.
>
> ⚠️ **Le fichier `~/Downloads/claudePdf/Global_Roadmap/ERP_2026_v2.pdf` ne
> contient plus le catalogue de 2025–2027** : il porte, depuis le 2026-08-22, la
> vue rendue de ce document (décision du porteur). Le catalogue ne subsiste que
> par les citations relevées au §11 — c'est désormais la seule trace de ce qui a
> été affirmé, et la raison pour laquelle ces citations sont conservées mot pour
> mot plutôt que résumées. Le `v1` du même dossier n'a pas été touché.
>
> **Langue.** Prose en français, conforme aux documents voisins de
> `docs/architecture/`. **Tout artefact de code — identifiants, commentaires,
> JSDoc, messages de log, noms de fichiers — reste en anglais**, conformément au
> §0 de `CLAUDE.md`.
>
> **Revisions**: **v4.2 (2026-10-23)** — owner-requested 1-B remaining-effort
> forecast, **25–38 person-days**, with a rounded 36-person-day planning allowance.
> Correct row-12 spreadsheet readiness; preserve product decisions, acceptance
> boundaries and historical programme/cost baselines. **v4.1 (2026-09-02)** — **clôture de la ligne 6 de la phase
> 1-B** (D-R18). L'étape 10 du patron §12 est jouée et promue en harnais
> permanent, ce qui fait remonter un défaut d'en-tête CORS invisible à toute la
> suite d'intégration. Le restant de la phase passe de 32–47 à **30–44 j**, le
> total de 212–275 à **210–272 j**, et les tableaux monétaires du §9 suivent.
> **v4.0 (2026-08-22)** — **audit du document contre le code des
> quatre briques et contre les documents voisins de `docs/architecture/`**. Cinq
> affirmations que le code contredit sont corrigées (§4.3, §5 l. 9 et 11, §6 l. 4
> et 5, §7.1 l. 7, §8.2 l. 7, §11 écarts 2/5/6) ; **une contradiction de prix
> entre trois documents** devient un arbitrage (D-R8) ; **la grille vendait
> au-dessus des quotas que le code applique** (D-R10) ; trois chantiers absents
> entrent en phase 1-B (portail sans CI ni test, TTL du GED hors danger zone,
> quotas dérivés du palier) ; le **§9 est entièrement refait** — valeur de
> reconstruction de la phase 1-A, coût de revient d'exploitation, marge par
> palier, points morts, TVA, sensibilité au taux. Total restant **206–265 →
> 212–275 j**.
> **v3.1 (2026-08-22)** — absorption des trois commits parallèles
> du chantier entitlement (D-R7). La ligne 2 de la phase 1-B rétrécit : migration
> constatée faite, QA visuelle jouée 16/16 et promue en harnais permanent. Deux
> effets de bord enregistrés (§4.3, §7.2). Total 206–266 → **206–265 j**.
> **v3.0 (2026-08-21)** — première rédaction. Quatre arbitrages porteur tranchés
> à l'écriture (§14, D-R1 à D-R4) : l'exploitation devient un chantier de phase
> 2, le durcissement de l'authentification rejoint la phase 1-B, les trois
> locales vendues et absentes seront livrées, et le document porte **deux**
> grilles commerciales au lieu d'une.

---

## Comment utiliser ce document

**Si vous prenez le relais sur une phase, lisez dans cet ordre :**

1. **§0 — Tableau de bord.** L'état réel de chaque phase. C'est la seule section
   qui fait foi sur l'avancement. Toute autre affirmation, dans un commit, un
   ticket ou une conversation, lui est subordonnée.
2. **§3 — La règle d'ordonnancement.** Elle explique *pourquoi* l'ordre est
   celui-là. Trois inversions y sont explicitement interdites.
3. **La section de la phase que vous prenez** (§4 à §8). Chaque ligne porte ce
   qui existe déjà, ce qui manque, et pourquoi elle est placée là.
4. **§14 — Journal des décisions.** Ne rouvrez une décision qu'en ajoutant une
   entrée datée, jamais en réécrivant l'ancienne.

**Quand vous terminez ou interrompez un chantier**, vous mettez à jour, dans le
même commit que le code :

- la ligne de la phase dans le **§0 Tableau de bord** ;
- la colonne **État** de la ligne concernée dans la section de sa phase ;
- une entrée dans le **§14 Journal des décisions** si vous avez tranché quelque
  chose.

Une ligne laissée en `EN COURS` sans état à jour est un chantier perdu pour la
personne suivante — y compris pour vous, trois semaines plus tard. C'est la seule
faute de procédure qui compte vraiment ici.

**Vue rendue.** Une version mise en page de ce document est publiée comme
artifact, régénérée depuis ce fichier aux jalons où elle doit être montrée. Ce
fichier fait foi ; la vue rendue est un instantané daté, jamais l'inverse.

---

## §0 — Tableau de bord des phases

2026-12-09 public entry redesign (owner-approved presentation work, outside the
phase order): the ERP home gains a WebGL "Constellation" hero behind a capability
gate (one body per real campus, static SVG poster otherwise), redesigned sections
and a mobile sticky call to action; the sign-in and activation pages share one
shell; the portal landing gains an SVG "Horizon" hero with the real next-batch
date. Truth rules unchanged, no API change. Measured with a new performance
harness: mobile home LCP 6.3 → 5.6 s, desktop home CLS 0.205 → 0.003; mobile home
total blocking time +280 ms remains open. [Scope, evidence and open items](features/public-entry-redesign.md).
Committed on 2026-12-09, merged and pushed on 2026-12-10, not released; no phase,
tier or price changes.

2026-12-04 institution showcase (owner-approved presentation work, outside the
phase order): the ERP home now presents the client establishment, with ADMIN-only,
audited modes `full` / `institution` / `login`. Every role dashboard gains a
"Your space" card, and directors and campus managers get a measured "value
delivered" report (17 metrics from 10 module facades). Six security defects found
during design are closed with red-first tests: a campus manager could self-upgrade
the offer through `PUT /api/campus/:id`; anonymous campus search exposed manager
e-mails; a default personal sales address; invented public figures; session
overwrite; localhost portal links. The showcase singleton is the second production
emitter of the row-8 journal (`GLOBAL`, texts redacted); row 8 stays in progress.
[Contract, audits and evidence](INSTITUTION_SHOWCASE.md). Committed on 2026-12-05,
not pushed or released; no phase, tier or price changes.

2026-11-12 implementation continuation: the row-8 shared `AuditEvent` storage,
explicit projections, transaction-required writer, retention declarations and
dry-run-first index preparation are implemented. Production emitters and the
consultation/export/settings consumer remain pending; row 8 stays in progress.
Full Jest passes 102 suites / 1,905 tests; the owned journal proof passes 32/32,
fixture self-check 36/36, base journey 25/25 and structural course guard 67/67.
The [checkpoint evidence](features/cross-module-audit.md#storagewriter-checkpoint--2026-11-12)
distinguishes this internal foundation from full journal delivery.

2026-11-12 design continuation: row 8 now has an inspected
[emitter inventory](features/cross-module-audit-inventory.md) and
[v1 implementation contract](features/cross-module-audit.md#shared-journal-v1-implementation-contract).
The owner includes effective expense/admission states, received income, student
payment effects and validated commissions (D-R28). The review also identifies
exam/calendar mirrors, editorial publication and non-transactional writers.
This is documentation-only progress: no new emitter, route, consumer or passing
application check is claimed. Row 8 stays in progress; phase order, commercial
terms and the dated §5.1 forecast remain unchanged.

2026-11-12: row-8 retention guards and the required Mongoose patch pass the full
101-suite / 1,837-test Jest replay, fixture self-check 36/36 and base journey
25/25; the sequential course guard passes 67/67. The separate retention proof
passes 24/24. The [feature note](features/cross-module-audit.md)
owns dated gates and the remaining unified-journal work; row 8 stays in progress.

2026-11-11: phase 1-B row 8 resumes with owner-approved permanent audit retention
and configurable consultation, limited to post-publication mutations. The first
increment protects existing document/deletion ledgers against bulk deletion;
[scope and evidence](features/cross-module-audit.md) distinguish this prerequisite
from the shared journal, emitters, export and consultation configuration still to
implement. No phase-2 work, deployment or pricing change starts.

2026-11-01 WhatsApp Business row 7 is delivered at source/local acceptance level:
approved template pairs, explicit consent, monthly campus quotas 500/2,000/5,000,
signed receipts and the four approved event families. Full Jest passes 99 suites /
1,815 tests; owned WhatsApp journey 48/48, complete browser 224/224 with inspected
captures, fixture/base checks 36/36 and 25/25, ERP build/locales/lint, dependency
gate and course 67/67 pass. ERP-WA-001–005 are registered with exact body and
history-preservation checks; no manual verdict is claimed. The owner explicitly
selects local acceptance because no Meta account/configuration exists; the
[contract and activation runbook](features/whatsapp-business.md) retain that
external operational boundary. No deployment, price revision, later-phase or
CH-* acceptance change; the dated §5.1 forecast is unchanged.

2026-11-01 admission source delivery and local acceptance are complete. After the
owner grants ERP access, an active Workbench editor imports ERP-ADM-001–005 at
revision 1 through the existing CLI. All five saved/revision bodies match the
durable payload; identical reimport creates no changes. The ten existing cases
and revisions are preserved; no campaign or execution is created. The
[final acceptance](features/online-admission.md#case-registration-and-final-acceptance--2026-11-01)
closes row 5 as `LIVRÉ`, using unchanged-source automated/browser evidence dated
2026-10-31. No manual verdict, release or independent CH-* acceptance is claimed.
Phase order and the dated §5.1 forecast remain unchanged.

2026-11-01 admission manual-gate review: unchanged backend/consumer checkpoints
verified; all five prepared cases satisfy the reviewed strict Workbench payload
constraints and their eight source references exist. Hosted user login succeeds,
but its project query still sees no ERP multi-campus project. The
[readiness review](features/online-admission.md#manual-acceptance-readiness-review--2026-11-01)
exposes the unchecked registration/final-review gate. Row 5 remains `EN COURS`;
2026-10-31 automated results remain dated evidence, not new runs.

2026-10-31 admission automated acceptance passes: backend 96 suites / 1,780 tests,
40/40 admission journey, both consumer builds, ERP lint/locales, portal 64 tests,
lint/types, both dependency gates and portal browser 18/18. The complete ERP
browser replay passes **202/202**, including 28 admission checks; captures are
inspected. ERP-ADM-001–005 registration remains open: hosted login succeeds but
the validation identity still cannot see ERP multi-campus. [Current evidence](features/online-admission.md#acceptance-replay--2026-10-31)
keeps row 5 `EN COURS` pending registration/final review; phase order, decisions
and the dated forecast are unchanged.

2026-10-30 dependency closeout: registry access now exposes valid reports.
Patched body-parser and portal Zod, retired the withdrawn portal braces exception,
and pinned both PDF engines to CDP with a real rendering/module-loading guard for
the backend's unused BiDi/Zod exception. Both audit gates pass; backend 1,780 tests,
portal 64 tests, lint/types/build and portal browser 18/18 pass in the prior
closeout record. The final full browser replay result remains unverified.
Hosted Workbench login succeeds, but the validation identity
still cannot see ERP multi-campus; ERP-ADM-001–005 registration remains open.
[Current evidence](features/online-admission.md#dependency-closeout-continuation--2026-10-30)
keeps row 5 `EN COURS`, preserving phase order and the dated forecast.

2026-10-29: continued row-5 acceptance corrects incomplete dependency-audit handling
and candidate same-origin validation, with observed red/green regressions.
Current checks pass 1,776 backend tests, 55 portal tests, 40 admission journey
checks, 25 base journey checks and 67 course solutions; both consumers build.
Full browser replay passes 202/202 (28 admission checks), with inspected
screenshots. npm registry and hosted Workbench network
failures leave final dependency gates and ERP-ADM-001–005 registration open.
[Current evidence](features/online-admission.md#acceptance-continuation--2026-10-29)
owns the result; row 5 remains `EN COURS`. Phase order and the dated forecast stay unchanged.

2026-10-23: the owner requests continued phase-1-B implementation and explicitly
approves admission OA-1–OA-3: candidate/private-email-link plus manager uploads,
campus-configurable required pieces with none required by default, and enrollment
finalization by campus manager/director/administrator. D-R24 still reserves
admission to director/administrator and imposes no automatic payment prerequisite.
[Implementation](features/online-admission.md) is in progress; row 5 is `EN COURS`.
Backend and synchronized ERP/portal workflows are implemented. The admission journey
passes 40 checks and course checks pass 67/67; final browser acceptance and
Workbench case registration remain open. The owner says Workbench editor access
will be granted. Repository-specific checkpoint commits are owner-requested;
final acceptance remains open and no delivery is claimed. The earlier effort forecast is preserved.

2026-10-23: owner-requested phase 1-B remaining-effort forecast: **25–38 person-days**,
with a **36-person-day planning allowance** (midpoint plus 15% reserve, rounded).
[The row-by-row forecast](#51--remaining-effort-forecast--2026-10-23) replaces
30–44 days for current 1-B planning. It includes delivery checks and independent
CH-0 review effort, while external waiting time remains unbounded. Only 1-B is
re-estimated; programme totals, costs and later-phase figures below remain dated
planning baselines. Product decisions, phase order and acceptance statuses are unchanged.

2026-10-22: the owner authorizes the independent custom manual-QA Workbench and
its first online phase. [Integration and update protocol](MANUAL_QA_WORKBENCH.md)
require each product task to identify affected case IDs or justify no manual-QA
impact. Phase 1 is delivered from a separate repository at https://qa-workbench.pages.dev;
its handoff records hosted acceptance. Product phase order, admission decisions and CH-* acceptance
boundaries remain unchanged.

2026-10-17: phase 1-B row 5 design has started following the owner's request
to continue. [Online admission](features/online-admission.md) records the verified
workflow, required ERP consumer and implementation/acceptance plan. D-R24 remains
in force. Candidate versus manager uploads, required dossier pieces, and who
finalizes enrollment are awaiting owner choices OA-1–OA-3. No application code has
changed; row 5 remains `À FAIRE` until implementation starts under `CLAUDE.md` §12.1.

2026-10-17: phase 1-B row 13 source delivery/local acceptance are complete.
The separate portal gains six Vitest suites (39 cases), blocking root CI and
patched dependencies; backend gains twelve antifraud cases and reusable portal
browser QA. Validation: 1,708 Jest, 18 portal browser, 174 ERP browser and 67
course checks pass, with inspected screenshots and negative evidence. Both audit
gates pass with documented exceptions. [Evidence](features/public-portal-test-foundation.md).
Under §3 this foundation precedes row 5; the owner confirms director/admin
admission only and no automatic payment prerequisite for that version (D-R24).
No hosted CI run, deployment, pricing change or later phase. Other acceptance
boundaries and the dated effort baseline remain unchanged.

2026-10-16: phase 1-B row 14 source delivery and local acceptance are complete.
The unused Document expiry field and business TTL declaration are retired; a
read-only-by-default migration removes installed legacy TTL indexes explicitly.
Validation: 1,696 Jest tests / 86 suites, 12 actual-TTL/CLI checks, 36 fixture
checks, 67 course exercises and 174 browser checks pass; screenshots inspected.
[Scope, audits and release procedure](features/ged-expiry-safety.md). Existing
bases require that migration on release; no production DDL or deployment ran.
Under §3, this risk reduction precedes admission attachments and HR expiry
metadata. General GED DTO assignment remains open. Row 4 target SLOs and CH-0
independent acceptance remain open; no later phase starts. Effort/pricing tables
retain their dated baseline.

2026-10-16: phase 1-B row 4 local acceptance is complete: 174/174 browser checks
(28 AI), inspected screenshots, eight stream/enum regressions, build, lint,
locales, dependency gate and 67 course exercises pass. Python defaults pass
158 cases with 15 database skips; the actual pgvector and full backend passes
remain dated 2026-10-09 in the [evidence](features/ai-operational-acceptance.md).
Row 4 stays `EN COURS` solely for deployed real-provider SLO acceptance. The owner
confirms no target exists; no later phase or deployment is started.

2026-10-09: phase 1-B row 4 local AI acceptance is implemented. Read-only controls,
GED citation navigation and SSE cancellation/completion defects are corrected;
the existing browser harness gains an AI act. Full backend checks pass 1,681
tests / 84 suites; Python passes 173 cases including real pgvector integration.
The owner confirms that no deployed target exists: complete local validation and
prepare the measurement protocol. Row 4 remains `EN COURS` until real-provider
SLOs are measured. D2 remains closed with bge-m3/1024d. No later phase, deployment
or pricing change is authorized. [Current evidence](features/ai-operational-acceptance.md).

2026-10-09: phase 1-B row 3 is delivered. All nine roles use short access tokens,
rotating HttpOnly refresh credentials, live revocation and account-wide lockout.
[Contract, audits and evidence](features/auth-session-hardening.md): 1,673 Jest
checks; 78 authentication journey, 36 fixture and 25 existing journey checks;
146 complete browser checks plus 12 final authentication checks, both themes.
Course, dependency gate, build and localization pass. Old tokens require a fresh
login on release; deployment is not part of this task. Phase 1-B remains in
progress; phase 2 and independent CH-0 acceptance are unchanged.

2026-10-05: phase 1-B row 2 is delivered. Writable legacy entitlement fields
and unused AI administration routes are retired; raw compatibility and both audit
ledgers remain. Mentor workspace and dashboard shortcut guards are corrected.
Validation: 1,634 Jest tests / 80 suites, 36 fixture checks, 25 API/data checks,
67 course exercises and 134 browser checks pass; screenshots inspected in both
themes. [Contract and evidence](features/entitlement-legacy-retirement.md).
CH-0 independent acceptance remains pending. Phase ordering is unchanged;
effort and commercial tables retain their existing dated planning baseline,
without a new forecast or pricing decision in this task.

2026-10-04: phase 1-B row 1 implementation is complete and locally validated:
307 documents / 39 collections, 36 fixture checks, 1,620 backend tests,
21 API journey checks, 114 browser checks and 67 course exercises pass.
CH-0 remains `EN COURS` pending independent acceptance (QA D-14).
[Evidence and execution prerequisites](features/ch0-fixture-completion.md).

2026-10-02: phase 1-B row 1 (CH-0) resumes with the eight missing fixture
collections and executable ownership/determinism checks. Implementation and
validation are tracked in [the CH-0 note](features/ch0-fixture-completion.md).
Second-person acceptance remains pending; phase ordering and estimates are unchanged.

2026-10-01: the authorized AP-01–AP-09 correction pass is completed and verified
(114/114 browser checks, 1,610 backend tests). It is tracked in phase 1-B,
supplemental row 16 and [the correction note](features/admin-portal-audit-corrections.md).
Phase 1-B remains in progress; phase order and the remaining 30–44 day estimate
are unchanged. Original administrator acceptance and CH-2/4/5 boundaries remain.

> **Source de vérité de l'avancement produit.** À mettre à jour à chaque commit
> qui termine ou démarre un chantier de ce document.

| ID | Phase | État | Dépend de | Charge | Dernière MAJ |
|---|---|---|---|---|---|
| **1-A** | Le socle livré | `LIVRÉ` | — | — | 2026-08-21 |
| **1-B** | L'inachevé, à fermer | `EN COURS` | 1-A | 25–38 d; dated forecast, see §5.1 | 2026-11-12 |
| **2** | Le socle de fabrication | `À FAIRE` | 1-B *(fixture recettée)* | 42–57 j | 2026-08-21 |
| **3** | L'ERP complet, sous filet | `À FAIRE` | 2 | 47–63 j | 2026-08-21 |
| **4-A** | Pédagogie & vie scolaire | `À FAIRE` | 3 | 20–28 j | 2026-08-21 |
| **4-B** | Infrastructure & industrialisation | `À FAIRE` | 2 *(contrat)*, 3 *(E2E)* | 71–80 j | 2026-08-21 |

**États autorisés** : `À FAIRE` · `EN COURS` · `BLOQUÉ (motif)` · `LIVRÉ` ·
`ABANDONNÉ (motif)`.

Historical programme baseline (2026-09-02): the following totals, completion
ratio and critical-path figures predate the 2026-10-23 1-B forecast. They are
retained for traceability; they are not an updated programme forecast.

**Total hors application mobile native** : **210 à 272 jours·développeur**, soit
**15,75 à 20,40 M XAF** au taux du §9. L'application mobile (25–35 j) fait l'objet
d'un chiffrage séparé, comme dans la v2.

**La phase 1-A est chiffrée depuis la v4** — non comme un devis, mais comme une
**valeur de reconstruction** : **204 à 284 j**, soit 15,3 à 21,3 M XAF (§9.2). Le
livré et le reste-à-faire sont donc **du même ordre de grandeur**. Le programme
est à **43–57 % de sa charge totale**, et non aux quatre cinquièmes que suggère
un décompte de modules livrés.

**Chemin critique** : `1-B → 2 → 3 → 4-A`, soit **139 à 192 jours**. La voie 4-B
se mène en parallèle de la phase 3 dès que le contrat de plateforme de la phase 2
est acquis, et CH-3, CH-7 et le chantier d'exploitation de la phase 2 sont eux
aussi parallélisables. **Ce sont des charges, pas des délais** : à deux
intervenants, le calendrier se resserre d'environ un tiers sans que l'effort
diminue.

**Si une seule chose peut être financée** : `1-B` puis la **matrice d'isolation
campus** de la phase 2. Un défaut d'isolation entre établissements est le seul
bug de ce projet capable de coûter le produit entier.

---

### Approved presentation work — 2026-12-09

`IMPLEMENTED — MERGED AND PUSHED, NOT RELEASED`: [Public entry redesign](features/public-entry-redesign.md),
B2 + B4 (no API, scope or entitlement change; B1 documentation only). Owns the visual
presentation of the ERP home, sign-in and activation pages and the portal landing;
the showcase contract of 2026-12-04 is unchanged. New frontend dependencies: `three`
(lazy, behind the gate), Inter and IBM Plex Sans Arabic (Fontsource, `font-display: optional`).
Open: mobile home total blocking time +280 ms against the previous page under CPU × 4
(owner trade-off), native-speaker review of the rewritten copy. The pre-existing dependency
advisories (three portal `cross-spawn`, seven backend) are patched on separate branches on
2026-12-10 — portal `fix/cross-spawn-advisories`, backend `fix/mongodb-driver-advisories`
(Mongoose 9 major upgrade, `CLAUDE.md` §8.1).

### Approved presentation work — 2026-12-04

`IMPLEMENTED — COMMITTED, NOT RELEASED`: [Institution showcase, role spaces and value delivered](INSTITUTION_SHOWCASE.md),
B1 + B2 (portal contract unchanged). Supersedes the 2026-09-18 product home for `/`.
ERP now has 21 namespaces across its 10 locales (`space`, `value` added).
Open: the pre-existing announcement edit-button accessibility defect that stopped the full
visual harness (fixed 2026-12-05, frontend `fix/announcement-edit-label`), seven new upstream dependency advisories that keep `audit:ci` red (patched
on `fix/dependency-advisories`, 2026-12-05: eight by then, gate green, no new exception), eleven
local `isGlobalRole` copies (feature note §14; replaced on `refactor/shared-is-global-role`), and translation review by native speakers.

### Approved presentation work — 2026-09-18

`IMPLEMENTED — RELEASE GATES BLOCKED`: [Product home and deployment branding](features/product-home-and-branding.md).
Owner-approved presentation/configuration work across B1/B2/B4; B3 reviewed with no
commercial brand surface. Existing dependency advisories and legacy ERP lint errors
remain open; see the feature note for evidence. This does not reorder phases or
close a QA work item. ERP now has 19 namespaces across its existing 10 locales; the
portal retains its existing 8 locales. Locale-reconciliation work remains open.

## §1 — Ce que la v3 change

Quatre déplacements séparent ce document de `ERP_2026_v2.pdf`. Aucun n'est
cosmétique : chacun change ce qu'on construit ensuite, et dans quel ordre.

### 1.1 Le produit n'est plus un dépôt, c'est quatre briques

La v2 décrivait un « ERP » au singulier avec une pile technique unique. La
réalité est quatre dépôts git autonomes, dont deux consomment l'API du premier.
Une fonctionnalité n'est pas livrée tant que chaque consommateur ne l'a pas
suivie — c'est la contrainte de conception n° 1 de `CLAUDE.md`, et elle
renchérit toute évolution de contrat d'API.

### 1.2 Les phases ne sont plus commerciales, elles sont factuelles

« Fondations / Croissance / Premium » décrivait une ambition. Les cinq phases de
la v3 décrivent un état mesuré : **1-A** ce qui tourne, **1-B** ce qui est
commencé et pas fini, puis **2**, **3** et **4** pour ce qui n'existe pas —
rangées de sorte que ce qui sert à construire la suite passe devant ce qui se
contente d'être vendu.

### 1.3 Ce qui est vendu n'est plus une phase, c'est un palier

C'est la correction structurelle de fond. La v2 vendait des **phases de
développement** : « Phase 1 seule », « Phase 1+2 », « Phase 1+2+3 ». Un client ne
peut pas observer une phase, et rien dans le code ne savait en appliquer une.

Le registre d'entitlement, lui, déclare **trois paliers** que la plateforme sait
réellement faire respecter, gate par gate, campus par campus :

| Palier | Clés | Composition |
|---|---|---|
| `free` | **15** | Le noyau de 9 clés + `result` `subject` `course` `level` `department` `parent` |
| `standard` | **22** | `free` + `finance` `exam` `document` `announcement` `academic-print` `mentor` `staff` |
| `premium` | **26** | `standard` + `public-portal` `gaet` `partner` `ai` |

Les deux grilles du §10 s'adossent à ces trois paliers. Les phases redeviennent
ce qu'elles doivent être : un **calendrier de production**, interne, que le
client n'a pas à connaître.

### 1.4 Deux chantiers structurants apparaissent, absents de la v2

La **qualité vérifiable** (`QA_TEST_STRATEGY.md`) et la **livraison sous
licence** (`FEATURE_DELIVERY_DESIGN.md`) ne sont pas des fonctionnalités : ce
sont les conditions pour que les suivantes soient construisibles et vendables. La
v2 les chiffrait à zéro parce qu'elle ne les voyait pas. Elles pèsent ensemble
**101 à 121 jours** dans ce document — près de la moitié de la charge restante.

---

## §2 — Les quatre briques

Toute ligne de ce document est étiquetée par les briques qu'elle touche. Une
ligne marquée `B1·B2` n'est terminée que lorsque les deux dépôts sont à jour :
les valeurs d'énumération, les chaînes de statut et les codes d'erreur ont le
backend pour **source unique de vérité**.

| # | Brique | Chemin | Pile · port | Rôle |
|---|---|---|---|---|
| **B1** | Backend ERP | `university/backend` | Node · Express · Mongoose — `:5000` | L'API et la source de vérité de chaque énumération, statut et code d'erreur |
| **B2** | Frontend ERP | `university/frontend` | React · Vite · MUI — `:5173` | Le back-office signé : dix portails, de l'admin au mentor |
| **B3** | AI-service | `university/ai-service` | Python · FastAPI · pgvector — `:8000` | RAG, embeddings, chat. Joignable uniquement à travers B1 |
| **B4** | Portail public | `~/Projects/partner` ⚠️ | Next.js 15 · next-intl — `:3000` | Préinscription, programmes, quiz, concours, liens courts partenaires |

⚠️ Le portail public **ne vit pas** sous `university/`. Son dossier s'appelle
`partner`, il siège à côté de projets sans rapport, et rien sur le disque ne le
relie aux trois autres.

**Les quatre briques ne sont pas également instrumentées**, et ce document doit
le porter : chaque phase suivante s'appuie sur cet état (mesuré le 2026-08-22).

| Brique | Volume | Tests | Intégration continue | Conteneur | Version déclarée |
|---|---|---|---|---|---|
| **B1** backend | 78 255 l. de code · 17 425 l. de test | **1 407** en 68 suites — **3 rouges, instables** (§4.3) | `backend.yml` | — | `1.0.0`, figée |
| **B2** frontend | 82 629 l. · 23 813 l. de traduction | **0** — aucun outil installé | `frontend.yml` | — | `0.0.0` |
| **B3** ai-service | 8 583 l. | 19 fichiers | `ci.yml` | `Dockerfile` + compose | `0.1.0` |
| **B4** portail | 3 989 l. | **0** — aucun outil installé | **aucune** | — | — |

**B4 est la seule brique sans aucune chaîne d'intégration** — et la seule exposée
à un public non authentifié. Aucune ligne de la v3 ne lui en donnait avant la
phase 3 ; la v4 corrige (phase 1-B, ligne 13).

---

## §3 — La chaîne des phases et sa règle d'ordonnancement

The diagram retains the 2026-09-02 effort baseline. Current 1-B remaining
effort is **25–38 person-days**; see §5.1. Phase dependencies remain authoritative.

```
  1-A ──▶ 1-B ──▶  2  ──▶  3  ──▶ 4-A
 livré   30–44 j  42–57 j  47–63 j  20–28 j
                     │                 
                     └──────▶ 4-B  (parallélisable dès le contrat acquis)
                              71–80 j
```

**La règle** : une ligne passe devant une autre si elle **réduit le coût ou le
risque** de celle-ci.

C'est pourquoi la matrice d'isolation campus précède le Mobile Money, et pourquoi
l'éclatement du registre de modules précède tout module nouveau : la première
rend le second démontrable, le troisième rend chaque module de phase 3 et 4
sensiblement moins cher à écrire.

**Trois inversions sont interdites**, chacune pour une raison mesurée :

1. **L'extracteur de snapshot avant le graphe de dépendances runtime.** Mongoose
   résout des modèles par nom à l'exécution. Le registre ne connaît pas ces
   arêtes, aucun test ne les épingle, et **l'une d'elles rend déjà le palier
   `free` non fonctionnel**. Bâtir l'extracteur d'abord, c'est industrialiser un
   défaut — et le faire *en silence*, puisque les validations passent.
2. **Les tests end-to-end avant que les parcours qu'ils figent soient stables.**
   Écrire les parcours canoniques avant la messagerie interne ou le Mobile Money,
   c'est les réécrire ensuite.
3. **L'agent d'exploration en premier.** C'est la tentation naturelle et c'est un
   transporteur écrit avant la chose à transporter : posé sur un frontend sans
   aucun test, il trouve de vrais défauts deux semaines, puis les noie sous les
   faux positifs et cesse d'être lu.

---

## §4 — Phase 1-A · Le socle livré

**État** : `LIVRÉ` · **Charge restante** : 0 j · **Portée** : les quatre briques

Ce que la v2 appelait « Phase 1 — Fondations, 26 modules, ~165 jours » est
dépassé sur presque tous les axes. **Trois chantiers majeurs livrés depuis n'y
figurent à aucun titre** : le module IA complet, l'entitlement commercial par
campus, et le système de suppression définitive.

Cette phase n'est délibérément **pas rechiffrée**. Le travail livré est un
acquis, pas une ligne de devis, et lui attribuer un nombre de jours rétrospectif
produirait un chiffre invérifiable.

### 4.1 Socle & sécurité

| Acquis | Briques | Ce que cela couvre |
|---|---|---|
| Isolation campus & RBAC 9 rôles | `B1·B2` | `buildCampusFilter()` fail-closed ; jamais de `campusId` issu du corps de requête pour un rôle scopé. Neuf rôles connectés, dont `PARTNER` et sa famille d'isolation **intra**-campus |
| Suppression douce harmonisée | `B1` | Trois conventions coexistantes (`status`, `isDeleted`, `deletedAt`), un helper qui dérive le filtre du modèle et **échoue** plutôt que de renvoyer un filtre vide |
| Suppression définitive — danger zone | `B1·B2` | Quatre contrôles obligatoires (ticket HMAC, phrase, mot de passe, motif), archive préalable, registre append-only, 15 entités, UI câblée sur les 15 |
| Entitlement commercial par campus | `B1·B2` | 26 clés, 32 montages, 7 crons, graphe de dépendances, gates dérivées du registre, trois états par module, pilotage depuis l'interface |

### 4.2 Académique

| Acquis | Briques | Ce que cela couvre |
|---|---|---|
| Scolarité complète | `B1·B2` | Campus, départements, niveaux, classes, matières, cours, étudiants, enseignants, parents, mentors, personnel — CRUD, archivage, filtres, pagination, import/export CSV |
| Résultats, transcripts, impression | `B1·B2` | Workflow Draft → Submitted → Published, barèmes, moyennes pondérées par coefficient, bulletins PDF verrouillés, signature parent, file d'impression persistée avec réclamation atomique |
| Examens SEMS | `B1·B2` | Banque de questions, sessions, inscriptions, passage en ligne, anti-triche nocturne, correction, appels, analytics sur worker, certificats à QR |
| GAET — génération d'emploi du temps | `B1·B2` | Machine à 7 états, worker sur fil isolé, service de conflits, reprise des zombies au démarrage, aperçu hebdomadaire |
| GED versionnée | `B1·B2` | Versions, publication, verrouillage, partage par lien signé, piste d'audit, QR d'authenticité, rétention hebdomadaire, corbeille |

### 4.3 Finance, communication, IA, public

| Acquis | Briques | Ce que cela couvre |
|---|---|---|
| Finance — frais, dépenses, recettes | `B1·B2` | Frais par étudiant, encaissements, ledger étudiant en libre-service, dépenses avec workflow d'approbation, recettes, balayage nocturne des impayés, tableau de bord campus |
| Notifications multi-canal | `B1·B2` | In-app, e-mail, gabarits, langue du destinataire depuis ses préférences, cron de reprise des envois externes toutes les 10 minutes |
| Module IA — chat, RAG, analytics narrés | `B1·B3·B2` | Passerelle inerte sans configuration, jeton S2S à courte durée, ingestion de la GED, recherche hybride RRF, chat SSE, budget consolidé et alerte à 80 %, métriques Prometheus, purge de rétention |
| Portail public & parrainage | `B4·B1` | Préinscription, programmes, quiz et classement, concours avec clôture mensuelle, liens courts `/r/{code}`, QR à la volée, anti-fraude unifiée, analytics QR contre lien |
| Thème clair / sombre & 10 locales | `B2·B4` | Fabrique de thème, jetons de statut comme source unique des surfaces, RTL, 10 locales × 18 espaces de noms |
| Test foundation — CH-0 & CH-1 | `B1` | 1,620 tests / 78 suites PASS on 2026-10-02. Deterministic fixture: two campuses, 307 documents, 39 collections, nine authenticated roles; 36 self-checks PASS. Historical 2026-08-22 instability remains documented in §15; this measured pass does not close CH-1 maintenance or independent CH-0 acceptance |
| Two harnesses outside Jest | `B1·B2` | Real API journey: 21/21 PASS; complete browser harness: 114/114 PASS on 2026-10-04 with a fresh SPA build and local Chrome. Covers campus, teacher, student, parent, mentor, staff and administrator surfaces. Canonical CH-4 remains a separate work item |

---

## §5 — Phase 1-B · L'inachevé, à fermer avant tout le reste

**Status**: `EN COURS` · **Remaining effort**: **25–38 person-days**
(2026-10-23; §5.1) · **Depends on**: 1-A.

C'est la phase la plus rentable du document, et la moins visible. Chaque ligne
est un travail déjà payé à 70–90 % **dont la valeur reste nulle tant que la
dernière fraction manque** : un canal WhatsApp qui n'enverra jamais rien en
production, un pipeline de préinscription qui ne crée aucun étudiant, une
migration d'entitlement jamais lancée sur la base réelle.

Les quatre premières lignes sont des **dépendances directes de la phase 2**.

The charge column below retains original work-item estimates, including delivered
work. Use §5.1 for current remaining effort; do not sum this column as a forecast.

| # | Chantier | Briques | Ce qui existe déjà | Ce qui manque | Charge | État |
|---|---|---|---|---|---|---|
| 1 | Deterministic fixture (CH-0) | `B1` | Reproducible seed, nine authenticated roles; eight supporting collections added with ownership checks; see [implementation note](features/ch0-fixture-completion.md) | Local validation complete; second-person acceptance pending. Fixture CI uses the existing disposable replica set; CH-2 database decision D-06 stays open until CH-2 starts | 2–3 j | `EN COURS` |
| 2 | Campus entitlement | `B1·B2` | Unified configuration; legacy schema paths and AI-only routes retired; raw legacy reads and both audit ledgers preserved; workspace/shortcut guards verified in both themes. [Delivery evidence](features/entitlement-legacy-retirement.md) | Complete: pre-retirement browser 126/126, final browser 134/134 and all applicable §12 checks pass | 1 j | `LIVRÉ` |
| 3 | Authentication hardening | `B1·B2` | All nine roles: 15-minute live access JWTs, rotating seven-day HttpOnly refresh sessions, current/all-device revocation and account-wide temporary lockout; existing activation, roles, campus/ownership guards and login rate limits retained | Backend and ERP consumer delivered; disposable MongoDB, browser and regression evidence in [the session note](features/auth-session-hardening.md). Legacy tokens require fresh login on deployment | 3–4 d | `LIVRÉ` |
| 4 | AI module — operational acceptance | `B1·B2·B3` | M0–M6 implemented; existing ERP chat/search/analytics/advisor screens; D2 benchmark completed on 2026-07-07, owner retained bge-m3 (1024d) | Deployed-target chat/search SLOs remain open; local browser QA and corrections completed on 2026-10-16. [Work and evidence](features/ai-operational-acceptance.md). Historical local timings are not target acceptance | 2–3 d | `EN COURS` |
| 5 | Online admission | `B1·B2·B4` | Seven-status pipeline and approved D-R24/D-R25 contract; dossier/private storage, atomic pending-student/commission/activation and synchronized ERP/candidate consumers implemented | Source/local acceptance complete: [final review](features/online-admission.md#case-registration-and-final-acceptance--2026-11-01) accepts the 2026-10-31 full automated checks and inspected 202/202 browser replay. ERP-ADM-001–005 are registered at revision 1 with exact saved-body checks, preserved existing cases/revisions and idempotent reimport. No manual verdict, deployment or historical conversion claimed | 3–4 d | `LIVRÉ` |
| 6 | Frais — reçus et échéancier | `B1·B2` | Reçu PDF rendu à la demande (`GET /finance/payments/:id/receipt`, langue de l'**étudiant**, pool Puppeteer partagé) ; cadence avant échéance J-7 / J-3 / Jour J sur son propre marqueur `remindersSent[]` ; les deux briques câblées, i18n × 10 | **Rien — les dix étapes du §12 sont tenues.** L'étape 10 a été jouée le 2026-09-02 et **écrite dans `npm run test:visual`** plutôt que passée à la main (précédent D-R7) : le harnais passe de 16 à **36 contrôles**, tous verts — deux thèmes par la *préférence* de l'utilisateur, `CAMPUS_MANAGER` + `STUDENT`, et les trois états d'entitlement dont `hidden`, refusé tant que le module porte des écritures et donc **vu** sur un campus vidé des siennes. Elle a trouvé un défaut que rien d'autre ne pouvait voir : le nom du reçu ne survivait pas au cross-origin (§9⑲ de la note), corrigé et fermé par un test vu rouge. 1 566 tests verts. Détail : `docs/architecture/features/fee-receipts-and-reminders.md` §9⑲ | 2–3 j | `LIVRÉ` |
| 7 | WhatsApp Business notifications | `B1·B2` | Approved localized templates, explicit consent, signed callbacks, scoped delivery log and all four event families; D-R11 monthly limits 500/2,000/5,000 | Source/local acceptance complete: [evidence and activation runbook](features/whatsapp-business.md#acceptance-replay--2026-11-01), 1,815 Jest tests, 48/48 WhatsApp journey, inspected 224/224 browser replay and ERP-WA-001–005 registered. Real Meta activation remains external under the owner-approved boundary | 2–3 j | `LIVRÉ` |
| 8 | Cross-module audit journal | `B1·B2` | Existing-ledger retention guards and shared storage/transactional writer implemented; inspected v1 scope includes approved financial/admission changes. [Contract and dated evidence](features/cross-module-audit.md) | Integrate production emitters and source eligibility preparation; implement campus-scoped consultation/export/settings and ERP consumer; retain all archived history. Full automated/browser/manual acceptance remains required | 3–4 d | `EN COURS` |
| 9 | Teacher HR files | `B1·B2` | Versioned GED and teacher-linked documents; unsafe business expiry field/index retired under row 14 | Dedicated HR category, expiry warnings instead of deletion, and position-change history. Do not reintroduce business TTL; existing databases need the row-14 migration before expiry metadata is introduced | 2–3 d | `À FAIRE` |
| 10 | Orientation & suivi scolaire | `B1·B2` | Détection précoce déjà calculée par les analytics d'examen et le service de résultats | Notes de suivi par élève, signalement explicite, recommandations d'orientation, restitution dans les portails parent et mentor | 2–3 j | `À FAIRE` |
| 11 | Catalogue de langues — **et sa réconciliation entre briques** | `B2·B4` | B2 : 10 locales × 18 espaces de noms, RTL fonctionnel, sélecteur et préférence utilisateur. B4 : **8 locales**, dont **le latin déjà livré et complet** (`partner/src/messages/la.json`, 288 lignes comme toutes les autres) | **Les deux catalogues divergent, et personne ne l'avait relevé** : 5 codes strictement communs, `zh-CN` sur B2 contre `zh` sur B4, `el` livré sur B4 et vendu nulle part, `es`/`ja`/`pt`/`ru` absents de B4. Manquent sur B2 : lingala, haoussa **et latin** (36 + 18 fichiers, ce dernier traduisible depuis B4) ; sur B4 : lingala et haoussa. Plus l'arbitrage du catalogue canonique et l'alignement des codes de locale entre les deux briques. **Traite l'écart 2 du §11** (D-R9) | 5–7 j | `À FAIRE` |
| 12 | Spreadsheet import/export | `B1·B2` | ExcelJS is installed; shared XLSX parsing/export/template services, student/teacher routes and ERP import/export dialogs exist | Verify existing coverage and complete remaining result/lead/finance spreadsheet paths and consumer acceptance. Row remains open; existing helpers do not establish full delivery | 1–2 d | `À FAIRE` |
| 13 | Public portal — CI and test foundation | `B4·B1` | Six Vitest suites / 39 cases, blocking root CI, patched dependencies, twelve backend antifraud cases and reusable loopback browser QA | Source/local acceptance complete: 1,708 Jest, 18 portal browser, 174 ERP browser and 67 course checks pass. [Evidence and exceptions](features/public-portal-test-foundation.md). First hosted CI run awaits an authorized push | 2–3 d | `LIVRÉ` |
| 14 | GED — business-document TTL retirement | `B1` | Unused expiry field and business TTL retired; explicit installed-index migration; existing danger-zone teardown retained | Source/local acceptance complete: 1,696 Jest, 12 real-TTL/CLI and 174 browser checks pass. [Scope and rollout](features/ged-expiry-safety.md). Existing databases require migration on release; general DTO assignment remains a separate defect | 1–2 d | `LIVRÉ` |
| 15 | Quotas dérivés du palier | `B1·B2` | `Campus.quotas` réellement appliqué par `canAddStudent` / `canAddTeacher` / `canAddClass` / `canAddDocumentStorage` | **La grille du §10 vend au-dessus de ce que le code applique** : elle facture « par campus de **2 000 élèves** » et « hébergement **≤ 20 Go** » quand `DEFAULT_QUOTAS` vaut **1 000 élèves et 5 Go** — le 1 001ᵉ élève et le 5,1ᵉ Go sont refusés à un client qui a payé pour le double et le quadruple. Les quotas sont aujourd'hui une dérogation par campus, jamais une propriété du palier : les dériver de `PLAN_PRESETS`, ou aligner la grille (D-R10) | 1–2 j | `À FAIRE` |
| 16 | Administrator audit corrections AP-01–AP-09 | `B1·B2` | Campus context, result closure, account creation, optional dates, document reasons and null-plan label corrected | None within AP-01–AP-09: 114/114 browser checks and 1,610 backend tests pass; see [correction note](features/admin-portal-audit-corrections.md) for retained acceptance boundaries | Bounded corrective work; not re-estimated | `DELIVERED` |

Presentation follow-up (2026-09-18): the owner approved the
[product home and deployment branding](features/product-home-and-branding.md)
refinement is implemented (90/90 browser checks, 73 backend suites passed). Release
validation remains blocked by existing dependency advisories and legacy ERP lint
errors; see the feature note. Existing phase work and estimates are unchanged.

**Historical 1-B baseline: 30–44 days (2026-09-02).** This superseded estimate
followed row 6 delivery; it is preserved in the revision history and §9 cost tables.

### 5.1 — Remaining-effort forecast — 2026-10-23

**Estimate: 25–38 person-days; planning allowance: 36 person-days.** This is an
engineering forecast from repository inspection and the dated delivery evidence,
not measured implementation time or a delivery-date commitment. Confidence is
moderate: several work items still need a frozen product contract.

| Row | Remaining work | Person-days | Basis and condition |
|---|---|---|---|
| 1 | Independent CH-0 acceptance | 0.5–1 | Another person reviews original/expanded fixture volumes, runs the self-check and signs acceptance under QA D-14; implementation is complete |
| 4 | AI target acceptance | 1–2 | Run and analyse the prepared real-provider protocol once a target, representative data and an approved workload exist; assumes no major SLO failure |
| 5 | Online admission | 5–7 | Complete B1/B2/B4 dossier, private files, atomic student/status/commission creation, activation and notification delivery; lower end for manager-only files, upper end for candidate access/configuration within OA-1–OA-3 alternatives |
| 7 | WhatsApp Business | 3–4 | Approved-template integration, explicit consent, delivery webhook, four business events and implementation of the selected D-R11 commercial policy |
| 8 | Cross-module audit | 4–6 | Shared append-only mutation events, post-publication emitters, campus-scoped export and configurable retention; this is broader than reusing existing document logs |
| 9 | Teacher HR files | 2–3 | Reuse GED/teacher references; add HR classification, expiry alerts and position history without business TTL |
| 10 | Guidance and student follow-up | 2–3 | Persist notes, flags and recommendations; expose permitted views to parent/mentor roles |
| 11 | Locale reconciliation | 5–7 | Catalogue decision D-R9, missing translations, locale-code alignment, both consumers and RTL/locale acceptance; assumes timely competent language review |
| 12 | Spreadsheet completion | 1–2 | Reuse actual ExcelJS services and existing student/teacher/UI paths; audit remaining result/lead/finance coverage, complete it and validate XLSX round trips |
| 15 | Tier-derived quotas | 1–2 | D-R10 decision and approved capacity values, override/migration compatibility, effective quota checks and ERP presentation |
| — | Phase closure and release handover | 0.5–1 | Consolidate remaining acceptance evidence and release prerequisites, including row-13 hosted CI and row-14 installed-index migration; execution still needs its own authorization |
| **Total** | **Remaining implementation and acceptance effort** | **25–38** | **Delivered rows 2, 3, 6, 13, 14 and 16 add zero feature-development days** |

The sum includes the full CLAUDE.md §12 workflow within each feature: design,
all affected consumers/environment wiring, eleven registries, localized text,
fixtures where required, meaningful tests, ordered audits, full applicable checks,
browser QA and manual-case updates. Closure time does not repeat those checks.
The CH-0 allowance belongs to an independent reviewer, not self-signoff by the implementer.

The midpoint is 31.5 person-days; adding 15% gives 36.225, rounded to a
**36-person-day planning allowance**. Applying that reserve to both range endpoints
gives approximately **29–44 person-days**. This is one contingency allowance for
ordinary findings/rework, not an additional feature or a second QA budget.

At one full-time contributor, 36 working days correspond to just over seven
five-day working weeks, assuming the independent reviewer and external inputs
are available when needed. Calendar waiting time is excluded: OA-1–OA-3, D-R9,
D-R10 and D-R11 answers; Meta account/template readiness; competent translation
review; CH-0 reviewer availability; and AI infrastructure/provider availability.
The dated Meta lead-time assumption in §9.5 is not a newly verified schedule.
Major AI performance remediation, additional scope and building target hosting
require a revised estimate. This forecast authorizes none of those decisions or executions.

Readiness checks on 2026-10-23: clean backend `main` at `2851e74`; reviewed §0,
§3, phase rows and §14, the admission/CH-0/AI acceptance notes and actual shared
spreadsheet services, routes and ERP dialogs. `package.json` declares ExcelJS;
the old row-12 assertion that no spreadsheet dependency exists was incorrect.
WhatsApp currently emits free-form text, and tier presets currently define feature
sets rather than capacity values. These are source observations; no application
or browser suites were rerun, and no delivery status was promoted.

Manual QA impact: this planning-only update changes no product behaviour or case
steps, so no Workbench case needs adding, revision or archival. Future feature
delivery includes the case updates required by the Workbench integration protocol.

---

## §6 — Phase 2 · Le socle de fabrication

**État** : `À FAIRE` · **Charge** : **42–57 j** · **Dépend de** : 1-B (fixture recettée)

Aucune ligne de cette phase n'est vendable en démonstration, et c'est la seule
qui rende les deux suivantes finançables. Elle répond à trois questions
auxquelles le projet ne sait aujourd'hui **pas** répondre :

- *La frontière entre établissements tient-elle ?*
- *Quelle version un client exécute-t-il ?*
- *Combien coûte l'ajout du prochain module ?*

| # | Chantier | Briques | Contenu | Pourquoi ici et pas plus tard | Charge | État |
|---|---|---|---|---|---|---|
| 1 | Matrice API — auth · rôle · isolation (CH-2) | `B1` | 547 routes × 9 rôles = 180 contextes, cinq familles de cas, table de routes **générée** et non écrite à la main, exécution en secondes, bloquante en intégration continue | Meilleur rapport risque évité sur effort de tout le document. La table de routes qu'elle produit alimente ensuite les tests de composant, la documentation d'API et le scan de sécurité — trois chantiers pour le prix d'un | 5–10 j | `À FAIRE` |
| 2 | Contrat de plateforme | `B1·B2` | Étiquettes git, version produit réelle, déclaration des zones libres et du tronc, règle de lint refusant un import hors surface publique | **388 commits sur les quatre briques, zéro étiquette, `package.json` figé à `1.0.0` côté backend et `0.0.0` côté frontend** : rien ne nomme aujourd'hui la version d'une installation. Toute la mécanique de livraison en dépend, et un correctif de sécurité ne sait pas à qui il s'applique | 4 j | `À FAIRE` |
| 3 | Éclatement du registre + graphe runtime | `B1·B2` | Chaque module déclare son entrée, ses montages, ses crons, ses modèles et ses dépendances dans son propre dossier ; agrégateur à échec bruyant ; déclaration des arêtes que Mongoose résout par nom | Le graphe déclaré est **incomplet** : deux arêtes non déclarées rendent déjà le palier `free` non fonctionnel, en silence. Et tant que le registre est un fichier du tronc, chaque module nouveau — donc chaque ligne des phases 3 et 4 — coûte la modification de six listes centrales | 7 j | `À FAIRE` |
| 4 | Exploitation — sauvegardes, reprise, supervision | `B1·B2·B3·B4` | Sauvegarde MongoDB quotidienne automatisée avec rétention 30 j et **restauration testée** ; procédure de bascule documentée (RPO < 24 h, RTO < 4 h) ; supervision de disponibilité ; conteneurisation des trois briques qui en sont dépourvues ; chaîne d'intégration et de déploiement complète | **C'est un engagement contractuel déjà vendu** dans le prix SaaS mensuel — SLA 99,5 %/mois — et un prérequis de la licence on-premise. **Trois briques sur quatre ont une chaîne d'intégration** (`backend.yml`, `frontend.yml`, `ci.yml`) — le portail public n'en a aucune (fermé en phase 1-B, ligne 13). Restent entiers : **aucun script de sauvegarde**, aucune restauration jamais testée, aucune supervision, et un conteneur qui n'existe que pour la brique IA. **Traite l'écart 5 du §11** (D-R1) | 8–12 j | `À FAIRE` |
| 5 | Documentation d'API | `B1` | Spécification OpenAPI **dérivée** de la table de routes produite par CH-2, publiée et vérifiée en intégration continue | La v2 vend « architecture REST documentée » et « intégration externe possible » ; **aucune spécification exploitable par une machine n'existe**. Le seul contrat écrit — `partner/docs/api-contract.md`, la surface `/api/public/*`, vérifiée de bout en bout le 2026-06-07 — vit **dans la brique cliente** : il dérive en silence dès que B1 bouge, et ne couvre que 1 % des routes. Il sert d'amorce et de modèle de rédaction, pas de socle. Dérivée de CH-2, la spécification coûte une fraction de ce qu'elle coûterait écrite à la main — d'où sa place juste après. **Traite l'écart 6 du §11** | 3–4 j | `À FAIRE` |
| 6 | Tests de composant frontend (CH-3) | `B2` | Vitest, Testing Library, interception réseau ; priorité aux schémas de validation, aux garde-fous de rôle et aux écrans de suppression | **265 fichiers de composants, zéro test, aucun outil installé** : le plus grand angle mort du projet. Chaque fonctionnalité des phases 3 et 4 ajoute des écrans à un ensemble non couvert | 10–15 j | `À FAIRE` |
| 7 | Revue d'architecture — passage à l'échelle (CH-7) | `B1` | Les 7 crons ne survivent pas à une réplication horizontale ; le limiteur de débit n'est partagé entre instances que si Redis est configuré ; instruction des points de contention | Parallélisable dès aujourd'hui, et **aucun agent ni aucun test ne trouvera ces défauts** : ils ne se manifestent qu'au second processus. Les corriger après avoir doublé le nombre de crons coûte davantage | 5 j | `À FAIRE` |

**Total Phase 2 : 42–57 j**

---

## §7 — Phase 3 · L'ERP complet, sous filet

**État** : `À FAIRE` · **Charge** : **47–63 j** · **Dépend de** : 2

C'est la phase que le marché juge. Elle ferme les huit fonctionnalités que la v2
annonce en « Croissance » et qui n'existent à aucun degré — Mobile Money en tête,
qui figure pourtant en page 2 comme argument différenciant.

**L'ordre interne compte** : les fonctionnalités d'abord, le filet ensuite, pour
que les parcours end-to-end figent une surface stable plutôt que d'être réécrits
à chaque ajout.

### 7.1 Voie 1 · Les huit manques métier

| # | Fonctionnalité | Briques | Contenu | Charge | État |
|---|---|---|---|---|---|
| 1 | Mobile Money MTN & Orange | `B1·B2` | Intégration des deux API camerounaises, réconciliation automatique, détection d'anomalies, alertes de fraude. Aujourd'hui « Mobile Money » n'est qu'une **valeur d'énumération** sur le mode de paiement : aucun appel réseau, aucun rapprochement. **Traite l'écart 1 du §11** | 6–8 j | `À FAIRE` |
| 2 | Rapprochement manuel des paiements | `B1·B2` | Validation par un administrateur quand le rappel opérateur échoue — cas fréquent sur ces API. Journal horodaté, justificatif PDF | 1–2 j | `À FAIRE` |
| 3 | Messagerie interne | `B1·B2` | Fil sécurisé directeur ↔ enseignant ↔ parent ↔ étudiant, pièces jointes, accusé de lecture. Le module de notifications est **unidirectionnel** : il n'existe aujourd'hui aucune notion de conversation | 4–6 j | `À FAIRE` |
| 4 | Carnet de correspondance numérique | `B1·B2` | Remplace le carnet papier, signature numérique du parent, historique, rappels automatiques | 3–4 j | `À FAIRE` |
| 5 | Bourses et aides financières | `B1·B2` | Enregistrement des bourses d'État et privées, déduction automatique sur les frais dus, historique par étudiant | 2–3 j | `À FAIRE` |
| 6 | Congés & absences du personnel | `B1·B2` | Demande en ligne, validation directeur, solde, suggestion de remplacement si un cours est planifié, liaison à l'emploi du temps | 4–6 j | `À FAIRE` |
| 7 | Paie des enseignants | `B1·B2` | Calcul sur les heures livrées, bulletin PDF, intégration des présences et du contrat. **`TeacherSchedule` n'est pas un modèle libre** : 17 fichiers le référencent — GAET l'écrit à la publication (`syncTeacherSchedule`), `teacher.service` en maintient le miroir, les sessions d'examen s'y répercutent par référence, et le portail personnel le liste. Ce qui manque n'est pas le modèle mais **l'agrégation d'heures livrées** au-dessus : la paie s'y branche en lecture et n'en devient pas propriétaire | 4–5 j | `À FAIRE` |
| 8 | Rapports officiels d'inspection | `B1·B2` | Génération des états statistiques exigés par la tutelle : effectifs, résultats, présences, enseignants. Le dépôt n'en contient aujourd'hui qu'une **mention**, dans un gabarit de bulletin | 3–4 j | `À FAIRE` |

### 7.2 Voie 2 · Le filet, une fois la surface stable

| # | Chantier | Briques | Contenu | Charge | État |
|---|---|---|---|---|---|
| 9 | End-to-end déterministe (CH-4) | `B1·B2·B4` | 30 à 60 parcours canoniques sous Playwright, captures de référence, bloquant en intégration continue. **Précédent acquis** : `test:visual` prouve déjà qu'on sait servir la SPA buildée et la piloter sans tête sur la fixture, et a payé deux pièges de mesure — le tiroir est un rail à groupes repliés, et `AppShell` persiste leur état, ce qui rendait un comptage aléatoire d'un run à l'autre. Reste l'écart d'échelle : 16 contrôles sur 2 portails contre 30–60 parcours sur 4 briques avec captures de référence | 10–15 j | `À FAIRE` |
| 10 | Charge · performance · sécurité · accessibilité (CH-6) | `B1·B2·B3·B4` | Quatre disciplines, quatre outils dédiés : plan de charge, budgets de performance, scan de sécurité alimenté par la table de routes, audit d'accessibilité | 10 j | `À FAIRE` |

**Total Phase 3 : 47–63 j**

---

## §8 — Phase 4 · Premium & autonomie commerciale

**État** : `À FAIRE` · **Charge** : **91–108 j** · **Deux voies parallélisables**

La dernière phase n'est pas un fourre-tout : c'est ce qui ne peut honnêtement
être construit qu'après. La voie A suppose une plateforme dont les parcours ne
régressent plus ; la voie B suppose un contrat de plateforme versionné et un
registre éclaté, sans lesquels **chaque installation client modifierait le tronc
et se déclasserait elle-même**.

### 8.1 Voie A · Pédagogie & vie scolaire — 20–28 j

| # | Fonctionnalité | Briques | Contenu | Charge | État |
|---|---|---|---|---|---|
| 1 | Bibliothèque numérique | `B1·B2` | Dépôt de cours PDF et vidéo par l'enseignant, accès structuré par classe. Un dépôt pédagogique organisé, pas une plateforme de cours en ligne | 4–5 j | `À FAIRE` |
| 2 | Devoirs & rendu en ligne | `B1·B2` | Publication avec échéance, soumission de fichier par l'étudiant, note reversée dans le module de résultats | 5–7 j | `À FAIRE` |
| 3 | Suivi des compétences | `B1·B2` | Progression par compétence, visualisation en radar par étudiant, adapté aux programmes par approche compétences | 5–7 j | `À FAIRE` |
| 4 | Sanctions & discipline | `B1·B2` | Incidents, sanctions, avertissements, notification automatique du parent, historique par élève | 2–3 j | `À FAIRE` |
| 5 | Calendrier d'événements & galerie | `B1·B2` | Réunions de parents, sorties, cérémonies ; galerie par événement, parents notifiés | 2–3 j | `À FAIRE` |
| 6 | Module alumni | `B1·B2·B4` | Suivi des anciens, répertoire, statistiques d'insertion. Base d'un réseau et d'un canal marketing | 2–3 j | `À FAIRE` |

### 8.2 Voie B · Infrastructure & industrialisation — 71–80 j

| # | Chantier | Briques | Contenu | Charge | État |
|---|---|---|---|---|---|
| 7 | Mode hors-ligne | `B2` | Application installable, fonctionnement sans réseau, synchronisation différée. **Aucun outillage n'est installé sur B2** — ni manifeste, ni agent de service. **B4 porte déjà les trois** (`public/sw.js`, `src/app/manifest.ts`, `ServiceWorkerRegistration.tsx`) : c'est un précédent à reprendre, et un passif à traiter au passage — un agent de service en production sur le portail public est un cache qu'il faut savoir invalider, et personne ne l'a jamais eu à faire | 6–9 j | `À FAIRE` |
| 8 | Tableau de bord éditeur | `B1·B2` | Vue cross-campus : revenu récurrent, campus actifs, usage par module — les compteurs existent déjà dans le registre d'entitlement — alertes de santé serveur | 4–5 j | `À FAIRE` |
| 9 | Agent d'exploration (CH-5) | `B1·B2` | Parcours nocturne des 180 contextes avec jugement de rendu, **jamais bloquant**, alimente les parcours E2E en spécifications. Un cinquième du dispositif de test, et le dernier | 10–15 j | `À FAIRE` |
| 10 | Licence & vérification | `B1` | Paire de clés **asymétrique** — toute la cryptographie du dépôt est aujourd'hui symétrique — émetteur hors ligne, vérificateur embarqué, lecture des quotas. La licence s'applique à l'installation, **jamais à l'exécution** : une licence illisible n'éteint pas l'ERP d'une université | 4 j | `À FAIRE` |
| 11 | Extracteur de snapshot | `B1·B2` | Taille un build par palier sur deux briques, élague les dépendances, pré-calcule les verrous, produit un manifeste signé. Le même outil sert dans les deux sens : tailler un palier et empaqueter un module | 10 j | `À FAIRE` |
| 12 | ABI de plugin | `B1·B2` | Six listes rendues contributives : montage des routeurs, crons, modèles, suppression définitive, navigation frontend, espaces de noms i18n. Test d'acceptation mécanique : retirer puis réinstaller un module doit rendre un arbre **identique au bit près** | 13 j | `À FAIRE` |
| 13 | Runner client & porte d'installation | `B1·B2` | Diagnostic, essai à blanc, **reconstruction du frontend chez le client** — l'étape qu'on oublie et qui fait échouer le reste — migrations expand-only réversibles, double journal d'audit. Le vendeur ne détient aucun accès : tout fonctionne hors ligne | 12 j | `À FAIRE` |
| 14 | Catalogue & bords | `B1·B2` | Écran de catalogue, badges calculés, historique, désinstallation, double écriture i18n, navigation contributive sur les dix portails | 8 j | `À FAIRE` |
| 15 | Canal de correctifs de sécurité | `B1` | Delta de tronc signé, vérification d'empreinte, porte allégée, diffusion à toute la flotte. **Gratuit et prioritaire** : un modèle qui monnaie ses correctifs de sécurité ne survit pas au premier incident public | 4 j | `À FAIRE` |

### 8.3 Hors phase — application mobile native

**25 à 35 j, chiffrage séparé.** Parents et étudiants, notifications poussées,
deux magasins d'applications. Comme dans la v2, elle n'entre pas dans le total :
son périmètre dépend d'arbitrages de publication qui ne sont pas rendus.

---

## §9 — Coûts : production, reconstruction, exploitation

> **Refait en v4.** La v3 ne portait qu'un tableau : la charge restante,
> multipliée par un taux journalier hérité. Il manquait trois choses sans
> lesquelles aucune décision commerciale n'est prenable — **ce que vaut le code
> déjà livré**, **ce que coûte de le faire tourner**, et **à partir de combien de
> campus l'ensemble se rembourse**. Le §10 vend un abonnement mensuel avec un
> engagement de service ; jusqu'ici, rien en face ne portait un coût.

### 9.1 Le taux, la devise, et ce qu'ils portent

| Paramètre | Valeur | Source |
|---|---|---|
| Taux journalier | **75 000 XAF** / jour·développeur senior | Repris de la v2, jamais recalculé (D-R6) |
| Parité euro | **1 € = 655,957 XAF** | Parité fixe du franc CFA — non révisable |
| Parité dollar | **≈ 610 XAF** *(hypothèse)* | Taux flottant — **à re-vérifier avant tout engagement** |
| TVA | **19,25 %** (Cameroun) | Tous les prix de ce document sont **hors taxes** |

Au taux retenu, un jour·développeur vaut **114 €**. C'est le multiplicateur de
tout ce qui suit : il porte à lui seul une trentaine de millions de francs, et il
n'a jamais été discuté. Sa sensibilité est donnée en §9.7.

**Ce que le taux inclut** : la production, sa recette et sa documentation.
**Ce qu'il n'inclut pas** : l'exploitation (§9.4), la vente, le support de niveau
2 et 3, et les coûts non salariaux de la production elle-même (§9.5).

### 9.2 Phase 1-A — valeur de reconstruction

La v3 refusait de chiffrer le livré, au motif qu'un nombre rétrospectif serait
invérifiable. Le motif est juste **pour un devis** ; il ne l'est pas pour les
trois usages où le porteur a besoin du chiffre : **valoriser l'actif**, **fixer
un prix plancher de licence** (le §10.2 vend une licence perpétuelle de 3 à
11,5 M XAF sans savoir ce que le code a coûté), et **répondre à une diligence**.

La v4 le chiffre donc — comme une **valeur de reconstruction au taux du marché** :
ce qu'il en coûterait de faire rebâtir l'existant, à périmètre égal, par une
équipe qui ne l'a pas écrit. Trois ancres indépendantes ont été posées ; elles ne
concordent pas, et **c'est le désaccord qui dit laquelle retenir**.

| Ancre | Méthode | Résultat | Verdict |
|---|---|---|---|
| **A — calendrier** | 2026-01-14 → 2026-08-22 sur les quatre dépôts, 388 commits, 7,3 mois | ~152 j à une personne à plein temps (21 j ouvrés/mois) | **Plancher.** Mesure une capacité, pas un périmètre : elle serait identique si la moitié du code n'existait pas |
| **B — volume** | 190 881 lignes de code livrées (78 255 B1 + 17 425 tests B1 + 82 629 B2 + 8 583 B3 + 3 989 B4) + 23 813 lignes de traduction, à 200–400 lignes/jour | **477 – 954 j** | **Écartée.** La norme intègre des frais d'organisation que ce projet ne porte pas, et 10 locales × 18 espaces gonflent le décompte sans effort proportionnel |
| **C — comparables** | Chaque bloc livré chiffré **au taux que la v3 applique déjà à un travail équivalent** (une fonctionnalité métier sur socle existant : 3–5 j ; un chantier structurant : 7–13 j) | **204 – 284 j** | **Retenue.** Seule méthode homogène avec le reste du document : le livré et le restant sont chiffrés à la même règle |

**Détail de l'ancre C** — le découpage suit le §4, bloc pour bloc :

| Bloc livré | Briques | j |
|---|---|---|
| Socle & sécurité — isolation campus, RBAC 9 rôles, authentification, activation par jeton, suppression douce dérivée, danger zone 15 entités + UI | `B1·B2` | 25–35 |
| Entitlement commercial par campus — 26 clés, 32 montages, 7 crons, graphe, gates, trois états, pilotage, i18n, 2 harnais | `B1·B2` | 18–25 |
| Académique — 11 domaines CRUD complets, archivage, filtres, pagination, import/export CSV | `B1·B2` | 22–33 |
| Résultats, transcripts, impression — workflow 3 états, barèmes, moyennes pondérées, PDF verrouillés, file d'impression à réclamation atomique | `B1·B2` | 12–16 |
| Examens SEMS — banque, sessions, passage en ligne, anti-triche, correction, appels, analytics sur worker, certificats à QR | `B1·B2` | 15–20 |
| GAET — 7 états, worker isolé, service de conflits, reprise des zombies | `B1·B2` | 12–16 |
| GED versionnée — versions, publication, verrouillage, partage signé, audit, QR, rétention, corbeille | `B1·B2` | 12–16 |
| Finance — frais, encaissements, dépenses à approbation, recettes, ledger étudiant, cron impayés, tableau de bord | `B1·B2` | 10–14 |
| Notifications multi-canal — 3 canaux, gabarits, langue du destinataire, cron de reprise | `B1·B2` | 6–9 |
| Module IA M0→M6 — brique Python complète, module Node, entitlement IA, RAG hybride, chat SSE, observabilité, budget | `B1·B3·B2` | 25–35 |
| Portail public & parrainage — brique Next.js entière, backend public, quiz, concours, liens courts, anti-fraude | `B4·B1` | 15–20 |
| Thème clair/sombre & 10 locales × 18 espaces — 23 813 lignes de traduction | `B2·B4` | 10–14 |
| Socle de test CH-0 & CH-1 — 68 suites, fixture déterministe, 2 harnais hors Jest | `B1` | 12–16 |
| Migration monolithe → modulaire — 22 modules, 26 shims résorbés | `B1` | 10–15 |
| **Total phase 1-A** | | **204–284 j** |

**Valeur de reconstruction : 15,30 – 21,30 M XAF** (23 300 – 32 500 €).

**Ce que ce chiffre est, et n'est pas.** C'est une valeur de **remplacement** au
taux du marché. Ce n'est **ni** un coût historique — le livré n'a pas été produit
à ce rythme ni dans ces conditions —, **ni** une valeur comptable, **ni** un
devis opposable. Il se cite pour fixer un plancher de licence, valoriser l'actif
ou instruire une diligence ; il ne se facture pas.

**Le résultat qui compte** : l'ancre C place le livré à **204–284 j** et le
restant à **210–272 j**. Les deux sont **du même ordre**. Compter les modules
donne l'impression d'un produit aux quatre cinquièmes fait ; compter la charge
le place à **43–57 %**. Les deux tiers du restant ne sont d'ailleurs pas des
fonctionnalités (§9.3) — ce que la v2 chiffrait à zéro.

### 9.3 Charge et coût de production restants

Historical 2026-09-02 programme/cost baseline. The current 1-B effort forecast is
in §5.1; this request does not re-estimate later phases or revise commercial prices.
The following table and §9.7 sensitivity table are not current remaining-cost forecasts.

| Phase | Nature | Charge | Cumul | Coût |
|---|---|---|---|---|
| **1-A** | Acquis — **valeur de reconstruction**, §9.2 | *(204–284 j)* | — | *(15,30–21,30 M XAF)* |
| **1-B** | Quinze chantiers, dont un livré | 30–44 j | 30–44 j | 2,25–3,30 M XAF |
| **2** | Vérifiabilité, versionnage, exploitation | 42–57 j | 72–101 j | 3,15–4,28 M XAF |
| **3** | Huit manques métier + non-régression | 47–63 j | 119–164 j | 3,53–4,73 M XAF |
| **4** | Pédagogie + industrialisation | 91–108 j | 210–272 j | 6,83–8,10 M XAF |
| | **Total restant, hors mobile** | **210–272 j** | | **15,75–20,40 M XAF** |
| *hors total* | Application mobile native | 25–35 j | | 1,88–2,63 M XAF |
| | **Programme complet — 1-A incluse** | **414–556 j** | | **31,05–41,70 M XAF** |

**Répartition par nature de travail** — utile pour arbitrer ce qui est
externalisable :

| Nature | Charge | Part |
|---|---|---|
| Fonctionnalités métier vendables | 57–80 j | ~28 % |
| Dispositif de test (**CH-2 à CH-7**) | 50–70 j | ~25 % |
| Machinerie de livraison sous licence | 51 j | ~21 % |
| Fermeture de l'inachevé (1-B) | 30–44 j | ~15 % |
| Exploitation, contrat, registre, documentation | 22–27 j | ~10 % |

Les cinq natures recomposent **exactement** le total (210–272 j) : aucune ligne
n'est comptée deux fois ni oubliée. *La v3 intitulait la deuxième nature « CH-2 à
CH-6 » tout en y comptant les 5 jours de CH-7, qui n'apparaissaient dans aucune
autre — l'intitulé est corrigé, pas le chiffre.* **Deux tiers de la charge
restante ne sont pas des fonctionnalités** : c'est le constat central de cette
feuille de route.

### 9.4 Coût de revient d'exploitation — ce que le §10 n'avait pas

Le §10 vend un abonnement mensuel adossé à un engagement de service (99,5 %/mois,
stockage inclus, support L1 < 4 h) sans qu'aucune charge lui réponde. Une grille
de prix sans coût de revient n'est pas une grille.

Les coûts ci-dessous sont calculés sur **l'unité vendue** — un campus de 2 000
élèves — et non sur le quota que le code applique aujourd'hui (1 000 élèves,
5 Go). C'est délibéré : la grille se tarife sur ce qu'elle promet. Si D-R10 est
tranchée en alignant la grille sur le code plutôt que l'inverse, **les coûts
marginaux de ce tableau baissent à peu près de moitié, et les marges montent**.

> **Statut des chiffres de cette section.** Ce sont des **hypothèses de tarifs
> publics, en ordre de grandeur**, posées pour rendre l'arithmétique vérifiable —
> pas des relevés. Chaque ligne est à confirmer auprès du fournisseur avant tout
> engagement, exactement comme le §15 l'exige des mesures de code. **L'important
> ici n'est pas le montant, c'est la structure** : un socle fixe, un coût
> marginal par campus, et un poste qui domine tous les autres.

**Socle de plateforme** — fixe, indépendant du nombre de campus :

| Poste | Hypothèse | XAF / mois |
|---|---|---|
| MongoDB en jeu de réplicas géré (3 nœuds, 10 Go) | ~57 $ | 34 800 |
| VPS applicatif Node (2 vCPU / 4 Go) | ~20 € | 13 100 |
| Frontend statique + portail Next.js | ~20 $ | 12 200 |
| Conteneur ai-service (4 Go) | ~25 € | 16 400 |
| Postgres + pgvector, résidence UE (D4) | ~19 $ | 11 600 |
| Sauvegardes externalisées + supervision | ~15 $ | 9 200 |
| Domaine + certificats | ~2 $ | 1 200 |
| **Total socle** | | **≈ 98 500** |

**Coût marginal par campus** (2 000 élèves), par palier :

| Poste | Essentiel | Standard | Premium |
|---|---|---|---|
| Stockage documentaire + diffusion | 1 200 | 3 500 | 5 000 |
| E-mails transactionnels (~10 000/mois) | 900 | 900 | 900 |
| Jetons LLM au plafond du budget *(200 k / 1 M / 5 M)* | — | — | 20 100 |
| Support L1 < 4 h — 1 agent chargé pour 20 campus | 20 000 | 20 000 | 20 000 |
| **Sous-total hors WhatsApp** | **22 100** | **24 400** | **46 000** |
| **WhatsApp Business** — gabarits utilitaires hors fenêtre 24 h, 3 messages/élève/mois | **73 200 – 146 400** | **73 200 – 146 400** | **73 200 – 146 400** |
| **Total avec WhatsApp actif** | **95 300 – 168 500** | **97 600 – 170 800** | **119 200 – 192 400** |

**Le poste WhatsApp est le résultat de cette section**, et il n'apparaissait nulle
part. Meta facture au message dès qu'on sort de la fenêtre de 24 heures — donc
pour la quasi-totalité des envois d'un ERP, comme la ligne 7 de la phase 1-B le
dit déjà. Or **`notification` est une clé du noyau, présente dans `free`** : le
canal est vendu **dès l'Essentiel**. À trois messages par élève et par mois — une
hypothèse basse pour des absences, des notes publiées et des échéances de frais —
il consomme **38 à 75 % du prix de l'Essentiel à lui seul**. Trois issues, aucune
gratuite : le mettre sous quota, le remonter au Standard, ou le facturer au
message en sus. C'est un arbitrage porteur (D-R11), pas un détail de mise en
œuvre.

**Marge de contribution par campus et par mois** *(WhatsApp compté au bas de la
fourchette)* :

| Palier | Prix HT | Coût marginal | **Marge** | Taux |
|---|---|---|---|---|
| Essentiel | 195 000 | 95 300 | **99 700** | 51 % |
| Standard | 355 000 | 97 600 | **257 400** | 73 % |
| Premium | 560 000 | 119 200 | **440 800** | 79 % |
| *Essentiel, WhatsApp inactif* | *195 000* | *22 100* | *172 900* | *89 %* |

### 9.5 Coûts non salariaux de la production

Petits montants, mais deux d'entre eux sont **bloquants et à délai long** — ce
sont des dépendances de calendrier déguisées en lignes de frais.

| Poste | Montant | Nature |
|---|---|---|
| Vérification d'entreprise Meta + validation des gabarits WhatsApp | 0 XAF, **1 à 3 semaines** | **Bloque la ligne 7 de la phase 1-B** — à lancer avant, pas pendant |
| Benchmark d'embedding hors ligne (D2) — téléchargement d'un modèle de ~2 Go | 0 XAF, à faire hors bac à sable | **Bloque tout index de production** ; le refaire après coup impose une ré-indexation complète |
| Compte développeur Apple | ~99 $/an | Application mobile — hors total |
| Compte développeur Google Play | ~25 $, une fois | Application mobile — hors total |
| Clés de fournisseur LLM pendant le développement | ~50 $/mois pendant les phases IA | Absorbé |
| Nom de domaine, certificats, minutes d'intégration continue | ≈ paliers gratuits | Absorbé |

### 9.6 Prix affichés et TVA

Tous les prix de ce document sont **hors taxes**. À 19,25 % :

| | HT | **TTC** |
|---|---|---|
| SaaS Essentiel / mois | 195 000 | **232 538** |
| SaaS Standard / mois | 355 000 | **423 338** |
| SaaS Premium / mois | 560 000 | **667 800** |
| Licence Essentiel | 3 000 000 | **3 577 500** |
| Licence Standard | 6 500 000 | **7 751 250** |
| Licence Premium | 11 500 000 | **13 716 250** |

### 9.7 Sensibilité au taux journalier

Le taux est hérité, non recalculé (D-R6). Ce qu'il change :

| Taux | Restant (210–272 j) | Phase 1-A (204–284 j) | **Programme complet** |
|---|---|---|---|
| 60 000 XAF | 12,60–16,32 M | 12,24–17,04 M | **24,84–33,36 M** |
| **75 000 XAF** *(retenu)* | **15,75–20,40 M** | **15,30–21,30 M** | **31,05–41,70 M** |
| 90 000 XAF | 18,90–24,48 M | 18,36–25,56 M | **37,26–50,04 M** |

### 9.8 Points morts

Le seul seuil que portait la v3 concernait la **vente à l'unité** (§10.3), pas le
produit. Voici celui du produit.

**Point mort d'exploitation** — couvrir le socle de plateforme (98 500 XAF/mois) :
**un seul campus Essentiel y suffit**. L'exploitation n'est pas le problème.

**Point mort du programme** — amortir 31,05 à 41,70 M XAF de production *et* le
socle, en marge de contribution :

| Horizon | Marge mensuelle nécessaire | Essentiel seul | Standard seul | Premium seul |
|---|---|---|---|---|
| **24 mois** | 1,39 – 1,84 M XAF | **14 à 19 campus** | **6 à 8 campus** | **4 à 5 campus** |
| **36 mois** | 0,96 – 1,26 M XAF | **10 à 13 campus** | **4 à 5 campus** | **3 campus** |

*Les parcs sont inchangés : la marge nécessaire bouge de ~1 %, les marges par
campus (99 450 / 232 000 / 442 400 XAF) ne bougent pas, et aucun arrondi ne
franchit un seuil.*

Trois lectures, et elles commandent la stratégie commerciale plus que n'importe
quelle ligne technique de ce document :

1. **Le parc de rentabilité est petit** — de l'ordre de la dizaine de campus, pas
   de la centaine. Le produit est finançable.
2. **Le palier vendu compte plus que le nombre de clients.** Un campus Premium
   vaut 4,4 campus Essentiel en marge. Vendre dix Essentiel ou trois Premium
   amortit la même chose, pour un coût de support trois fois moindre.
3. **L'Essentiel est le palier fragile.** À 51 % de marge WhatsApp actif, contre
   79 % au Premium, c'est celui qui supporte le moins bien une hypothèse de coût
   qui déraperait — et c'est celui dont le nom, `free`, dit l'inverse de son prix
   (§10, D-R8).

---

## §10 — Les deux grilles commerciales

La v2 ne portait qu'une grille, adossée à des phases de développement. La v3 en
porte **deux**, adossées aux trois paliers que le registre d'entitlement sait
réellement appliquer (§1.3).

> **Ancrage.** Les niveaux de prix ci-dessous sont **repris de la v2**, où ils
> ont été posés commercialement et confrontés au marché. Ce document les
> **remappe** sur les paliers du code sans les recalculer : re-dériver une grille
> depuis les charges de la v3 suppose une version produit qui n'existera qu'à la
> fin de la phase 2. C'est une décision en attente (§12, D-R6). Leur **coût de
> revient** est établi au §9.4, et les points morts qui en découlent au §9.8.

> ⚠️ **Trois documents, deux grilles, les mêmes trois noms.**
> `free` / `standard` / `premium` désignent **deux grilles distinctes** que rien
> ne distingue aujourd'hui : les **paliers de modules** (15 / 22 / 26 clés,
> tarifés ici) et les **plans du module IA** (budgets de 200 k / 1 M / 5 M jetons,
> tarifés 0 / 99 / 299 € par `PHASE3_AI_DESIGN.md` D10). `CAMPUS_ENTITLEMENT_DESIGN.md`
> D-D a recopié les seconds sur les premiers en écrivant « une seule grille
> commerciale » — d'où un Essentiel **gratuit** dans un document et à
> **195 000 XAF** dans un autre, et un Premium à 299 € contre 854 €. Le nom
> `free` porté par un palier facturé est un piège commercial en soi. **Arbitrage
> D-R8, à trancher avant toute proposition écrite à un client.**

### 10.1 Grille A — SaaS hébergé, par campus

> **L'unité de vente ne correspond pas au quota que le code applique.** La v2
> facture « par campus de 2 000 élèves » et « hébergement ≤ 20 Go » ;
> `DEFAULT_QUOTAS` vaut **1 000 élèves et 5 Go**, et `canAddStudent` /
> `canAddDocumentStorage` refusent au-delà. Tant que la ligne 15 de la phase 1-B
> n'est pas faite, **tout campus vendu sur cette grille doit être provisionné
> avec une dérogation explicite**, sinon il bute à la moitié de ce qu'il a payé
> (D-R10).

| Palier | Modules | Abonnement mensuel | Ce qui est inclus |
|---|---|---|---|
| **Essentiel** (`free`) | 15 | **195 000 XAF** | Scolarité, résultats, portails élève/parent/enseignant, suppression définitive. Hébergement ≤ 20 Go, mises à jour correctives, support L1 < 4 h |
| **Standard** (`standard`) | 22 | **355 000 XAF** | Essentiel + finance, examens SEMS, GED, annonces, impression académique, mentors et personnel |
| **Premium** (`premium`) | 26 | **560 000 XAF** | Standard + portail public, GAET, partenaires, module IA — **jetons inclus dans la limite du budget mensuel du plan IA**, voir ci-dessous |

Au-delà du stockage inclus : **+15 000 XAF / 10 Go / mois**, comme en v2.

**La clé du fournisseur IA ne peut pas être « à la charge du client »**, comme
l'écrivait la v3. Elle est un profil de l'environnement du service
(`LLM_PROFILE_<NOM>_API_KEY`, `ai-service/app/config.py`) : **une par
déploiement, jamais une par campus**. Toute la mécanique livrée suppose l'inverse
de ce que la phrase promettait — budget mensuel de jetons par campus, garde
`enforce_budget`, alerte à 80 %, compteur de dépense en USD. **C'est l'éditeur
qui achète les jetons et les refacture dans le prix du palier** ; le coût
correspondant est au §9.4 (~20 100 XAF/mois au plafond du plan `premium`).

### 10.2 Grille B — Licence de code source on-premise

| Palier | Licence perpétuelle | Ratio L / (SaaS × 12) | Support & mises à jour |
|---|---|---|---|
| **Essentiel** (`free`) | **3 000 000 XAF** | ×1,28 | 12 mois inclus, renouvelable |
| **Standard** (`standard`) | **6 500 000 XAF** | ×1,53 | 12 mois inclus, renouvelable |
| **Premium** (`premium`) | **11 500 000 XAF** | ×1,71 | 12 mois inclus, renouvelable |

**Ce que la licence est, précisément** — quatre points qui doivent figurer au
contrat, tous issus de `FEATURE_DELIVERY_DESIGN.md` :

1. **L'établissement devient propriétaire du code du palier acheté.** Il
   l'héberge lui-même, peut le modifier, et les données ne quittent jamais
   l'établissement. C'est l'argument de vente n° 1 sur ce segment.
2. **Le snapshot livré ne contient que les modules du palier.** Un module de
   palier supérieur n'est pas endormi : il est **absent**. Il n'y a donc rien à
   « activer » — il faut le livrer.
3. **La licence s'applique à l'installation, jamais à l'exécution.** Une licence
   expirée ou illisible n'éteint pas l'ERP d'un établissement en cours d'année.
4. **Les correctifs de sécurité ne sont pas un produit.** Gratuits, prioritaires,
   poussés à toute la flotte, y compris aux installations divergentes.

**Le module IA n'est pas vendu on-premise en V1** (§12, D-J) : il exige une
brique Python, une base vectorielle et une clé de fournisseur chez le client. Un
palier Premium licencié se livre donc **sans** `ai`, avec une remise à fixer.

### 10.3 La vente à l'unité — méthode, pas grille

Le prix d'une fonctionnalité vendue après l'achat **n'est pas dérivable de sa
charge**. Il se dérive du parc installé, et cette arithmétique doit être posée
avant de promettre le modèle :

- Une fonctionnalité de 4 jours coûte **300 000 XAF** à produire, **une fois**.
- Le dispositif qui permet de la livrer — licence, extracteur, ABI, runner,
  catalogue, canal de sécurité — pèse **51 jours, soit 3 825 000 XAF**, à
  amortir sur l'ensemble des ventes à l'unité.
- **Au-dessous d'une dizaine d'installations actives, la vente à l'unité ne
  rembourse pas son propre outillage.** C'est la tension T-2 de
  `FEATURE_DELIVERY_DESIGN.md` : c'est un commerce de service, pas une rente
  logicielle, et aucune technique ne le corrigera.

Ce que le client paie réellement, et qui ne se réplique pas d'un prompt : une
fonctionnalité **spécifiée** et cohérente avec 58 modèles, **testée** contre les
schémas réels, **traduite** en 10 locales, **migrée** avec un chemin de retour,
et **garantie** sur une plage de versions annoncée.

---

## §11 — Écarts au discours commercial : traitement

Six affirmations du catalogue commercial 2025–2027 n'étaient pas soutenues par le
code. Les citations ci-dessous, avec leurs numéros de page, **sont tout ce qui
subsiste de ce document** depuis que son fichier a été remplacé (voir l'en-tête).
**Les six sont traitées** — quatre par un chantier positionné dans la roadmap, deux par
une correction du support de vente. Aucune n'est laissée ouverte.

| # | Affirmation v2 | Réalité mesurée | Traitement |
|---|---|---|---|
| **1** | « Mobile Money intégré — paiements MTN & Orange natifs avec rapprochement automatique et anti-fraude » *(p. 2, argument différenciant)* | `'Mobile Money'` est une valeur d'énumération sur le mode de paiement. Aucun appel réseau, aucune réconciliation. **Seul écart où l'argumentaire de couverture promet ce qu'aucune phase livrée ne contient** | **Phase 3**, lignes 1–2 · 7–10 j. En attendant : retirer de la page de couverture, conserver en « planifié » |
| **2** | « 11 langues » dont latin, lingala, haoussa *(p. 2 et p. 9)* | **Deux catalogues divergents, jamais réconciliés** : 10 locales sur B2, 8 sur B4, **5 codes strictement communs**, `zh-CN` contre `zh`. Le **latin est livré — sur B4 seulement** ; le grec l'est aussi et n'est vendu nulle part. Absents des deux : le lingala et le haoussa, qui **portent à eux seuls le positionnement panafricain** | **Phase 1-B**, ligne 11 · 5–7 j. Les manquantes sont livrées sur les deux briques, `ja`/`pt`/`el` entrent au catalogue et les codes sont alignés : **14 langues** (D-R3 révisée, D-R9) |
| **3** | « Audit log complet — chaque action est horodatée avec l'identité de l'utilisateur » *(p. 3)* | Trois registres append-only sur une soixantaine de collections. La consultation n'est journalisée nulle part | **Phase 1-B**, ligne 8 · 3–4 j |
| **4** | « JWT avec expiration courte + refresh tokens · sessions invalidées côté serveur · blacklist temporaire automatique » *(p. 3 et p. 5)* | Jeton de 7 jours, aucun rafraîchissement, aucune révocation, aucun verrouillage de compte. Seule la limitation par IP existe | **Phase 1-B**, ligne 3 · 3–4 j (D-R2) |
| **5** | « Sauvegarde quotidienne, restauration testée mensuellement, RPO < 24 h, RTO < 4 h, supervision 24/7 » + « Docker · Nginx · Certbot · CI/CD » *(p. 2 et p. 3)* | **Trois briques sur quatre ont une chaîne d'intégration** ; le portail public n'en a aucune. Restent entiers : aucun script de sauvegarde, aucune restauration jamais testée, aucune supervision, un conteneur pour la seule brique IA. **C'est un engagement contractuel adossé au prix SaaS mensuel** | **Phase 2**, ligne 4 · 8–12 j (D-R1) ; CI du portail en **phase 1-B**, ligne 13 |
| **6** | « API-ready — architecture REST documentée, intégration externe possible dès la Phase 2 » *(p. 2)* | **Aucune spécification exploitable par une machine.** Le seul contrat écrit — `partner/docs/api-contract.md` — couvre `/api/public/*`, soit ~1 % des 547 routes, et vit **dans la brique cliente** : il dérive en silence dès que B1 bouge | **Phase 2**, ligne 5 · 3–4 j |

**Trois corrections à porter au support de vente sans attendre la livraison** :
le Mobile Money quitte la page de couverture jusqu'à la phase 3 ; la mention
« 11 langues » devient « 10 langues dans l'ERP, 14 à terme » jusqu'à la phase
1-B ; et **la capacité annoncée par campus s'aligne sur le quota réellement
appliqué** — 1 000 élèves et 5 Go — ou le campus est provisionné en dérogation
avant la signature (§10.1, D-R10). Une affirmation vérifiable en trente secondes
de démonstration ne se laisse pas courir ; celle sur la capacité se vérifie à
l'usage, ce qui est pire.

---

## §12 — Décisions porteur en attente

The following owner decisions and recorded outcomes govern product scope.
Unresolved choices remain explicit; a recommendation is not an approved decision.

**Les cinq premiers sont urgents** : quatre portent sur ce qu'un client va lire
dans une proposition écrite, le cinquième sur une opération irréversible.

| # | Question | Options | Recommandation | Bloque |
|---|---|---|---|---|
| **D-R8** | **Quelle grille de prix fait foi ?** Trois documents en portent deux, sous les mêmes trois noms : paliers de modules à 195 / 355 / 560 k XAF (ici) contre 0 / 99 / 299 € (`CAMPUS_ENTITLEMENT_DESIGN.md` D-D, recopiés de la grille du module IA) | (a) Ce §10 fait foi, le 0/99/299 € redevient la grille du **seul add-on IA**, et D-D est corrigée ; (b) l'inverse ; (c) une troisième grille recalculée | **(a)** — c'est la seule des deux qui ait un coût de revient en face (§9.4) et un point mort (§9.8). Et **renommer les paliers commerciaux** : un palier facturé 195 000 XAF ne peut pas s'appeler `free`, même si la clé technique le reste | **Toute proposition écrite à un client**, et §10 tout entier |
| **D-R9** | **Quel est le catalogue de langues canonique ?** B2 en porte 10, B4 en porte 8, 5 codes seulement sont communs, `zh-CN` d'un côté et `zh` de l'autre | (a) Union alignée sur les deux briques ; (b) intersection ; (c) catalogue par brique, assumé et documenté | **(a)** — un visiteur qui passe du portail à l'ERP ne doit pas perdre sa langue. Soit 14 langues après la phase 1-B | Phase 1-B, ligne 11 · support de vente |
| **D-R10** | **Quelle capacité est vendue par campus ?** La grille facture 2 000 élèves et 20 Go ; le code en applique 1 000 et 5 Go | (a) Dériver les quotas du palier (`PLAN_PRESETS`) ; (b) aligner la grille sur `DEFAULT_QUOTAS` ; (c) dérogation manuelle à chaque vente | **(a)** — (c) est l'état actuel, et il tient uniquement tant que personne n'oublie | Phase 1-B, ligne 15 · §10.1 |
| **D-R11** | **Closed 2026-11-01: monthly WhatsApp quotas per campus and tier** | Owner selects 500 / 2,000 / 5,000 reserved submissions for free / standard / premium, blocking until the next UTC month | Four existing event families confirmed; no Meta configuration exists, so complete local acceptance and document real activation | Phase 1-B row 7; [contract](features/whatsapp-business.md) |
| **D2** *(from `PHASE3_AI_DESIGN.md`)* | Embedding benchmark completed on 2026-07-07; toy FR/EN/AR corpus, not a production quality measurement | Recorded owner decision: retain bge-m3 (1024d) | Closed in the [AI design §15/D2](PHASE3_AI_DESIGN.md); no new benchmark or embedding migration is required by row 4 | Phase 1-B row 4; local browser acceptance completed on 2026-10-16, target load remains open |
| **D-K** | Politique de version de contrat | Cadence des versions majeures et durée de support de chacune | À trancher **avant** la phase 2 : c'est ce qui décide de la durée de vie commerciale d'un paquet | Phase 2, ligne 2 |
| **D-G** | Granularité de vente à l'unité | (a) La clé de registre est l'unité ; (b) sous-fonctionnalités sur le modèle de la grille IA | **(a) par défaut**, (b) seulement quand un module le justifie — le module IA le fait déjà | Phase 4-B |
| **D-J** | Le module `ai` en mode licencié | (a) Non vendu on-premise ; (b) vendu avec sa brique Python ; (c) hébergé chez l'éditeur | **(a) pour la V1** — les deux modules les plus chers sont les deux moins installables, et le vendre mal est pire que ne pas le vendre | Phase 4-B, §10.2 |
| **D-M** | Exploitation chez le client | La licence promet de se passer d'une équipe interne, mais exige replica set, stockage persistant, sauvegardes et reconstruction du frontend | **Un critère de qualification client.** Une offre d'infogérance réintroduirait un accès chez le client et doit rester un contrat distinct | Phase 4-B |
| **D-R6** | Re-dérivation de la grille | Les prix du §10 sont repris de la v2 et remappés, non recalculés | Recalculer après la phase 2, quand la version produit existera et que les charges seront confirmées par deux phases livrées | §10 |

---

## §13 — Articulation avec les documents voisins

| Document | Relation | Conséquence |
|---|---|---|
| `QA_TEST_STRATEGY.md` | **Fournit** les chantiers CH-0 à CH-7. CH-0 et CH-1 sont en phase 1-A/1-B, CH-2/3/7 en phase 2, CH-4/6 en phase 3, CH-5 en phase 4-B | Les deux tableaux de bord doivent rester cohérents, **dans les deux sens**. La v3 n'énonçait que l'aller — un CH terminé se répercute ici — et le retour a manqué aussitôt : D-R7 a inscrit `test:journey` et `test:visual` en acquis de phase 1-A pendant que le §1 de `QA_TEST_STRATEGY.md` continuait de mesurer « tests end-to-end, toutes briques : **0** ». **Un fait mesuré ici se répercute là dans le même commit** |
| `FEATURE_DELIVERY_DESIGN.md` | **Fournit** la voie 4-B. Ses phases 0 et 0 bis sont remontées en **phase 2** de ce document (contrat de plateforme, éclatement du registre) parce qu'elles ont une valeur propre hors licence | Ses phases 1 à 6 restent groupées en 4-B. L'ordre imposé de son §20.2 est préservé |
| `CAMPUS_ENTITLEMENT_DESIGN.md` | **Fondation.** Ses trois paliers sont la structure des deux grilles du §10 — mais **sa décision D-D leur attache d'autres prix que ceux du §10** (0/99/299 €, recopiés de la grille du module IA) : contradiction ouverte en D-R8 | Chantier clos, migration faite, QA visuelle faite. Reste la ligne 2 de la phase 1-B : les deux dernières cases de sa DoD (§15). Ses deux harnais de QA sont devenus un acquis transverse — voir §4.3 |
| `PHASE3_AI_DESIGN.md` | Le module IA, livré M0→M6 | Reste la ligne 4 de la phase 1-B. Sort du périmètre on-premise en V1 (D-J). **Deux de ses réserves remontent au §12** : le benchmark d'embedding D2, jamais exécuté et **irréversible une fois l'index de production figé**, et les SLO de chat non mesurés faute de cible déployée |
| `POSTGRES_MIGRATION_ASSESSMENT.md` | Évalué, non engagé | Un changement de moteur serait un changement **majeur** de contrat, donc un nouveau snapshot de palier. À ne pas engager pendant les phases 2 à 4 |
| `docs/cours/` *(dépôt imbriqué)* | **Angle mort, et le seul poste de charge que ce document ne porte pas.** **35** fichiers de solution résolvent ce backend depuis leur position sur le disque — et la leçon `f1.1` résout **les quatre briques**, portail compris. Certaines leçons comptent des figures réelles : modules, routes, modèles, surfaces exportées | Tout chantier qui déplace ou retire un module **fait mentir une leçon**. Lancer `docs/cours/check-solutions.sh` après les lignes 3 et 11 de la phase 4-B, après avoir réétalonné la ligne de base. Le garde tourne en deux phases (résolution des chemins cités, puis 57 solutions exécutables) et est vert au 2026-08-24. La reprise de la prose des leçons **n'est chiffrée nulle part** : à instruire quand la phase 4-B démarre, pas au moment où la suite passe au rouge |

---

## §14 — Journal des décisions

| # | Date | Décision | Motif |
|---|---|---|---|
| **D-R1** | 2026-08-21 | **L'exploitation devient un chantier de phase 2** (sauvegardes, reprise après sinistre, supervision, conteneurisation, CI/CD — 8–12 j) plutôt qu'un chantier hors roadmap | C'est déjà vendu dans le prix SaaS mensuel sous forme de SLA, et c'est un prérequis de la licence on-premise. Le laisser hors roadmap revient à porter un engagement contractuel qu'aucun plan ne couvre |
| **D-R2** | 2026-08-21 | **Le durcissement de l'authentification rejoint la phase 1-B** (3–4 j) plutôt que la phase 2 ou une correction de discours | L'authentification existe et fonctionne sur 9 rôles ; il lui manque sa dernière fraction — c'est exactement la définition de 1-B. Un jeton de 7 jours sans révocation est un risque, pas seulement un écart de discours |
| **D-R3** | 2026-08-21 | **Les trois locales vendues et absentes seront livrées** — latin, lingala, haoussa. Le japonais et le portugais, livrés hors catalogue, sont conservés et entrent dans l'offre : **13 langues** | La conformité à la promesse est totale, et retirer deux traductions déjà payées et fonctionnelles n'a aucun bénéfice |
| **D-R4** | 2026-08-21 | **Le document porte deux grilles commerciales** — SaaS hébergé et licence on-premise — au lieu d'une | La licence on-premise est un modèle de revenu à part entière dont la voie 4-B construit la machinerie. Ne pas la tarifer reviendrait à financer 51 jours d'outillage sans énoncer ce qu'ils vendent |
| **D-R5** | 2026-08-21 | **Les grilles s'adossent aux paliers du registre**, pas aux phases de développement | Un client ne peut pas observer une phase, et rien dans le code ne sait en appliquer une. Les trois paliers `free`/`standard`/`premium` sont en revanche appliqués gate par gate, campus par campus |
| **D-R6** | 2026-08-21 | **Les niveaux de prix sont repris de la v2 et remappés, non recalculés** | Re-dériver une grille depuis les charges de la v3 suppose une version produit qui n'existera qu'à la fin de la phase 2. Décision rouverte à ce moment-là |
| **D-R7** | 2026-08-22 | **Absorption des trois commits parallèles du chantier entitlement** (`98f2a79`, `c02fb51`, `e778496`). La ligne 2 de la phase 1-B passe de 1–2 j à 1 j : la migration était déjà faite au 2026-08-20, la QA visuelle a été jouée le 2026-08-22 (16/16) et **promue en harnais permanent**. Ne restent que les deux dernières cases de la DoD du chantier | **Premier exercice de la règle de maintenance** de ce document, et il valide son intérêt : la ligne était périmée le jour même de sa rédaction. Deux effets de bord enregistrés — le socle de test de la phase 1-A passe à 1 407 tests / 68 suites, et `test:visual` devient un précédent qui dé-risque CH-4 sans en réduire la charge |
| **D-R12** | 2026-08-22 | **Cinq affirmations du document, contredites par le code, sont corrigées** : `TeacherSchedule` est consommé par 17 fichiers et non « par personne » ; le latin est livré, sur B4 ; trois briques sur quatre ont une chaîne d'intégration ; un contrat d'API existe, côté portail ; B4 porte déjà un agent de service et un manifeste | Un document de pilotage qui se trompe sur l'existant fait décider **dans le sens rassurant** : on croit partir de zéro là où un actif existe, et libre là où une contrainte existe. Le cas de `TeacherSchedule` est le plus coûteux — la paie s'y serait branchée en propriétaire d'un miroir dont GAET est propriétaire |
| **D-R13** | 2026-08-22 | **Trois chantiers absents entrent en phase 1-B** (lignes 13 à 15) : intégration continue et socle de test du portail public, TTL du GED qui contourne la danger zone, quotas dérivés du palier. La ligne 11 passe de 3–4 à 5–7 j. Total 1-B : **26–37 → 32–47 j** | Les trois étaient invisibles pour la même raison : aucun ne se voit en lisant le code d'un module, seulement en confrontant deux briques, deux documents, ou une grille de prix à une constante. Celui du TTL est **armé et non déclenché** — et c'est la ligne 9 du même tableau qui l'aurait déclenché |
| **D-R14** | 2026-08-22 | **La phase 1-A est chiffrée** — non comme un devis, mais comme une **valeur de reconstruction** (204–284 j, 15,3–21,3 M XAF), établie par comparables au taux que le document applique déjà à un travail équivalent. Les deux autres méthodes essayées, calendrier et volume de code, sont conservées au §9.2 avec leur verdict | La v3 refusait le chiffre pour ne pas produire un nombre invérifiable. Le motif tient pour une facture ; il ne tient pas pour **fixer un prix plancher de licence**, ce que le §10.2 faisait pourtant déjà à 3–11,5 M XAF. Le résultat vaut à lui seul l'exercice : le livré et le restant sont du même ordre, donc le programme est à mi-charge et non aux quatre cinquièmes |
| **D-R15** | 2026-08-22 | **Le coût de revient d'exploitation entre au document** (§9.4) avec les marges par palier, les points morts (§9.8), la TVA et la sensibilité au taux. Ses montants sont des **hypothèses de tarifs publics explicitement étiquetées**, jamais des relevés | Le §10 vendait un abonnement mensuel adossé à un engagement de service sans qu'aucune charge lui réponde. La structure importait plus que les montants, et elle a livré un résultat que rien n'annonçait : **WhatsApp, vendu dès l'Essentiel parce que `notification` est une clé du noyau, consomme 38 à 75 % du prix de ce palier** |
| **D-R16** | 2026-08-22 | **La contradiction de prix n'est pas tranchée ici, elle devient un arbitrage ouvert** (§12, D-R8). Trois documents portent deux grilles sous les mêmes trois noms `free`/`standard`/`premium` | Ce n'est pas une coquille à corriger d'un côté : c'est une **collision de vocabulaire** entre les paliers de modules et les plans du module IA, que `CAMPUS_ENTITLEMENT_DESIGN.md` D-D a fusionnés en croyant unifier. Trancher unilatéralement reviendrait à fixer un prix dans un document de planning — précisément ce que D-R5 refuse |
| **D-R17** | 2026-08-27 | **La ligne 6 tient les étapes 1 à 9 du patron §12 et s'arrête à deux cases**, énoncées plutôt que contournées : la garde du cours est rouge et la QA navigateur n'est pas jouée. Trois constats d'audit fermés en chemin, chacun par un test rouge avant correction — `{name}` jamais interpolé dans **toutes** les relances de frais (« Bonjour , » depuis l'origine du gabarit d'impayé), date d'échéance en ISO quelle que soit la langue, et le reçu — seul rendu PDF de la plateforme atteignable par un `STUDENT` — laissé derrière le quota générique par IP au lieu du budget par utilisateur que la GED applique déjà. Ce dernier devient `pdfLimiter` dans `shared/middleware/rate-limiter.js`, la copie locale du GED est supprimée, et la règle entre au §7 de `CLAUDE.md`. Effet de bord enregistré : le socle de test passe de 1 426 à **1 546 tests / 71 suites** (D-R7 en notait 1 407 / 68) | La règle de maintenance de ce document dit d'écrire ce qui reste, pas d'arrondir. Les deux cases ouvertes ne sont pas du même genre : la QA navigateur est du temps d'opérateur, la garde du cours est un **arbitrage de contenu** — la piste 09 s'intitule *Seven Jobs, Four Postures* et compte sept jobs sur toute sa narration, or il y en a huit depuis ce chantier. Substituer le chiffre partout ou assumer la date de gel de la leçon est une décision d'auteur, prise dans le dépôt du cours et pas ici |
| **D-R18** | 2026-09-02 | **La ligne 6 de la phase 1-B est livrée**, et son étape 10 — la QA navigateur — est **écrite dans le harnais** (`npm run test:visual`, 16 → **36 contrôles**) plutôt que jouée à la main. Le portail étudiant y est rendu pour la première fois, ce qui entame la ligne 2. Restant 1-B : **32–47 → 30–44 j** ; total **212–275 → 210–272 j**, tableaux monétaires du §9 recomposés | La QA manuelle prouve l'état d'un jour ; le harnais le prouve à chaque exécution, et c'est le précédent posé par D-R7. Le bénéfice est immédiat et vérifie la règle : elle a trouvé ce qu'aucun test existant ne pouvait voir — `exposedHeaders` n'exposait pas `Content-Disposition`, donc **tout téléchargement binaire arrivait sous un nom de repli** dès lors que le SPA et l'API ne partagent pas une origine, c'est-à-dire toujours. Le reçu perdait son numéro, l'export GED son nom de fichier ; supertest, same-origin, lisait l'en-tête et ne voyait rien. Corrigé en une ligne d'`app.js`, fermé par un test vu rouge |
| **D-R19** | 2026-09-30 | The owner authorizes AP-01–AP-09 correction and verification before further roadmap implementation; track this bounded work in phase 1-B row 16 | Preserve phase ordering, existing estimates and CH-2/CH-4/CH-5 acceptance boundaries; [measured evidence](features/admin-portal-audit-corrections.md) owns the correction status |
| **D-R20** | 2026-10-02 | Resume phase 1-B with row 1 (CH-0): add the eight missing fixture collections, ownership verification and a disposable-database CI check | The owner requested continuation under this roadmap. Independent QA acceptance remains mandatory; estimates and phase ordering do not change. [Evidence](features/ch0-fixture-completion.md) |
| **D-R21** | 2026-10-05 | Phase 1-B row 2 is delivered after pre-retirement browser verification, schema/route retirement and final 134/134 replay. Preserve raw compatibility and historical audit; correct mentor workspace and shortcut guards. | The owner requested continued phase 1-B work. No production migration, deployment, pricing revision or phase 2 work. CH-0 independent acceptance remains pending; planning tables retain their dated baseline. [Evidence](features/entitlement-legacy-retirement.md) |
| **D-R22** | 2026-10-09 | Continue phase 1-B row 4 with all local AI corrections and acceptance. The owner confirms no target infrastructure exists and requests local preparation and validation. | Keep the row in progress pending deployed real-provider SLOs. Preserve D2, phase order, CH-* acceptance boundaries and commercial decisions. [Scope and protocol](features/ai-operational-acceptance.md) |
| **D-R23** | 2026-10-16 | Continue phase 1-B by retiring business-document TTL (row 14), a risk-reducing prerequisite before admission attachments and HR expiry metadata under §3 | Owner requested continuation; row 4 local work is complete and target infrastructure is unavailable. Retire the unused field and provide targeted index DDL without record deletion, new expiry policy or deployment. [Delivery evidence](features/ged-expiry-safety.md); existing databases need explicit release migration. Preserve other acceptance boundaries, phase order and dated estimates |
| **D-R24** | 2026-10-16 | Protect the public admission funnel with row-13 tests and CI before extending row 5, under §3. For row 5, the owner confirms admission by DIRECTOR / ADMIN only, campus-manager dossier preparation, and no automatic payment prerequisite in this version | Owner requested continued phase 1-B work and answered the admission questions explicitly. [Foundation scope/evidence](features/public-portal-test-foundation.md). These choices do not implement student conversion, authorize deployment or close other acceptance boundaries |
| **D-R25** | 2026-10-23 | Resume row 5 with OA-1 candidate/private-email-link and manager uploads, OA-2 campus-configurable required attachments with none by default, and OA-3 manager/director/administrator enrollment finalization | Owner explicitly answered all three choices while requesting continued roadmap implementation. D-R24, phase order, release authorization and independent acceptance boundaries remain unchanged. [Admission contract](features/online-admission.md) |

| **D-R26** | 2026-11-01 | The owner authorizes phase 1-B row 7, selects D-R11 monthly campus/tier quotas 500/2,000/5,000 and confirms result publication, exam grades, fee reminders and campus fraud alerts | No Meta account/configuration exists. Complete source/local acceptance, document real activation and make scoped local commits; no live send, deployment, pricing revision or later-phase work. [Contract](features/whatsapp-business.md) |
| **D-R27** | 2026-11-11 | Resume phase 1-B with row 8 and local commits. The owner selects permanent event retention with configurable consultation, and post-publication mutations without general read/download tracking | Existing source/local rows remain delivered; CH-0 independent acceptance and target AI SLOs remain open. Begin by closing the confirmed bulk-deletion bypass in existing audit ledgers; [scope and evidence](features/cross-module-audit.md) keep the unified journal and remaining consumers explicitly in progress |
| **D-R28** | 2026-11-12 | Include changes after expense approval/payment and dossier submission/admission; also include changes to received income, student payments and validated commissions, including payment effects on the outstanding debt | The owner answers both scope questions explicitly during continued row-8 work. [Inspected inventory](features/cross-module-audit-inventory.md) and [v1 design](features/cross-module-audit.md) distinguish approved scope from implementation choices. No grading/payment/admission-rule change, deployment, pricing revision or later-phase work is authorized by these choices |

---

## §15 — Annexe · Méthode de mesure

Les chiffres de ce document ont été relevés sur les quatre dépôts le
**2026-08-22**. **Re-mesurez-les avant de vous en servir comme argument** ; les
commandes sont données pour que le relevé soit reproductible et non déclaratif.
Toutes s'exécutent depuis `~/Projects`.

| Indicateur | Valeur | Commande |
|---|---|---|
| Modules métier backend | **25** | `cd university/backend && ls modules/ \| wc -l` |
| Routes déclarées | **547** | `cd university/backend && grep -rhoE "router\.(get\|post\|put\|patch\|delete)\(" modules/ shared/ \| wc -l` |
| Fichiers de modèles Mongoose | **58** | `cd university/backend && find . -name "*.model.js" -not -path "./node_modules/*" -not -path "./docs/*" \| wc -l` |
| Clés du registre d'entitlement | **26** — dont **9** de noyau | `cd university/backend && node -e "const f=require('./shared/constants/features.constants'); console.log(f.FEATURE_KEYS.length, f.CORE_FEATURE_KEYS.length)"` |
| Composition des paliers | **15 / 22 / 26** | `cd university/backend && node -e "const p=require('./shared/constants/features.constants').PLAN_PRESETS; for (const k of ['free','standard','premium']) console.log(k, p[k].length)"` |
| Montages déclarés au registre | **32** + 4 non gardés | `cd university/backend && node -e "const f=require('./shared/constants/features.constants'); let m=0; for (const k of f.FEATURE_KEYS) m+=(f.FEATURE_REGISTRY[k].routers\|\|[]).length; console.log(m, f.UNGATED_MOUNTS.length)"` |
| Quotas par défaut d'un campus | **1 000 élèves · 100 enseignants · 50 classes · 5 Go** | `cd university/backend && node -e "console.log(require('./shared/constants/features.constants').DEFAULT_QUOTAS)"` |
| Suites backend, tous projets Jest | **68** — 64 unitaires · 3 d'intégration · 1 de contrat | `cd university/backend && find tests -name "*.test.js" \| wc -l` |
| Tests backend | **1 407** — **1 404 verts, 3 rouges** | `cd university/backend && npx jest --silent` |
| Harnais hors Jest | **2** — `test:journey` · `test:visual` | `cd university/backend && grep -E '"test:(journey\|visual)"' package.json` |
| Fichiers de composants frontend | **265** | `cd university/frontend && find src -name "*.jsx" \| wc -l` |
| Tests frontend | **0** | `cd university/frontend && grep -E "vitest\|jest\|playwright\|testing-library" package.json` |
| Tests portail public | **0**, et **aucune CI** | `cd partner && grep -E "vitest\|jest\|playwright" package.json ; ls .github/workflows 2>/dev/null` |
| Chaînes d'intégration | **3 briques sur 4** | `for d in university/backend university/frontend university/ai-service partner; do ls $d/.github/workflows 2>/dev/null; done` |
| Locales | **10** sur B2, **8** sur B4, **5** codes communs | `cd university/frontend && ls public/locales ; cd ../../partner && ls src/messages` |
| Rôles applicatifs connectés | **9** | `ADMIN · DIRECTOR · CAMPUS_MANAGER · TEACHER · STUDENT · PARENT · MENTOR · STAFF · PARTNER` |
| Étiquettes git | **0** sur **388** commits, les quatre briques réunies | `for d in …; do (cd $d && git tag \| wc -l && git rev-list --count HEAD); done` |
| Lignes de code livrées | **190 881** + 23 813 de traduction | Détail par brique au §2 |

> **Trois pièges de lecture.**
>
> `find src -name "*.jsx"` compte des **fichiers**, pas des composants : les
> « écrans significatifs » sont une estimation dérivée, jamais une mesure.
>
> Le décompte des modèles se vérifie par **deux** commandes distinctes — fichiers
> `*.model.js` d'un côté, appels `mongoose.model()` de l'autre — parce qu'un
> fichier peut n'enregistrer aucun modèle et un modèle vivre hors d'un
> `*.model.js`.
>
> **Une mesure prise sur un arbre sale n'est pas reproductible.** Au 2026-08-22
> le dépôt frontend porte une trentaine de modifications non commitées, dont dix
> fichiers de locale et les écrans d'entitlement : c'est ce qui explique l'écart
> entre les 256 fichiers relevés le 2026-08-21 et les 265 d'aujourd'hui. Relevez
> après avoir commité, ou datez le relevé.

### 15.1 — L'instabilité du socle de test, mesurée

Le chiffre de 1 407 tests est exact. **Sa couleur ne l'est pas** : deux
exécutions complètes le 2026-08-22 donnent chacune **3 tests rouges, sur des
suites différentes** — `document.pdf.pool.test.js` (pool Puppeteer) à l'une,
`document.storage.service.test.js` (service de stockage du GED) à l'autre, la
première ayant tourné pendant que d'autres mesures occupaient la machine.

C'est **un symptôme de contention, pas une régression fonctionnelle** — et c'est
pire pour ce qui vient. CH-2 à CH-6 posent des suites bloquantes en intégration
continue au-dessus de ce socle : une suite instable y rejette des commits sains,
et la première réaction d'une équipe devant un rouge intermittent est de cesser
de le lire. **À stabiliser avant CH-2**, pas pendant.

---

*Fin du document. Mise à jour obligatoire du §0 et de la colonne « État » de la
phase concernée à chaque commit qui touche cette feuille de route.*
