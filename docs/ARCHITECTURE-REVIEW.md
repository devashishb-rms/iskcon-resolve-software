# Progress since the review (13 Nov 2026)

| ID | Finding | Status |
|---|---|---|
| H4 | Hard to maintain: dense, global, unlinted, no CI | **Mostly done.** Code formatted with Prettier (longest line in `visitor.js` 2,759 to 855 characters); ESLint with a cross-file global check that reads the shared browser scope from the code; `npm run check` runs everything; GitHub Actions workflow added (not yet seen running on GitHub); `api.js` (1,800 lines) split into `server/api/` (shared kit plus seven route files). Still open: ES modules for the front end, and splitting the largest page templates |
| M4 | Light schema constraints, few indexes | **Partly done.** Nine indexes added (migration 3). Foreign keys and CHECK constraints are not added: SQLite needs a table rebuild for that, and several tables are deliberately unlinked for privacy |
| M5 | Minimal migration framework | **Done.** Ordered steps, an automatic copy of the database first, each step in its own transaction, rolled back and refused to start on failure; tested |
| M10 | Observability is `console.log` | **Done for requests.** One JSON line per API request (id, method, route, status, time) that provably never holds an IP, query string, cookie or token; `X-Request-Id` header; health check reports schema version. Still open: error tracking and metrics |
| S2 | No audit trail | **Done.** `audit_log` records which administrator did what to whom and when (never visitor data), shown in Admin > Activity, kept 400 days |
| S3 | Sessions last 7 days, no idle timeout | **Partly done.** Project Manager and Director are signed out after 12 hours idle. Still open: "sign out everywhere", a new-device alert |
| S14 | Stored script injection mitigated but untested | **Done for the main screens.** A browser test puts HTML into names, biographies and offers and checks nothing becomes page elements on the visitor panel, the admin panel or the offers list |
| M2/M3 | Logic spread across layers; implicit state machines | Not started |
| M6 | Fixed UTC offsets instead of time zones | Not started |
| M7 | Localisation about 10% done | Framework built earlier; text not yet moved into it |
| M1 | HTML built by string concatenation | Not changed; now covered by the hostile-input test above |
| H1, H2, H3 | Off-server backup, monitoring, security review | Health check and an on-server watchdog done; S3 copy needs a bucket; no external review yet |
| S1, S4, S5, S6 | Admin second factor, automatic OS updates, nginx limits, backup encryption | Not started (need decisions or server access) |

---

# Architecture and design review (13 Nov 2026)

Scope: the whole repository as of commit 82474eb. Method: read the code, measured size and coupling, compared against common practice. Severity: **H** fix before real users / scale, **M** fix within a few months, **L** nice to have.
This is a review of fitness for purpose too: ISKCON Resolve is a low-volume, high-confidentiality service (tens of ombuds, perhaps hundreds of bookings a month). Several "not scalable" choices below are the right call at that volume; they are marked as such, with the trigger that would change the answer.

## 1. What is sound (keep it)
| Area | Why it is good |
|---|---|
| Privacy by construction | No visitor identity in the schema; token stored only as a hash; surveys/counters unlinked; annual report reads a view with no ombuds or exact dates and suppresses counts under five in code. Each rule has a test. This is the real architecture of the product and it is better than most. |
| Few moving parts | One Node process, SQLite, nginx. No runtime dependencies means no supply-chain exposure and nothing to patch except Node. Right for this scale. |
| Single source for reference data | `data.js` read by browser and server; one place to change a list. |
| Config-as-data | `forms.json` (validated), `settings` table, `locales/*.json` with a build step and stale detection. |
| Migrations | Versioned by `PRAGMA user_version`, run once, tested. |
| Test pyramid | API tests, real-browser flows, axe accessibility in light and dark, a test that catches duplicate globals, perf budget. |
| Operability basics | Daily consistent backup with a verification script, systemd unit, one-command deploy that runs tests first, backup before risky releases. |

## 2. Findings

### High
**H1. No off-box backup, no tested restore.** Backups sit on the same disk as the database (`/var/lib/iskcon-resolve/backups`). A lost instance or volume loses the service *and* its backups. The encryption key is deliberately outside backups, which is right, but nobody has run a restore. *Fix:* nightly copy to a private S3 bucket (SSE, versioning, lifecycle 30 days, separate IAM role that can only PutObject); do one restore rehearsal and record it; set an EBS snapshot schedule as a second layer.

**H2. Single point of failure with no monitoring.** One t3.micro, one process. If it dies at 3 a.m. nobody knows; there are no alerts, no uptime check, no log shipping (journald only, rotated locally). *Fix:* external uptime probe on `/api/health` (UptimeRobot-class), CloudWatch alarm on instance status and disk, an email alert on process restart. This is the highest value for the least effort. Full HA is not warranted yet.

