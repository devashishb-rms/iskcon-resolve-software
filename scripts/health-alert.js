#!/usr/bin/env node
'use strict';
/* Watchdog: checks the site as a visitor reaches it (through nginx and HTTPS) and emails ALERT_EMAILS when it is down, again when it recovers,
   and when the data disk is over 80% full. Run every 5 minutes by deploy/health-alert.timer. Sends nothing while everything is fine.
   Env: ALERT_EMAILS (comma separated), HEALTH_URL (default PUBLIC_URL + /api/health), DATA_DIR, plus the SMTP_* settings the app already uses.
   Limit, by design: this runs ON the server, so it cannot report that the whole server is off. For that, also add an outside monitor (docs/LAUNCH-CHECKLIST.md #5).
   Usage: node scripts/health-alert.js [--dry]   (--dry prints what it would send) */
const fs = require('fs'),
  path = require('path'),
  { execFileSync } = require('child_process');
const { createMailer } = require('../server/mail');
const DRY = process.argv.includes('--dry');
const to = (process.env.ALERT_EMAILS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);
const url =
  process.env.HEALTH_URL ||
  (process.env.PUBLIC_URL || 'https://13-211-69-125.sslip.io').replace(/\/$/, '') + '/api/health';
const dir = process.env.DATA_DIR || '/var/lib/iskcon-resolve',
  stateFile = path.join(dir, 'alert-state.json');
const load = () => {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch (e) {
    return { fails: 0, down: false, disk: false };
  }
};
const save = s => {
  if (!DRY)
    try {
      fs.writeFileSync(stateFile, JSON.stringify(s));
    } catch (e) {
      console.error('cannot save state:', e.message);
    }
};

async function check() {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.ok === true ? null : `HTTP ${r.status}, body ${JSON.stringify(j).slice(0, 120)}`;
  } catch (e) {
    return 'no answer: ' + ((e.cause && e.cause.code) || e.message);
  }
}
function diskPct() {
  try {
    const o = execFileSync('df', ['-P', dir], { encoding: 'utf8' }).trim().split('\n').pop().split(/\s+/);
    return parseInt(o[4], 10);
  } catch (e) {
    return null;
  }
}

async function send(subject, text) {
  if (DRY || !to.length) {
    console.log((DRY ? '[dry] ' : '[no ALERT_EMAILS] ') + subject + '\n' + text);
    return;
  }
  const m = createMailer();
  if (!m) {
    console.error('SMTP not configured: cannot send:', subject);
    return;
  }
  for (const addr of to)
    await m.send({ to: addr, subject, text }).catch(e => console.error('send failed to ' + addr + ': ' + e.message));
}

(async () => {
  const s = load(),
    err = await check(),
    now = new Date().toISOString();
  if (err) {
    s.fails = (s.fails || 0) + 1;
    if (s.fails >= 2 && !s.down) {
      s.down = true;
      await send(
        'ISKCON Resolve is DOWN',
        `The health check failed twice in a row (${now}).\n${url}\n${err}\n\nOn the server: sudo systemctl status iskcon-resolve; sudo journalctl -u iskcon-resolve -n 50\nIf the server itself is unreachable, check the AWS console (instance status, then reboot).`
      );
    }
  } else {
    if (s.down) await send('ISKCON Resolve is back up', `The health check passes again (${now}).`);
    s.fails = 0;
    s.down = false;
  }
  const pct = diskPct();
  if (pct != null) {
    if (pct >= 80 && !s.disk) {
      s.disk = true;
      await send(
        'ISKCON Resolve: disk is ' + pct + '% full',
        `The data disk is ${pct}% full (${now}). Old backups are kept 14 days; check ${dir}/backups and journal size.`
      );
    } else if (pct < 75) s.disk = false;
  }
  save(s);
  if (DRY) console.log('state:', JSON.stringify(s), 'disk', pct + '%', err ? 'ERR ' + err : 'healthy');
})();
