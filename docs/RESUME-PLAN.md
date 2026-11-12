# Plan: finish option C (optional visitor email) and the taxonomy update

## Context
The build specification is final (the sponsor's call has happened and changed nothing). Two items from `docs/GAP-ANALYSIS.md` were approved and are half-built:

1. **Option C**: the private ticket link stays the main path; an *optional* "email me my ticket" box adds the spec's emails (confirmation, "moved", morning-after, three-week). The server half is written and tested: `server/crypto.js`, `server/mail.js`, `server/emails.js`, new tables `contact_details` and `email_jobs`, changes in `server/api.js` and `server.js`. The browser half is not.
2. **Taxonomy update** (spec 3.2 and 3.3): 13 locations, 9 issue categories ending in "Other", 8 ways a case was handled. Nothing is changed yet.

Decisions recorded from the user this session:
- Spec is final. Option C approved. Taxonomy update approved.
- **Locations: use the 13 listed.** The spec says fourteen but lists thirteen; keep the list in one editable place.
- **SSH stays open to 0.0.0.0/0. The sample ombuds stay live.** No action on either.
- Email is dormant in production until SMTP credentials exist: the site must not offer the email box when the server has no mailer (`/api/auth/config` returns `mail:false`).

Nothing below has been deployed. The last production deploy was the intake (commit `b35f264`).

## Step 0: diagnose the hung API test run
The last `node --test tests/api.test.js` run exceeded 120 s and its output file is empty. Most likely an assertion failed in the new email test before `s2.close()`, leaving a server open so the runner never exits.
- Wrap the body of the email test in `try/finally { s2.close() }` (`tests/api.test.js`, end of file).
- Run with `node --test --test-timeout=60000 tests/api.test.js`, read the real failure, fix the code or the test.
- Expected result: 18 tests plus any added, all passing.

## Step 1: browser half of option C
Reuse the existing patterns; do not add a framework.
- `public/js/core.js` `freshFlow()`: add to `d`: `cname:'', cemail:'', cplain:true`.
- `public/js/live.js` `liveStart()`: read `api('/auth/config').mail` into `LV.mail` (it already reads `.google`).
- `public/js/visitor.js` `vConfirm()`: when `LIVE && LV.mail`, add a clearly optional card "Email me my ticket": name (any name), email, a "plain subject line" checkbox (default on), with the spec's anonymity note ("any name, make a new address, keep it"). Bind with the existing `data-model="flow.d.cname"` pattern. Error slot `flow.err.cemail`.
- `public/js/live.js` `LACT.book`: if the email is non-blank, validate it (simple pattern) and send `contact:{name,email,plain,tz:Intl.DateTimeFormat().resolvedOptions().timeZone}` plus `uiLang:S.lang`. Blank means exactly today's request.
- `public/js/live.js` `livePTicket`: when `d.email` is present show "We emailed your ticket to h***@example.org. Keep that address or this link" and a **Remove my email** button (`LACT.removeEmail` calls `POST /api/ticket/remove-email`, then refreshes `LV.tk[tk]`). When absent, today's wording.
- New route `#again/<ombudsId>` (target of the morning-after email): in `liveRender`, set `S.flow` with that ombuds (copy the field setup in `LACT.reschedTicket`), step `'time'`, then `go('book')`. If the person is no longer live, fall back to `#book` with a short notice.
- `public/js/visitor.js` `pPrivacy()` "Booking" row, the FAQ lines that say "we cannot write to you", and the ticket "what the system stored" table: show the optional-email wording only when `LV.mail`, so the text is always true.
- Tests in `tests/live.e2e.js`: start the main server with an injected capturing mailer; assert the box is shown, a booking with an email shows the masked address on the ticket, the confirmation was captured, Remove email works, a blank box books as before; start a second server without a mailer and assert the box is absent.

## Step 2: taxonomy update (spec 3.2 and 3.3)
`public/js/data.js` is the single source; `server/db.js` `loadReference()` reads it, so server and browser stay in step.
- **REGIONS** to the 13 listed, ids `inN, inW, inS, inE, na, lac, sa, eu, rca, me, asia, af, aus`, each with `rep`: India, Americas, Europe (includes Russia & Central Asia), Rest of Asia & Middle East, Africa, Australasia. Update `REP_REGIONS` to those six names.
- **CATS** to nine: remove "Child protection and safeguarding"; Facilities becomes slot 7 (index 6), Organisational development index 7, add "Other" index 8 (single sub-item "Other"). Merge-duplicates already done in the data.
- **SERVICES**: add "Referred to the Child Protection Office" (8th).
- Sample ombuds in `data.js` (`OMBUDS`, `EXTRA`): move `reg`/`exR`/`expCats` to the new ids and indices (usc to na, ru to rca, sea to asia, o5 oth to aus, o11 oth to me, o8 to sa). Demo seed weights in `seedAll` (`regW`, `rq`, `catW`, `svcW`) get the new keys and lengths. Fix the stray `'lac'` at `public/js/core.js:48`.
- **Server migration** in `server/db.js` `migrate()`, guarded by `PRAGMA user_version` (run once): remap `staff.reg`, `staff.exr`, `staff.exp_cats` (index 6 dropped, 7 to 6, 8 to 7), the same fields inside `staff.pending` and `staff.draft` JSON, and `anon_users.region` (old `oth` to empty). Delete old `q_reg_*` and `q_cat_*` counters (their meaning changed; production holds almost none). Backfill the sample rows from `data.js`.
- **Tests that assert the old lists**: `tests/e2e.js` lines about 238, 516, 554 (region ids) and 427 to 433 ("12 locations, 7 resolution options, 61 issues" becomes 13 locations, 8 options, recount issues); `.acch` count stays 9. `server/api.js:184` re-check. Add an API test that the migration maps a pre-migration database correctly.
- Update `README.md` reference-data lines and `docs/GAP-ANALYSIS.md` statuses.

## Step 3: verification (all must pass before any deploy)
1. `node --test --test-timeout=60000 tests/api.test.js` (API, including the email and migration tests).
2. `node tests/e2e.js` (the original 59 demo checks, with updated reference-data assertions).
3. `node tests/live.e2e.js` (live browser flow, now including the email box).
4. Manual end-to-end locally: start `DB_PATH=/tmp/x.db node server.js` with a fake SMTP-less mailer injected via a one-off script; book with and without email; open `#again/<id>`.
5. Real SMTP is **not** testable without credentials; `scripts/mail-test.js` (new, tiny) will send one test message once `SMTP_*` is set.

## Step 4: deploy (needs the user's explicit go-ahead at that moment)
- Take a database backup first: `sudo -u resolve sqlite VACUUM INTO` via a one-line node command, since the taxonomy migration rewrites rows.
- `deploy/deploy.sh`; then read-only smoke checks (health, panel shows the new regions, intake still ranks).
- Email stays dormant until the user sets `SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS MAIL_FROM` in `/etc/iskcon-resolve.env` and restarts the service. For the organisation's Gmail account (`iskcon.resolve.consult@gmail.com`) use an app password with `smtp.gmail.com:465`. I will write these steps into `docs/STATUS-AND-BACKLOG.md`.

## Step 5: records
Commit each step to branch `live-sqlite-onboarding`. Update saved project notes with: option C approved and built; locations decision (13); SSH open and samples live by choice; spec final.

## Out of scope for this plan
Localisation of the email templates (English only for now; the template shape allows one block per locale), the survey rewrite (decision 2 still open), live records and reports, no-JavaScript path, roles, onboarding additions. These follow in the order given in `docs/GAP-ANALYSIS.md`.