**H3. Unreviewed security posture.** No penetration test or formal review; no dependency/CI scanning; staff login has rate limiting but no account lockout/alerting on repeated failures; no 2FA for password logins (Google sign-in only, by decision). Admin accounts are the only route to personal data (legal names, photos). *Fix:* a focused external review of auth, session handling, file upload (photos), and the OAuth flow before launch; alert on admin login from a new country; make 2FA mandatory for director/PM (TOTP) when passwords are used.

**H4. Source code is hard to maintain: dense, global, unlinted.** `visitor.js` has lines up to 2,759 characters and `onboard.js` 847; `api.js` is a 714-line file of route closures with 360-character lines. All front-end code shares one global scope (this project has already hit it three times: `clone`, `closeForm`, `CCAT`). There is no linter, formatter or type checking, and no CI: tests run only when someone remembers (`deploy.sh` does run the API tests). A new volunteer will struggle. *Fix, in order of payoff:* (1) CI on every push (GitHub Actions: tests:scripts, api, locales, a11y, e2e); (2) Prettier + ESLint (no-undef, no-redeclare catches the global-scope class of bug); (3) convert front-end scripts to ES modules (`<script type="module">`, no bundler needed) so names are scoped and the "combined bundle" hack goes away; (4) split `api.js` by domain (booking, tickets, staff, onboarding, records, reports, admin) with a small router.

### Medium
**M1. Rendering by HTML string concatenation.** About 1,900 template interpolations, 343 `esc()` calls, 9 `innerHTML` writes. Safe only if every interpolation of user-controlled data is escaped, and a missed one is stored XSS (the CSP helps but is not a substitute). Nothing enforces the escaping. *Fix:* a tagged template helper that escapes by default (`html\`...\``) with an explicit `raw()` escape hatch; add a test that renders hostile strings (ombuds bio, survey comment, concern text) through every view; keep the strict CSP. A framework is not required.

**M2. Business logic is spread across layers.** Matching and ranking run in the browser (deliberately, for privacy), availability rules exist on the server, and some validation lives twice (client for friendliness, server for truth). The risk is drift. *Fix:* keep the matching in a pure, shared module with unit tests (it is data in, ranking out); document which rules are authoritative on the server (slot, 48h, limits, exclusions: already so).

**M3. Domain model implicit in route handlers.** There is no service layer: handlers query SQL directly. Fine at 700 lines, painful at 3,000. State machines (booking: booked/held/done/cancelled/generalised; ombuds: invited/draft/pending/live/paused/offboarded) are encoded as strings in many places. *Fix:* one `bookings.js` and one `staff.js` module owning transitions with a table of allowed moves and tests per transition.

**M4. Schema and data constraints are light.** Only 3 indexes; few CHECK constraints or foreign keys; JSON stored in text columns (`issues`, `handled_as`, `exp_cats`, `pending`, `draft`) that cannot be queried or constrained and are parsed with try/catch that swallows errors. Fine now; reports will get slow past tens of thousands of cases and a bad JSON value fails silently. *Fix:* turn on `PRAGMA foreign_keys`, add CHECKs for enumerations, add indexes on `contacts(ombuds_id, slot)`, `contacts(state)`, `cases(date_closed)`; normalise multi-value fields into join tables when reporting needs them. Do this behind the migration framework.

**M5. Migration framework is minimal.** One `if (v < 2)` block. It works for two versions; by ten it becomes a tangle. *Fix:* an ordered array of migration functions, each in a transaction, version stored after success; a pre-migration automatic backup; a test that runs every migration from an old fixture database.

**M6. Fixed UTC offsets for time zones.** Daylight saving is not modelled. Twice a year, a slot shown in a region's local time is an hour out for part of the world. This is a correctness bug waiting for a date. *Fix:* store slots as UTC, store ombuds' IANA zone (`Asia/Kolkata`), compute with `Intl`/`Temporal`. Schedule before the first DST change of an active region.

**M7. Localisation is 10% done.** 33 strings externalised of roughly 7,800 words of copy plus emails, forms and ticket. The spec requires all of it and human translation of consent copy. (Framework added today; extraction is the cost.)

**M8. Email is a synchronous, in-process SMTP client with a table-backed job queue.** Reasonable and dependency-free, but: no retry/backoff policy documented, no dead-letter view, failures are only in the log, and Gmail SMTP has sending limits and can lock the account on abuse. *Fix:* a visible failed-jobs list in Admin; exponential backoff; move to a transactional provider (SES) when volume or deliverability matters; SPF/DKIM/DMARC for the sending domain (needs a real domain: see L1).

**M9. Google API coupling.** Meet links and sign-in depend on one Gmail account and a refresh token held in an env file. If the token is revoked or the account is locked, bookings silently fall back to Jitsi links. *Fix:* alert when the fallback is used; document token renewal; consider a Google Workspace service account rather than a personal Gmail.

