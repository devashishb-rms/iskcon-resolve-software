# ISKCON Resolve: handover guide

Written for a volunteer developer or administrator who has never seen this project. Read it top to bottom once; after that use it as a reference.
Companion documents: `docs/STATUS-AND-BACKLOG.md` (what is done, what is next), `docs/GAP-ANALYSIS.md` (the specification against the build),
`docs/SETUP-GOOGLE-AND-EMAIL.md` (turning on email and Google), the build specification (`docs/ISKCON-Resolve-build-specification with VV edits.docx`).

## 1. What this is, in one minute
A website where a devotee books a private video conversation with a trained, neutral ombuds. The visitor never has an account. The point of the whole design is **confidentiality**:
the system must not be able to tell who anyone is, or what was said. If you change anything, protect that first.

- **Visitor:** picks language, region, man or woman (matched in their own browser), optionally a rough kind of concern (ranks only, never filters), then a person and a time. Gets a private **ticket link** (the only key to their booking). Optionally gives any name and an email to receive emails.
- **Ombuds:** invited by the Project Manager, fills in their own profile and weekly availability, sees their bookings as numbers (never names).
- **Project Manager / Director:** invite, review and approve profiles, pause people, see coverage, switch options.

## 2. How it is built
Node 22 and SQLite (the `node:sqlite` module that ships with Node: nothing to compile, **no npm dependencies at runtime**). One process serves the static site and a small JSON API. nginx in front terminates HTTPS.

| Path | What it is |
|---|---|
| `server.js` | The server: static files, the combined script bundle, gzip, security headers, API routing, nightly jobs, daily backup |
| `server/api/` | The JSON API. `kit.js` holds the shared helpers (database, rate limit, sessions, booking logic, mail jobs, purge, dispatcher); `routes/` has one file per area: `visitor`, `account`, `join`, `profile`, `records`, `admin`, `tiers`; `shared.js` has constants and `HttpError` |
| `server/db.js` | Schema, migrations (`PRAGMA user_version`), sample data, password hashing |
| `server/availability.js` | Slot rules: 60 minutes + 20 minute gap, 48 hours minimum, 5 weeks maximum, monthly limit |
| `server/profile.js` | What an ombuds may submit; validation against the controlled lists |
| `server/settings.js` | Organisation-wide switches (survey variant, mentor tiers) |
| `server/mail.js`, `emails.js`, `crypto.js` | Sending email (SMTP, no library), the four email texts, field encryption |
| `server/meet.js`, `google.js` | Google Meet links and "Continue with Google" |
| `public/` | The whole front end: plain HTML, CSS and JavaScript, no framework, no build step |
| `public/js/data.js` | **Reference lists** (locations, issue categories, languages, skills...). The server reads this same file, so they never drift |
| `public/js/visitor.js`, `live.js`, `onboard.js` | Visitor pages and booking; the live layer; ombuds wizard, profile, schedule, admin |
| `public/js/staff.js`, `ombuds.js` | The original **demo-only** console. Not loaded in live mode |
| `tests/` | `api.test.js` (API), `live.e2e.js` (real browser, live mode), `e2e.js` (original demo), `a11y.js`, `perf.js` |
| `deploy/` | `deploy.sh` (one-command deploy) and the systemd unit |

Two modes share the same pages: **live** (when the server has an API: this is the product) and **demo** (add `?demo` to the address, or serve `public/` from any static host: the original sandbox with invented data).

