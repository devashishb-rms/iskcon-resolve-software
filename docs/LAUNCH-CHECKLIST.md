# Before-launch checklist

Status key: DONE / READY (code written, needs one input from the owner) / OWNER (only the owner can do it)

| # | Item | Status | What is needed |
|---|---|---|---|
| 1 | Health check really tests the database (`/api/health` returns 503 if the database cannot be read) | DONE | |
| 2 | Stale Docker/nginx files | DONE | Labelled DEMO ONLY in the README; production is `deploy/deploy.sh` |
| 3 | Off-server backup | READY | Create a private S3 bucket (block public access, versioning on, lifecycle: delete after 30 days). Give the server an IAM role allowed only `s3:PutObject` on it. Add `BACKUP_BUCKET=s3://name` to `/etc/iskcon-resolve.env`. Then install `deploy/offsite-backup.{service,timer}` into `/etc/systemd/system/`, `systemctl enable --now offsite-backup.timer`. The AWS CLI must be on the server (`dnf install awscli` if missing) |
| 4 | Restore rehearsal | OWNER + me | After step 3: download one backup, run `node scripts/backup-check.js <file>` on it, restore it to a scratch folder, start the app against it. Record the date in `docs/STATUS-AND-BACKLOG.md` |
| 5 | Uptime alert | READY (on-server) / OWNER (outside) | Alerts go to the two agreed addresses (set as `ALERT_EMAILS` in `/etc/iskcon-resolve.env`). `scripts/health-alert.js` + `deploy/health-alert.{service,timer}` check the public health address every 5 minutes through nginx and HTTPS and email on: down (after two failures), recovery, disk over 80%. **Limit:** it runs on the server, so it cannot report the whole server being off. Also create a free outside monitor (e.g. UptimeRobot) on `/api/health` expecting `"ok":true`, alerting the same two addresses, and an AWS alarm on instance status. |
| 6 | Copy of `resolve.key` | OWNER | Keep the email encryption key in a password manager, separate from backups |
| 7 | Real domain | OWNER | Buy one, point an A record to 13.211.69.125; I then switch nginx, the certificate, `PUBLIC_URL`, Google OAuth redirect URIs and email links |
| 8 | Replace sample ombuds | OWNER | Invite the real ombuds (Admin > Invite); then pause or remove the 12 samples |
| 9 | Security review | OWNER | Book a reviewer for login/session handling, photo upload, Google sign-in and the admin data views |
