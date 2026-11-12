# Security review (13 Nov 2026)

**Scope and method.** Read the server code (`server.js`, `server/*.js`), the front-end rendering paths, the deployed nginx configuration, the server's service and file permissions, and probed the live site with ordinary requests (headers, exposed paths, CORS, TLS, content-type enforcement). Secret *values* were not read; only the names of settings.
**Not done:** active exploitation or fuzzing, an automated scanner, a review of the AWS account (the check was blocked, see "Not verified"), or a review by someone independent of the builder. Treat this as a thorough internal review, not a substitute for the external review in the launch checklist.
**Result:** no critical or high-severity exploitable flaw found. Several medium gaps, mostly operational and about administrator accounts, which are the only route to personal data.

## 1. Verified good (with evidence)
| Control | Evidence |
|---|---|
| Transport | HTTPS only: port 80 returns 301 to HTTPS; TLS 1.3, valid certificate, TLS 1.1 refused; HSTS (1 year) |
| Security headers | CSP (`script-src 'self'`, `frame-ancestors 'none'`, `form-action 'none'`), `nosniff`, `no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy` off for camera, microphone and location |
| No exposed internals | `/.git/config`, `/server/api.js`, `/package.json`, `/data/resolve.db`, `/docs/*`, `/locales/*` all 404; path traversal attempt 400; static server checks the resolved path stays inside `public/` |
| Authentication | scrypt with random salt, constant-time compare, equal work for unknown emails (no account enumeration by timing), per-IP and per-email login limits, generic error message |
| Sessions | 192-bit random id, only its SHA-256 stored, `HttpOnly`, `SameSite=Strict`, `Secure` behind HTTPS, deleted on logout, **all other sessions revoked on password change** |
| CSRF / CORS | Writes need `Content-Type: application/json` (non-JSON gets 415), no CORS headers are sent (preflight 405), plus SameSite=Strict: a foreign site cannot make a browser send an authenticated write |
| Authorisation | 19 uses of the admin gate; the only routes without an explicit auth call are the intended public ones (`health`, `panel`, `photo`, `logout`) and ticket routes that need the secret token. Trainees cannot see bookings; mentors see counts only. Unauthenticated `/api/me` and `/api/admin/photo` return 401 |
| Ticket tokens | 128-bit random, only the hash stored, sent in a POST body (so never in the nginx access log or URL), rate limited |
| Injection | All SQL uses prepared statements; the few interpolated fragments are constants. Email headers are sanitised (`safeHeader`), bodies base64. The only shell/file path writes are fixed names |
| Upload | Photos are validated by their actual bytes (JPEG, PNG, WebP only), 400 KB cap, resized in the browser, served with the security headers and the stored type, new photos held until approved |
| Secrets at rest | Env file mode 600 root-only; email encryption key mode 600 and outside the database and backups; visitor email encrypted AES-256-GCM |
| Invitations | Single use, expiring, only the hash stored, 20 to 100 character tokens |
| Google sign-in | Audience and issuer checked, `email_verified` required, state value compared, account bound to its Google id after first use |
| Network exposure | Only 22, 80, 443 listening publicly; the app listens on 127.0.0.1 only; SSH password login disabled; nginx overwrites `X-Forwarded-For` with the real client address, so the per-IP limits cannot be spoofed |
| Supply chain | No runtime dependencies; `npm audit` finds 0 vulnerabilities in the development tools; Node 22.23.5; no pending operating-system security updates today |
| Privacy | Matching in the browser, no visitor identity in the schema, hash-only tokens, surveys unlinked, 30-day purge, annual report suppression in code |

## 2. Findings
Severity: **M** fix soon, **L** low, hardening. IDs are new in this document.