## 3. The privacy rules the code enforces (and the tests that guard them)
1. **A visitor is a number.** A booking is `contact-M` plus `anonymous-user-N`, a region, a language, a time. No name, no email, **no IP address** is stored. (Rate limiting uses memory only.) **The web server's own log (decision, 13 Nov):** nginx writes a standard access log (time, page, IP address, browser), kept about 10 days. The owner decided to keep it for security and troubleshooting. So "no IP address is stored" is true of the *application* only, and the visitor-facing text says exactly that: the ticket page makes no claim about IP addresses, and the privacy page has a "Web server log" row describing the log. If the log is ever turned off, update that row. Test: `booking: ticket, one-time token...`.
2. **The ticket is the only key** and only its SHA-256 hash is stored. Nobody can look up a booking by person.
3. **Surveys and counters never link to a booking.** No shared key, timestamps rounded to the week. Tests: `survey and concern...`, `counters accept only known names`.
4. **Matching happens in the browser.** No request leaves the page while people are matched. Test: "Choose someone for me" and the intake test assert zero requests.
5. **Optional email** (only if the visitor offers one) is **encrypted** (AES-256-GCM), the key is **outside the database and its backups**, and it is deleted at 30 days, on cancel, on ticket deletion, or when the visitor removes it. Tests: `email on: ...`.
6. **30-day purge:** exact time, ticket and video link are deleted 30 days after the last conversation; the numbered rows stay. Runs at start-up and every 6 hours. Test: `delete ticket ... purge`.
7. **Legal names are admin-only** and never reach a visitor page. Test: `...legal name never reaches visitors`.
8. **No admin override, nobody can read a conversation.** No such route exists, and none must be added.
9. **No free-text field for visitors** (the survey comment and the anonymous concerns form are the two deliberate exceptions, both screened for emails and phone numbers).
Run `npm run test:api` and `npm run test:live` after any change near these. **`npm run check`** runs everything (lint, format, script names, locales, API, demo, live, accessibility); `npm run check:fast` skips the browser tests. GitHub Actions runs `check` on every push.

## 4. Running it
```
node -v                      # needs 22.13 or newer
npm install                  # only for the tests (Playwright, axe-core); the server needs nothing
npm start                    # http://localhost:8080, database at ./data/resolve.db (created on first run, with 12 sample ombuds)
node scripts/create-user.js you@example.org pm "Project Manager"   # prints a one-time password
npm run test:scripts && npm run test:api && npm run test:live && npm test && npm run test:a11y   # all must pass (test:scripts catches two script files defining the same name)
npm run test:perf            # page-load measurement under throttled network and CPU
```
Environment (production values live in `/etc/iskcon-resolve.env`, mode 600, read by systemd):

| Variable | Purpose |
|---|---|
| `PORT`, `HOST`, `DB_PATH` | Where to listen and where the database is (set by the service file) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Turns on booking emails and emailed invitations. Without them the email box is not offered at all |
| `SCHEDULE_EMAIL` | Optional: the scheduling mailbox named in the booking email |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | Real Google Meet links (otherwise a private Jitsi link) |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `PUBLIC_URL` | "Continue with Google" for staff |
| `RESOLVE_DATA_KEY` | Optional 32-byte base64 key for the email encryption; otherwise a key file `resolve.key` is created beside the database |

## 5. The production server
Amazon Linux 2023 on a t3.micro in `ap-southeast-2`; address `https://13-211-69-125.sslip.io` (a name that points at the IP; a real domain is advisable, see the backlog).
- App: `/opt/iskcon-resolve` (replaced on each deploy), service `iskcon-resolve` (`systemctl status|restart`, logs `journalctl -u iskcon-resolve`), runs as the unprivileged `resolve` user, Node at `/opt/node22`.
- Data: `/var/lib/iskcon-resolve/` (`resolve.db`, `resolve.key`, `backups/`), private to `resolve`.
- nginx proxies everything to the app on `127.0.0.1:8080` and holds the HTTPS certificate (Certbot, renews itself). The app sets its own security headers.
- **Deploy:** `deploy/deploy.sh` (runs the API tests, uploads, restarts, checks health; never touches the data folder). Before any release that changes the database, take a backup first (section 7).

