# ISKCON Resolve: status and backlog (12 Nov 2026)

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
