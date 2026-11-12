# Setting up email and Google (about 30 minutes, done once)

Three independent things. Each switches on a feature; until you do them, the site works exactly as it does today
(private Jitsi video links, password sign-in, no emails). **Never paste secrets into a chat or an email. Put them on the server yourself (step 4).**

## A. Booking emails (an app password for the organisation Gmail)
Account: `iskcon.resolve.consult@gmail.com`
1. Sign in to that Google account. Go to https://myaccount.google.com/security and turn on **2-Step Verification** (required for app passwords).
2. Go to https://myaccount.google.com/apppasswords, create an app password named "ISKCON Resolve". Google shows 16 letters once. Copy them (remove the spaces).
3. You will use these values (see step 4):
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=iskcon.resolve.consult@gmail.com
   SMTP_PASS=<the 16 letters>
   MAIL_FROM="ISKCON Resolve <iskcon.resolve.consult@gmail.com>"
   ```
Notes: a normal Gmail account can send about 500 emails a day, plenty at this scale. Emails will come from that Gmail address (a custom domain address would look more official later; only these values change).

## B. Google Meet links (the organisation account creates every meeting)
1. Go to https://console.cloud.google.com, sign in as the organisation account, create a project "ISKCON Resolve".
2. **APIs and services > Library**: search "Google Meet REST API" and **Enable** it.
3. **APIs and services > OAuth consent screen**: user type **External**, app name "ISKCON Resolve", your email as support/contact. On the scopes step add `.../auth/meetings.space.created`. Add the organisation account as a **test user**. Then **Publish app** (set to *In production*): otherwise Google expires the token after 7 days. An "unverified app" warning is normal for your own account.
4. **Credentials > Create credentials > OAuth client ID**, type **Desktop app**. Copy the client ID and secret.
5. On your **laptop**, in the project folder:
   ```
   GOOGLE_CLIENT_ID=<id> GOOGLE_CLIENT_SECRET=<secret> node scripts/google-auth.js
   ```
   A browser opens; sign in as the organisation account and allow. The terminal prints `GOOGLE_REFRESH_TOKEN=...`.
6. On the server you will set: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`.
Result: every booking gets a fresh Meet room that anyone with the link can enter without being let in (no one has to be signed in as the organisation). No calendar event is created, so Google is not told when conversations happen. If Google ever fails, the booking falls back to a private Jitsi link, so booking never breaks.

## C. "Continue with Google" for ombuds and the Project Manager
1. In the same Cloud project: **Credentials > Create credentials > OAuth client ID**, type **Web application**.
2. **Authorised redirect URI:** `https://13-211-69-125.sslip.io/api/auth/google/callback`
   (If Google refuses an `sslip.io` address, we need a real domain name; tell me and I will switch the setting. It is one line.)
3. Scopes needed are only `openid` and `email` (already listed by default).
4. On the server you will set: `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `PUBLIC_URL=https://13-211-69-125.sslip.io`.
Only invited people can use it: Google proves the email address, the invitation decides who may sign in. No open sign-up.

## 4. Putting the values on the server (once)
```
ssh -i ~/.ssh/iskcon-saas ec2-user@13.211.69.125
sudo nano /etc/iskcon-resolve.env       # paste the KEY=value lines, one per line, no spaces around =
sudo chmod 600 /etc/iskcon-resolve.env
sudo systemctl restart iskcon-resolve
```
Example file:
```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=iskcon.resolve.consult@gmail.com
SMTP_PASS=xxxxxxxxxxxxxxxx
MAIL_FROM="ISKCON Resolve <iskcon.resolve.consult@gmail.com>"
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REFRESH_TOKEN=...
GOOGLE_OAUTH_CLIENT_ID=...
GOOGLE_OAUTH_CLIENT_SECRET=...
PUBLIC_URL=https://13-211-69-125.sslip.io
```
You can do A, B and C separately; leave out the lines for any you have not done.

## 5. Check it worked
- Email: `ssh` to the server, then `cd /opt/iskcon-resolve && sudo -u resolve env $(sudo cat /etc/iskcon-resolve.env | xargs) /opt/node22/bin/node scripts/mail-test.js you@example.org` (values with spaces such as MAIL_FROM may need the quick fix: just tell me "emails not arriving" and I will test it for you).
- Meet and Google sign-in: tell me "done" and I will run the checks (a real booking test is cleaned up afterwards).