## 6. Routine work
| When | What |
|---|---|
| New ombuds | Project Manager: **Admin > Invite**. Copy the private link (or tick "email it" once mail is set up). They fill in their own details; you approve under **Review** |
| Someone leaves | **Admin > The panel > Pause** first (the profile disappears from every list; existing bookings keep their ombuds). Confirm private notes destroyed. Then close their access (backlog: a proper close-account step) |
| Forgotten password | There is no email reset, by design. Run `scripts/create-user.js <email> <role> "<name>" [id]` on the server: it issues a new one-time password |
| Weekly at launch, then monthly | Look at the funnel and capacity (the live reports are on the backlog; for now the counters table) |
| Quarterly | Access review: who has a login and why (`scripts/create-user.js` can list nothing; check **Admin > The panel**); confirm backups restore (section 7); confirm nothing older than 30 days holds an exact time (`scripts/backup-check.js` prints this) |
| Yearly | Each ombuds confirms their exclusions (a banner appears after about 11 months); the Director reviews conflict declarations |
| Mentors, trainees, offboarding, access review | **Admin > Options** turns the optional Trainee and Mentor tiers on. Then: invite as Trainee or Ombuds, "Make mentor" in the panel, choose a mentor before approving. **Offboard** (panel) and **Admin > Access** (quarterly review) are always there. A mentor sees counts and flags only |
| Surveys / mentor tiers | **Admin > Options** (only choices that are built can be selected) |
| Survey questions / how a matter ended | Edit `server/forms.json` (or the file named in `FORMS_FILE`), run `npm run check-forms`, redeploy, restart. The spec surveys then become selectable in **Admin > Options**, and the closing form asks "how did it end?" |

## 7. Backups and restore
The server writes a consistent copy of the database daily into `backups/` and keeps 14. **Verify one:** `node scripts/backup-check.js` (integrity, row counts, stale-time check).
To restore: `sudo systemctl stop iskcon-resolve`; copy the chosen backup over `/var/lib/iskcon-resolve/resolve.db` (and delete `resolve.db-wal` / `-shm`); `sudo chown resolve:resolve` it; `sudo systemctl start iskcon-resolve`.
The email encryption key (`resolve.key` or `RESOLVE_DATA_KEY`) is **not** in the backups on purpose: keep a copy of it somewhere safe, or restored backups cannot decrypt any stored email (which is deleted within 30 days anyway).
Take a manual backup before a risky change: `VACUUM INTO '/var/lib/iskcon-resolve/backups/before-x.db'` from a node shell as the `resolve` user.

## 8. Cookbook: changing things safely
- **Add or change a location / issue category / resolution option / skill / language:** edit the list in `public/js/data.js` only. Both browser and server read it. If you change the *meaning* of an existing item, existing rows need a migration: see `taxonomyMigrate` in `server/db.js` for the pattern (guarded by `PRAGMA user_version`, runs once, has a test).
- **Add an organisation-wide switch:** add an entry to `DEFS` in `server/settings.js`; it appears in **Admin > Options**. Read it with `settings.get('key')`.
- **Add an API route:** `route('METHOD', '/api/path', (req, body, ctx) => ...)` in the matching file under `server/api/routes/` (take shared helpers from `kit`: add the name to that file's `const { ... } = kit;` line, and to the returned object in `kit.js` if it is new); throw `bad('message')` for a 400; add a test in `tests/api.test.js`.
- **Add a visitor page:** add a `p...()` function and list it in `siteView` (`public/js/visitor.js`). Keep copy in the text from spec part 5 where it exists.
- **Add a table column:** add it to the `ADD` list in `server/db.js` (migrations run on every start). Never store anything that identifies a visitor.
- Scripts in `public/js` share one global scope in the order listed in `public/index.html`. A `const` defined in two files stops the whole page; a `function` defined in two silently replaces the first (this happened with `closeForm`). `npm run test:scripts` fails on both.
- Live mode serves one combined script file (without `staff.js` and `ombuds.js`). If a live page needs something from those two, move it to a shared file (this has happened twice; `test:a11y` fails on script errors).

## 9. Handing over (checklist)
- [ ] A named successor has run the monthly routine at least once
- [ ] Access transferred the same day: server SSH key, AWS account, the organisation Google account (Meet and SMTP app password), the Cloud project, the domain, the GitHub/GitLab copy, the `resolve.key` backup, the admin logins
- [ ] This file and `STATUS-AND-BACKLOG.md` read through together; anything out of date corrected
- [ ] `npm run test:api && npm run test:live && npm test && npm run test:a11y` pass on the successor's machine
- [ ] One backup restored to a scratch folder and `backup-check.js` run on it

## 10. Known limits and open decisions
See the backlog. The main ones: live case records and reports are not built yet (the demo console shows the design), full five-language localisation, a screen-reader pass and a real-device speed test, daylight-saving time zones (fixed offsets today), and a real domain name.
