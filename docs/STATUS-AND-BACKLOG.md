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

## Done and tested (16 API tests, 13 live browser tests, 59 demo tests)
- Anonymous visitor booking: choose person, time, confirm; private ticket link; cancel; one-step reschedule; survey; concern form; "nothing suits" counter.
- Ticket token stored only as SHA-256; no name, email, phone or IP stored; 30-day purge of exact time, ticket and video link; double-booking impossible (unique index); 48h/5-week/60+20-minute/monthly-limit rules enforced on the server.
- Staff sign-in (email + password, scrypt, rate-limited, HttpOnly session cookie).
- Ombuds onboarding per docs/ISKCON-Resolve-ombuds-onboarding.pdf: PM invites, private single-use link, 6-step wizard (draft saved on the server), account creation, approval queue with field-by-field diff, send back with reason, pause/resume, coverage view.
- Skills, experience (incl. experience areas), and weekly availability in onboarding, editable later on the Profile and Schedule pages; per-date overrides, day off, week away; availability and monthly limit apply at once, visible profile changes wait for approval.
- Legal name admin-only (test proves it never reaches visitors).

## Needs a decision or setup from you
1. **No admin login exists yet.** Create one on the server (see below) and choose the email.
2. **Google Meet links** (account iskcon.resolve.consult@gmail.com): until set up, bookings get a private Jitsi link. Needs a Google Cloud project, OAuth desktop client, then `node scripts/google-auth.js` (still to be written) and GOOGLE_* values in `/etc/iskcon-resolve.env`.
3. **"Continue with Google" for ombuds**: needs a Google Cloud *web* OAuth client with redirect `https://13-211-69-125.sslip.io/api/auth/google/callback` (Google may refuse the sslip.io domain; a real domain is better) + GOOGLE_OAUTH_CLIENT_ID/SECRET + PUBLIC_URL in `/etc/iskcon-resolve.env`. Code is written, untested against Google.
4. ~~Matching by skills~~ **DECIDED (yes, 12 Nov):** optional fixed-choice question (the nine issue groups, no free text) that only ranks ombuds by experience, never filters; skippable; counted as an independent counter, never stored with a booking.
5. **Sample ombuds are bookable** (marked "Sample"). Pause them as real ombuds are approved.
6. **SSH is open to 0.0.0.0/0** (rule sgr-09edffe76f18dd8ac). Restrict or remove when done.

Create an admin on the server:
`ssh ec2-user@13.211.69.125 "cd /opt/iskcon-resolve && sudo -u resolve env DB_PATH=/var/lib/iskcon-resolve/resolve.db /opt/node22/bin/node scripts/create-user.js <email> pm 'Project Manager'"` (prints a one-time password).

## Backlog
- [ ] **Read `docs/ISKCON-Resolve-build-specification with VV edits.docx` and implement every requirement** (gap analysis first; may mean restructuring the codebase). NOT STARTED.
  - **Scope decided (12 Nov): booking service and records ONLY.** The Google Workspace setup in part 1 (discussion spaces, shared drives, organisation-wide settings, email accounts) is out of scope. Still check part 1 for what the software itself must support: calendars, the two inboxes, recurring reports, ombuds onboarding and offboarding, retention.
- [x] Visitor intake (two optional questions) + ranked matching: DONE, tested, committed; not yet deployed to the server.
- [ ] **"Assign me an ombuds" path** (sponsor summary: visitors either get assigned an ombuds OR browse bios). Only browse/narrow exist today.
- [ ] Sponsor's summary is part of the requirements scope together with the DOCX (see memory: sponsor-requirements-summary). The spec is FINAL: the sponsor's call with the ombuds expert has happened and reconfirmed scope and specs, with no changes.
- [ ] Ombuds closing form, case records, mentor prompt, annual report, inboxes, access levels, in the live version (still demo-only).
- [ ] Real invitation email (needs an email service; today the PM copies the private link).
- [ ] scripts/google-auth.js for the Meet account; test Meet and Google sign-in end to end.
- [ ] Daylight saving (fixed UTC offsets today); named time zones.
- [ ] Review-first vs approve-first policy; legal-name retention rule (PDF section 7).
- [ ] UI/UX refinement passes (each iteration): booking flow polish, a11y audit with a screen reader, Firefox/Safari/real phone testing, translations for the live screens.
- [ ] Repeatable deploy script (`deploy/deploy.sh`); commit to git (nothing committed yet).
- [ ] Move Docker/nginx static files in the repo to match the new architecture.
