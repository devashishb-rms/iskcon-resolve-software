#!/usr/bin/env node
'use strict';
/* One-time helper: get the long-lived token that lets the server create Google Meet links as the organisation's Google account.
   Run this on YOUR LAPTOP (it opens a browser), signed in as the organisation account, not on the server.
     GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... node scripts/google-auth.js
   Use an OAuth client of type "Desktop app". It prints GOOGLE_REFRESH_TOKEN; put it in /etc/iskcon-resolve.env on the server (see docs/SETUP-GOOGLE-AND-EMAIL.md).
   Nothing is stored by this script. */
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');

const id = process.env.GOOGLE_CLIENT_ID,
  secret = process.env.GOOGLE_CLIENT_SECRET;
if (!id || !secret) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first (see docs/SETUP-GOOGLE-AND-EMAIL.md).');
  process.exit(1);
}
const SCOPE = 'https://www.googleapis.com/auth/meetings.space.created';
const state = crypto.randomBytes(16).toString('hex');

const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname !== '/') {
    res.writeHead(404);
    return res.end();
  }
  const code = u.searchParams.get('code');
  if (u.searchParams.get('state') !== state || !code) {
    res.writeHead(400);
    res.end('Something went wrong. Close this tab and run the script again.');
    return;
  }
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: id,
        client_secret: secret,
        redirect_uri: `http://127.0.0.1:${srv.address().port}`,
        grant_type: 'authorization_code',
      }),
    });
    const j = await r.json();
    if (!j.refresh_token)
      throw new Error(
        j.error_description ||
          j.error ||
          'Google did not return a refresh token. Remove this app at https://myaccount.google.com/permissions and run again.'
      );
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Done. You can close this tab and go back to the terminal.');
    console.log(
      '\nSuccess. Add this line to /etc/iskcon-resolve.env on the server (keep it secret):\n\nGOOGLE_REFRESH_TOKEN=' +
        j.refresh_token +
        '\n'
    );
  } catch (e) {
    res.writeHead(500);
    res.end('Failed: ' + e.message);
    console.error('Failed:', e.message);
  }
  setTimeout(() => srv.close(), 200);
});
srv.listen(0, '127.0.0.1', () => {
  const url =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: id,
      redirect_uri: `http://127.0.0.1:${srv.address().port}`,
      response_type: 'code',
      scope: SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
  console.log(
    'Opening your browser. Sign in as the ORGANISATION Google account and allow access.\nIf it does not open, paste this into a browser:\n\n' +
      url +
      '\n'
  );
  execFile(
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open',
    process.platform === 'win32' ? ['/c', 'start', '', url] : [url],
    () => {}
  );
});
