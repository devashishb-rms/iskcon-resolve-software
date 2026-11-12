'use strict';
/* "Continue with Google" for ombuds and staff. Only people who were invited (or already have an account) can sign in:
   Google proves the email address, the invitation decides who may use it. No open sign-up.
   Needs a Google Cloud OAuth client of type "Web application":
     GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and PUBLIC_URL (e.g. https://13-211-69-125.sslip.io)
   with the redirect URI  <PUBLIC_URL>/api/auth/google/callback  registered in the Google Cloud console. */
const crypto = require('crypto');

const configured = () => !!(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
const redirectUri = req => {
  const base =
    process.env.PUBLIC_URL ||
    `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  return base.replace(/\/$/, '') + '/api/auth/google/callback';
};
const newState = () => crypto.randomBytes(18).toString('base64url');

function authUrl(req, state) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: 'openid email',
    state,
    prompt: 'select_account',
  });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + p;
}

/* Exchange the code directly with Google over TLS; the id_token that comes back is therefore trusted without a separate signature check. */
async function exchange(req, code) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID,
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      redirect_uri: redirectUri(req),
      grant_type: 'authorization_code',
    }),
  });
  const j = await r.json();
  if (!r.ok || !j.id_token) throw new Error('Google sign-in failed: ' + (j.error || r.status));
  const c = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString('utf8'));
  if (c.aud !== process.env.GOOGLE_OAUTH_CLIENT_ID || !/accounts\.google\.com$/.test(c.iss || ''))
    throw new Error('Google sign-in failed: wrong audience');
  if (!c.email || !c.email_verified) throw new Error('Your Google email address is not verified.');
  return { email: String(c.email).toLowerCase(), sub: c.sub };
}

module.exports = { configured, authUrl, exchange, newState };
