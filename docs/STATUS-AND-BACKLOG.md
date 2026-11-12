# ISKCON Resolve: status and backlog

## >>> RESUME HERE (checkpoint, 12 Nov 2026, evening)
**Git:** branch `live-sqlite-onboarding`, tag `checkpoint-2026-11-12`, working tree clean. Nothing is half-edited.
**Production** (https://13-211-69-125.sslip.io) runs the commit `b35f264` build: live booking, onboarding, intake with ranked matching. It does NOT yet have the email server code or the taxonomy update.
**Tests at the checkpoint:** 18 API tests, 14 live browser tests, 59 demo tests, all passing (the browser tests were last run before the email server half; rerun them).

**What was in progress:** option C (optional "email me my ticket") and the taxonomy update.
- Done and committed (`2e79ab5`): server half of option C: encrypted contact storage, SMTP sender, four email templates, scheduling, removal on cancel/delete/purge, tests.
- **Next, in order, exactly as in `docs/RESUME-PLAN.md`:**
  1. Browser half of option C. Code is located: `public/js/visitor.js` `vConfirm()` (line ~148, add an optional card after the "Nothing to type" callout), `public/js/live.js` `LACT.book` (line ~71, add `contact` and `uiLang` to the `/book` request), `livePTicket` (line ~94, show masked email + "Remove my email" button; the API returns `ticket.email` as `h***@example.org` or null), `liveStart` (line ~42, read `mail` from `/auth/config`), new `#again/<ombudsId>` route (target of the morning-after email), privacy wording shown only when `LV.mail`, and tests in `tests/live.e2e.js`.
  2. Taxonomy update: 13 locations (ids `inN, inW, inS, inE, na, lac, sa, eu, rca, me, asia, af, aus`), 9 categories ending in "Other" (child protection removed), 8 "handled as" options; sample ombuds remapped; server migration guarded by `PRAGMA user_version`; update the tests that assert the old lists (`tests/e2e.js` ~238, 427-433, 516, 554).
  3. Run all three test suites, then take a database backup and deploy with `deploy/deploy.sh` **only after asking the user**.
- Email stays dormant in production until `SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS MAIL_FROM` are set in `/etc/iskcon-resolve.env` (for the organisation Gmail: an app password with `smtp.gmail.com`, port 465) and the service is restarted.

**Decisions made so far (all final):** the spec is final; option C approved; skills-based matching approved as ranking only; scope is the booking service and records only (Workspace setup out); locations: use the 13 listed (the spec says 14 but lists 13); **SSH stays open to the internet and the sample ombuds stay live, both by the user's choice**.

**Credentials and access:** server `ec2-user@13.211.69.125` with `~/.ssh/iskcon-saas`; admin login for the user's account email was created on the server (password was shown once; change it under Account).

**Survey decision (user, 12 Nov):** build BOTH survey options and keep them handy to switch between; the sponsor will choose later. Option 1 = the current 10-question Ombuds Services Survey. Option 2 = the spec's end-of-call survey (4 fields) + three-week survey (15 fields + optional comment). Plan: survey questions as data, one setting `survey_variant` (`ten` or `spec`), a switch on the Project Manager's admin panel, anonymous and unlinked to bookings in both; emails link to whichever is active. **Needs from the user: the 19 questions for option 2** (not in the DOCX; they are in the companion 'Forms and reports' document).

**No-JavaScript decision (user, 12 Nov):** NOT a launch requirement. The no-JS booking path is dropped; acceptance test 4 is waived; keep the "needs JavaScript" message and do the 3G performance pass. Estimate reduced by about 5 to 7 days.

**Mentor/trainee decision (user, 12 Nov):** build both tiers as an OPTIONAL feature, off by default; the sponsor decides later. Plan: a small `settings` table (key/value) and an "Options" tab in the Project Manager's admin panel with two switches: `survey_variant` (ten | spec) and `mentor_tiers` (off | on). With `mentor_tiers` off the system behaves exactly as today (roles: ombuds, pm, director). With it on: trainee and mentor roles, mentor assignment at onboarding, mentee counts / wellbeing flags / third-conversation flag visible to the mentor only, trainee bookings hidden.

**Two-step sign-in decision (user, 12 Nov):** only via Google sign-in/OAuth (the person's own Google 2-step). No TOTP for password users. Note: password sign-in therefore has no second step; the Project Manager should invite people to use Google sign-in. A later option, if wanted: a per-account switch "Google sign-in only" that disables the password.

**User's to-do (said they will do it within a few hours of 12 Nov):** (a) Gmail app password for the organisation account, (b) Google Cloud setup for Meet links, (c) Google Cloud web client for 'Continue with Google'. Step-by-step: `docs/SETUP-GOOGLE-AND-EMAIL.md`; helper scripts `scripts/google-auth.js` and `scripts/mail-test.js`. When the user says 'done', test email, Meet and Google sign-in on the server (clean up any test booking).

**Still open (needs the user):** the remaining questions in `docs/GAP-ANALYSIS.md` (nothing else blocking; see the list below), plus the Google Cloud setup for Meet links and Google sign-in.

---


## Live now: https://13-211-69-125.sslip.io
Node 22 + SQLite behind nginx (service `iskcon-resolve`, data in `/var/lib/iskcon-resolve/resolve.db`, daily backups kept 14 days).
Add `?demo` to the address for the old self-contained sandbox.

## Done and tested (18 API tests, 14 live browser tests, 59 demo tests)
- **Deployed:** anonymous booking (choose person, time, confirm), private ticket link, cancel, one-step reschedule, survey, concern form, "nothing suits" counter; the visitor intake with two optional questions and experience-ranked matching; staff sign-in (email + password); ombuds onboarding (invite, 6-step wizard, approval queue, send back, pause/resume, coverage); profile and schedule pages with per-date overrides; admin login created.
- **Deployed 12 Nov 17:37 (dormant until SMTP is configured):** the optional visitor email (encrypted contact, SMTP sender, four email templates, scheduling, removal on cancel/delete/purge, the confirm-screen card, masked address and remove button, `#again/<person>` link). Also the taxonomy update (13 locations, 9 categories, 8 resolution options) with its one-time migration.
- **Written, not yet exercised against Google:** Google sign-in, Google Meet link creation, `scripts/google-auth.js`, `scripts/mail-test.js` (need the user's credentials).
- Privacy properties are tested: no name/email/IP stored by default, token stored only as a hash, 30-day purge, no key between surveys and bookings, legal name never reaches visitors.

## Decisions made (all final)
Spec is final · option C (ticket link primary + optional email) · skills matching = ranking only · scope = booking service and records only (Workspace setup out) · 13 locations as listed (spec says 14) · **SSH stays open, sample ombuds stay live (user's choice)** · surveys: build BOTH variants, switchable · no-JavaScript path: NOT required · mentor/trainee tiers: build as OPTIONAL, off by default · two-step sign-in: Google sign-in only, no TOTP.

## Waiting on the user
**Missing from the spec (checked: not in the DOCX, not in the data-collection document in the project folder).** Both are probably in the companion "Forms and reports" document (spec 6.4):
- The **five `ended_as` values** for the closing form (the spec says enum(5) but never lists them). Blocks the live closing form (item 6).
- The **19 survey questions** (4 end-of-call + 15 three-week). Blocks item 5.
- Also useful: the exact fields of the end-of-call report and each report section (item 7).

1. Gmail app password, Google Cloud (Meet) and Google Cloud web client: follow `docs/SETUP-GOOGLE-AND-EMAIL.md`, then say "done" (never paste secrets into chat).
2. The spec's 19 survey questions (end-of-call 4 + three-week 15) from the companion "Forms and reports" document.
3. Permission to deploy when the next batch is ready (I always ask first).

## BACKLOG, in the order to do it (estimate about 56 to 84 working days in total; see docs/GAP-ANALYSIS.md)
**Next (the resume point)**
1. ~~**Browser half of the optional email**~~ **DONE 12 Nov (commit ccc5555)**; originally:  (plan in `docs/RESUME-PLAN.md`, step 1): "email me my ticket" card on the confirm screen, masked address + "Remove my email" on the ticket, `#again/<ombudsId>` route, privacy wording only when email is on, live browser tests with a fake mailer.
2. ~~**Taxonomy update**~~ **DONE 12 Nov (uncommitted until the next commit; see git log)** (RESUME-PLAN step 2): 13 locations, 9 issue categories ending in "Other" (child protection removed), 8 "handled as" options, sample ombuds remapped, one-time server migration, update old-list assertions in `tests/e2e.js`.
3. ~~Test and deploy~~ **DONE 12 Nov 17:37.** Backup taken first (`/var/lib/iskcon-resolve/backups/pre-taxonomy-202611121736.db`), deployed, migration ran (user_version 2), checked read-only. Production now = commit 8338642. Email card hidden until SMTP is configured.

**Then, in this order**
4. ~~Shared **settings table + Options tab**~~ **DONE 12 Nov (commit below, not yet deployed)**; two options listed (survey variant, mentor tiers), unbuilt choices shown disabled:  in the admin panel (holds the survey switch and the mentor-tier switch).
5. **Surveys: both variants**, switchable (current 10-question; spec's 4 end-of-call + 15 three-week). Needs the 19 questions.
6. **Live records: MOSTLY DONE 12 Nov (not yet deployed).** Done: tables `cases` and `conversations` (fixed choices, no free text, no identifying columns), the ombuds' **Records** tab (end-of-conversation report; "someone I have spoken with before" links a returning visitor's contact to the open matter; mentor question required from the third conversation; closing form with issues, the four risk questions (triggers nothing), what you did, optional impacts, hours, and the destroyed-notes confirmation), server-side validation and ownership checks, open matters survive the 30-day purge. Tests: API, live browser, accessibility (workspace tabs and forms scanned light and dark). **Still to do: the `ended_as` question (the five values are not in the spec: fill `ENDED_AS` in `public/js/data.js`; the form shows the question as soon as the list has values).** Mentor-only views of wellbeing flags wait for item 8. Original:  cases and conversations tables, the 4-step closing form, mentor prompt at conversation 3, risk rule (triggers nothing), wellbeing flag, notes-destroyed confirmation, "same visitor" linking.
7. **Live reports:** capacity dashboard, funnel review, annual report with suppression below five enforced in the query, safe report views (no ombuds_id, no exact dates), "what the report can never say".
8. **Mentor and trainee tiers (optional, off by default)**, access matrix screen, quarterly access-review checklist, offboarding flow.
9. ~~**Onboarding additions:**~~ **DONE 12 Nov (not yet deployed)**: photograph (resized in the browser, EXIF removed, approval for live ombuds, shown on profile cards), three signed acknowledgements (required at onboarding; banner for anyone who still needs to sign), yearly exclusions confirmation (banner after about 11 months; shown in the panel), invitation can be emailed when SMTP is set. **Mentor assignment waits for the optional tiers (item 8).** Original:  photograph upload, three signed acknowledgements, mentor assignment (when tiers on), annual exclusion declaration; PM invitation email through the same mailer.
10. ~~**"Assign me an ombuds"** path~~ **DONE 12 Nov (not yet deployed)**: "Choose someone for me" on the questions screen suggests the best fit (named experience first, then soonest free time), explains why, and offers "Not right? See everyone who fits". Original note:  (sponsor summary): auto-pick best fit with the soonest free time, with a "choose someone else" escape.
11. **Test Google Meet, Google sign-in and email on the server** after the user's setup (clean up test bookings).
12. ~~**Copy alignment with spec part 5**~~ **DONE 12 Nov (not yet deployed)**: compared every paragraph (83 of 104 already matched; the rest were the name/email wording, email lines, and mediation/arbitration). Added the mediation/arbitration section to How it works; home anonymity section, FAQs and email wording follow the spec when optional email is on and stay truthful when it is off. **Deliberate deviations:** morning-after and three-week emails say "a few quick questions" (the spec says three/fifteen, which is only true for the spec survey variant; the spec itself disagrees with its own 4-question end-of-call survey); the schedule@ line uses the in-app route unless SCHEDULE_EMAIL is set; the concerns page keeps the anonymous form (no concerns@ mailbox yet). Original:  (line-by-line pass), contact page addresses and auto-reply text for schedule@ and concerns@.
13. **Full localisation:** every string externalised, five locales with the language in the URL, fonts for four scripts, text expansion, localised dates, email templates in five languages, consent-copy release gate, Russian walkthrough. Needs translations from the language owners.
14. **Accessibility and performance: PARTLY DONE 12 Nov (not yet deployed).** Done: automated WCAG 2.2 AA scan (`npm run test:a11y`, axe-core, 46 screen checks light and dark, also fails on script errors): clean after fixing heading order and one empty table header; colour contrast clean. Performance (`npm run test:perf`, throttled Chromium with 4x slower CPU): first content on a good 3G link went from 1.8 s (14 requests, 138 KB) to 0.8 s (3 requests, 77 KB), 1.1 s with the HTTPS handshake; the harsh DevTools Fast 3G profile (562 ms round trip) is 1.6 s, 2.8 s with HTTPS. How: live mode serves one combined script file cached for a year (changes whenever any file changes), leaves the demo-only console out, embeds the public settings in the page, and fetches the panel in the background. **Still to do (needs a person/device):** keyboard-only pass, screen-reader pass of the booking flow, 200% zoom, a real old Android over mobile data. Optional later: HTTP/2 in nginx (one word on the listen line) to help slow links further. Original:  automated scan in the build, keyboard pass, screen-reader pass on the booking flow, 200% zoom; **3G load-time measurement on an old Android** (no-JS path is dropped).
15. **Hardening and operations. FOUND 12 Nov: nginx's access log records every visitor's IP address, request path and browser (kept 10 days, rotated daily), which contradicts the "no IP address stored" promise on the ticket page.** Proposed fix (needs the user's OK, then a quick change on the server): in `/etc/nginx/nginx.conf` set `access_log off;` (or log only status and path with no IP or browser), reload nginx, and delete `/var/log/nginx/access.log*`. Keep `error_log`. Other hardening still to do:  restore-tested backups, monitoring, a real domain name (if Google refuses sslip.io), log hygiene, rate-limit review, security review.
16. **Handover: PARTLY DONE 12 Nov.** Written: `docs/HANDOVER.md` (architecture, privacy rules and their tests, running, production server, routine work, backup and restore, cookbook, handover checklist), a rewritten README opening, `scripts/backup-check.js` (`npm run backup-check`). Still to do: process notes for the Project Manager's monthly/quarterly routine once the live reports exist, and the final credential-transfer walk-through. Original:  README and codebase guide for a volunteer developer, process notes, credential-transfer checklist, remaining acceptance tests (explicit tests for "an ombuds cannot see another's records" and "the Director has no conversation view").

**Smaller items, any time**
- Daylight saving (fixed UTC offsets today): named time zones.
- Policy questions from the onboarding PDF section 7: approve-first vs publish-first; legal-name retention rule.
- Move the repo's Docker/nginx static files in line with the new architecture.
- UI/UX refinement pass after each batch (booking flow polish, real-phone and Firefox/Safari testing).
- Optional per-account "Google sign-in only" switch (disables the password for an account).