| ID | Sev | Finding | Recommendation |
|---|---|---|---|
| S1 | M | **Administrator accounts are protected by a password alone** (minimum 10 characters, no check against common or breached passwords, no second factor except when using Google sign-in). Director and Project Manager logins can read legal names and photographs. | Require Google sign-in (with the organisation's 2-step verification) for director and PM, or add TOTP. Add a common-password list check. This is the existing backlog item "per-account Google sign-in only"; treat it as launch-critical. |
| S2 | M | **No audit trail.** Nothing records that an administrator viewed a legal name, approved a profile, paused someone, changed an option or signed in from somewhere new. For a confidentiality product, being able to show who touched what is part of the trust. | An `audit_log` table (time, staff id, action, target id; never visitor data or free text), an Admin view, and an email alert on a first sign-in from a new country or device. |
| S3 | M | **Sessions last 7 days with no idle timeout** and are not rotated when privileges change. A stolen laptop or cookie stays useful for a week. | 12-hour idle and 7-day absolute limit for director/PM; shorter for everyone if wanted; a "sign out everywhere" button. |
| S4 | M | **No automatic security updates** (`dnf-automatic` not installed). Zero pending today, but this depends on someone logging in. | Install and enable `dnf-automatic` for security updates; monthly reboot window for kernel updates. |
| S5 | M | **nginx has no rate or connection limits** (only a 100 KB body cap). Limits exist in the app, but a flood or slow connections reach Node first. | `limit_req` on `/api/` (and a tighter one on `/api/login`), `limit_conn`, client and header timeouts. |
| S6 | M | **Backups are unencrypted copies of the whole database** (staff legal names, photographs, hashed passwords). Local copies are protected by directory permissions only; the planned off-server copy must be encrypted. | Encrypt with the bucket's server-side encryption and a KMS key; or `age`/GPG before upload; restrict the bucket to the backup role; keep `resolve.key` separate (already so). |
| S7 | L | **Functional mismatch:** nginx allows 100 KB request bodies but the app accepts photos up to 400 KB (about 540 KB as base64). A photograph larger than about 75 KB will be refused by nginx with 413. Browser resizing usually keeps it under, but not always. | Raise `client_max_body_size` to 700k for the photo routes only (a `location ~ /photo$` block), keep 100k elsewhere. |
| S8 | L | **Cookie value built from a query parameter.** `gs=<state>.<invite>`: `invite` comes straight from the URL and is not validated; a `;` in it could add cookie attributes. Newlines are rejected by Node, so this is not header injection. | Validate `invite` against `^[A-Za-z0-9_-]{20,100}$` before using it. |
| S9 | L | **Database files are mode 644** (in a 700 directory, so not readable by other users today). | `umask 077` in the service, `chmod 600` on the database, WAL files and backups. Defence in depth. |
| S10 | L | **CSP allows inline styles** (`style-src 'unsafe-inline'`); no `object-src 'none'`. Script injection is blocked, style injection is not (can restyle or exfiltrate by CSS tricks in rare cases). | Move inline styles to classes over time; add `object-src 'none'` now. |
| S11 | L | **Login lock-out can be abused**: 6 failed attempts per email in 15 minutes lets anyone lock a named administrator out for 15 minutes. | Acceptable; pair with S1 (second factor) and an alert to the owner when lock-out triggers. |
| S12 | L | **Google ID token is accepted without a signature check or nonce.** Safe in this flow (received directly from Google over TLS), but not defence-in-depth. | Add a `nonce` and check `exp`; optionally verify the signature against Google's keys. |
| S13 | L | **Password hashing parameters are Node's defaults** (scrypt N=16384). Acceptable; modern guidance prefers a higher cost for administrator accounts. | Raise cost (N=2^17) for new hashes; rehash on next login. |
| S14 | L | **Stored script injection is mitigated, not tested.** Free text (ombuds biographies, survey comment, the anonymous concern) is escaped by hand-written code and blocked from running by the CSP, but there is no test that feeds hostile text through every screen. | Add the test (also in `ARCHITECTURE-REVIEW.md` M1). |
| S15 | L | **Video room fallback**: if Google Meet is unavailable the system issues a public Jitsi room with a random name. Unguessable, but anyone given the link can join. | Alert when the fallback is used; say so in the booking; enable lobby where possible. |
| S16 | L | **Third-party secrets in one env file** (Gmail app password, Google client secrets, refresh token). Mode 600, correct, but one file compromise gives all. | Calendar scope only for the refresh token; rotation schedule (every 6 to 12 months and on any staff change); record in the handover. |
| S17 | Process | **No incident-response or breach-notification plan.** | One page: who decides, who is told (owner, GBC contact, affected ombuds), how to rotate secrets and invalidate sessions (`DELETE FROM sessions`), how to take the site offline. |
| S18 | Accepted | **SSH is open to the whole internet** (owner decision). Mitigated by key-only login (`PasswordAuthentication no`); 6 failed attempts in the last day. | Optional: `fail2ban` (not installed), or the AWS Session Manager so port 22 can close. Not changed, per your instruction. |
| S19 | Accepted | The web server log records IP addresses for about 10 days (owner decision, disclosed on the privacy page). | Keep the disclosure accurate; limit who can read the log. |

## 3. Not verified (need AWS access or your action)
The AWS account check was blocked, so these are unknown. Please confirm in the console or tell me to check with explicit permission:
- the security group (is anything open besides 22, 80, 443; is 22 restricted),
- the instance is using IMDSv2 only (blocks a class of server-request attacks),
- the EBS volume is encrypted, snapshots are enabled,
- the IAM role attached to the instance has no more access than needed,
- root account MFA, and MFA on every AWS and Google admin user,
- CloudTrail enabled, billing/anomaly alerts on.

## 4. Suggested order
1. **Before launch:** S1 (second factor for director/PM), S2 (audit log and new-device alert), S6 (encrypted off-server backup), S4 (automatic updates), the AWS checks above, S17 (one-page incident plan).
2. **Next:** S3, S5, S7, S8, S9, S10 `object-src`, S14 (hostile-input test).
3. **Later:** S11 to S13, S15, S16, and the independent external review.

I can implement S2, S3, S7, S8, S9, S10, S12, S13 and S14 in the repository, and the nginx and operating-system items (S4, S5, S7) on the server, once the parallel localisation deploy has finished.
