'use strict';
/* Creates the video link for a booking.
   Preferred: the Google Meet REST API, signed in once as the organisation's Google account
   (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN; see scripts/google-auth.js).
   A Meet space is created with accessType OPEN, so the visitor and the ombuds can both join from the link
   without anyone having to admit them. No calendar event is made, so Google is not told when the conversation is.
   Fallback when Google is not configured or fails: a private, unguessable Jitsi Meet room, so booking never breaks. */
const crypto = require('crypto');

let cached = null; // { token, exp }

const configured = () =>
  !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);

async function accessToken() {
  if (cached && cached.exp > Date.now() + 60e3) return cached.token;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('Google token refresh failed: ' + (j.error || r.status));
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3000) * 1000 };
  return cached.token;
}

const jitsi = () => ({
  url: 'https://meet.jit.si/ISKCONResolve-' + crypto.randomBytes(10).toString('hex'),
  provider: 'jitsi',
});

async function createMeeting() {
  if (!configured()) return jitsi();
  try {
    const tok = await accessToken();
    const r = await fetch('https://meet.googleapis.com/v2/spaces', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: { accessType: 'OPEN' } }),
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json();
    if (!r.ok || !j.meetingUri) throw new Error('Meet API: ' + ((j.error && j.error.message) || r.status));
    return { url: j.meetingUri, provider: 'google' };
  } catch (e) {
    console.error('[meet] falling back to Jitsi:', e.message);
    return jitsi();
  }
}

module.exports = { createMeeting, configured };