**M10. Observability is `console.log`.** No structured logs, request IDs, metrics or error tracking. Privacy forbids logging identity, so logs need an allow-list of fields. *Fix:* a tiny logger (JSON lines: time, route, status, duration, error class: never bodies or tokens) and a `/api/health` that also checks the database and the mailer (today it returns `ok` without checking anything).

**M11. Stale artefacts in the repository.** `Dockerfile`, `docker-compose.yml`, `nginx.conf` date from the static prototype: they build an nginx image that serves `public/` only, with no Node server or API, so they do not match production. Two deployment descriptions invite the wrong one being used. *Fix:* delete or update; keep `deploy/` as the single description; add the real nginx site config to `deploy/`.

### Low
**L1. No real domain.** A `sslip.io` name depends on a third party, looks untrustworthy for a confidentiality product, and blocks proper email authentication. Buy a domain.
**L2. Rate limiter is in-memory and per process.** Correct for one process and for privacy; it resets on restart and does not work across multiple instances. Note it, do not change it until you scale out.
**L3. SQLite and one process limit horizontal scale.** Right today (single writer is fine at this volume, and `node:sqlite` is synchronous, which is simple and quick). Triggers to revisit: sustained more than about 50 writes/second, a second server for availability, or a need for point-in-time recovery. Then move to PostgreSQL (RDS) behind the same module boundaries, which is much easier after M3/M4.
**L4. `node:sqlite` is still an experimental Node module.** The API may change between Node releases. Pin the Node version in the service and the deploy script, and run the tests on upgrade.
**L5. Caching and asset pipeline.** One combined, hashed, gzip bundle is good; there is no minification and no image optimisation for ombuds photos (check size limits and resizing on upload).
**L6. API contract is implicit.** No schema, no versioning, no generated docs. If a second client (mobile app) ever exists, add OpenAPI and a `/api/v1` prefix. Input validation is hand-written per route; a small schema validator would reduce gaps.
**L7. Accessibility is automated only.** axe catches about a third of issues. Do the screen-reader and keyboard pass with real users (a backlog item already).
**L8. Demo mode lives in the production code path.** `staff.js`/`ombuds.js` and `?demo` add code, tests and a second set of behaviour that must be kept alive. Once the live product is accepted, move the demo into its own folder or branch.

## 3. Anti-patterns present
- **Global mutable state on the front end** (`S`, `LV`, shared global functions). Mitigation: modules (H4).
- **String-built HTML and SQL fragments.** SQL uses prepared statements throughout (good); a few dynamic column lists (`KEEP_OPEN_CASE`) are built by concatenation from constants: keep them constant, never from input.
- **God files.** `api.js`, `visitor.js` (M3, H4).
- **Magic strings for state and enumerations.** (M3.)
- **Swallowed errors** (`try { JSON.parse } catch { return [] }`). Hides data corruption (M4).
- **Dead/duplicate deployment files.** (M11.)
- **Test fixtures that depend on organisation content.** Already fixed with `EMPTY_FORMS`.

## 4. Extensibility: how easy is it to add things today?
| Change | Effort now | Note |
|---|---|---|
| New location/issue/language/skill | Trivial (one list), migration if meaning changes | Good |
| New survey question or ended-as value | Trivial (`forms.json`) | Good |
| New organisation setting | Trivial (`DEFS`) | Good |
| New role | Medium: role checks are scattered strings | Centralise a permissions table (M3) |
| New report | Medium: add query + UI + suppression | Suppression is reusable; keep going through `publish*` |
| New language | Medium once strings are extracted; large before | M7 |
| Second deployment / another organisation | Hard: organisation content is in `data.js`, copy is hard-coded | Needs the localisation extraction and a config layer |
| Mobile app | Hard until the API is specified | L6 |
| Move to Postgres | Hard now (SQL in routes, JSON columns) | M3, M4 first |

## 5. Suggested order of work
1. **Before launch (days):** H1 (off-box backup + restore rehearsal), H2 (uptime alert), L1 (domain), M11 (remove stale files), replace sample ombuds, H3 (security review scheduled).
2. **First month (about a week of effort):** H4 steps 1 and 2 (CI, lint/format), M10 (structured logs, richer health), M5 (migration runner), M4 (indexes, foreign keys, CHECKs).
3. **Quarter:** H4 steps 3 and 4 (modules, split api), M1 (escaping helper), M2/M3 (service layer, state tables), M6 (time zones), M7 (full localisation), M8/M9.
4. **Only if growth demands it:** L3 (PostgreSQL), L6 (API spec), a second instance.

## 6. What I would not change
Keep SQLite, one process, no framework, no runtime dependencies, matching in the browser, hash-only tokens, suppression in code. Resist adding a message broker, microservices, an ORM or a front-end framework: each adds surface area and risk to a confidentiality product with this volume, for no present benefit.
