'use strict';
/* Availability rules, shared by the API. A port of the rules the prototype ran in the browser:
   an ombuds opens "windows" (from-to, in their own local time). Each window is cut into 80-minute cycles:
   a 60-minute conversation, then a 20-minute gap. Visitors can book no sooner than 48 hours ahead and
   no later than 5 weeks ahead. */
const SLOT = 60,
  CYCLE = 80,
  DAY = 86400e3;
const MIN_NOTICE = 48 * 3600e3,
  HORIZON = 35 * DAY;

const dkey = d => d.toISOString().slice(0, 10);
const windowsFor = (o, key, dow) => (o.ovr && o.ovr[key]) || (o.tpl && o.tpl[dow]) || [];

function startsOf(ws) {
  const out = [];
  ws.forEach(([s, e]) => {
    for (let m = s; m + SLOT <= e; m += CYCLE) out.push(m);
  });
  return out.sort((a, b) => a - b);
}

/* Days as seen from the ombuds's own clock (fixed UTC offset, in minutes). */
function localDays(o, n = 38, now = Date.now()) {
  const base = new Date(now + o.off * 60000),
    a = [];
  for (let d = 0; d < n; d++)
    a.push(new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + d)));
  return a;
}
const slotUtc = (o, day, m) => day.getTime() + m * 60000 - o.off * 60000;
const monthKey = ms => new Date(ms).toISOString().slice(0, 7);

/* All bookable start times (UTC ms) for an ombuds.
   booked: Set of slot numbers already taken. monthly: {'2026-12': n} confirmed bookings per month, against the monthly limit. */
function slotsFor(o, booked, monthly, now = Date.now()) {
  const out = [],
    minT = now + MIN_NOTICE,
    maxT = now + HORIZON;
  localDays(o, 38, now).forEach(day => {
    const key = dkey(day),
      skip = (o.skip && o.skip[key]) || [];
    startsOf(windowsFor(o, key, day.getUTCDay())).forEach(m => {
      if (skip.includes(m)) return;
      const utc = slotUtc(o, day, m);
      if (utc < minT || utc > maxT) return;
      if (booked.has(utc)) return;
      if (o.limit && (monthly[monthKey(utc)] || 0) >= o.limit) return;
      out.push(utc);
    });
  });
  return out.sort((a, b) => a - b);
}

/* Validate a weekly template the ombuds sent: {0..6: [[startMin,endMin], ...]} */
function cleanTemplate(tpl) {
  if (!tpl || typeof tpl !== 'object') throw new Error('Weekly hours are missing.');
  const out = {};
  for (const [k, ws] of Object.entries(tpl)) {
    if (!/^[0-6]$/.test(k) || !Array.isArray(ws)) throw new Error('Weekly hours are not valid.');
    out[k] = cleanWindows(ws, DOWNAME[+k]);
  }
  return out;
}
const DOWNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function cleanWindows(ws, label) {
  if (ws.length > 4) throw new Error(`${label}: please keep to four windows a day.`);
  const w = ws
    .map(p => {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1]))
        throw new Error(`${label}: a window is not valid.`);
      if (p[0] < 0 || p[1] > 1440 || p[0] >= p[1])
        throw new Error(`${label}: each window must end after it starts, within one day.`);
      if (p[1] - p[0] < SLOT) throw new Error(`${label}: each window must be at least 60 minutes long.`);
      return [p[0], p[1]];
    })
    .sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < w.length; i++) if (w[i][0] < w[i - 1][1]) throw new Error(`${label}: windows overlap.`);
  return w;
}
/* Days with their own hours (or closed: an empty list): {'2026-12-25': []} */
function cleanOverrides(ovr) {
  if (ovr == null) return {};
  if (typeof ovr !== 'object') throw new Error('Special days are not valid.');
  const out = {},
    keys = Object.keys(ovr);
  if (keys.length > 200) throw new Error('Too many special days.');
  const today = dkey(new Date(Date.now() - 2 * DAY));
  for (const k of keys) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || isNaN(Date.parse(k))) throw new Error('A special day is not a valid date.');
    if (k < today) continue; // past days are dropped
    out[k] = cleanWindows(ovr[k] || [], k);
  }
  return out;
}

module.exports = { SLOT, CYCLE, DAY, MIN_NOTICE, HORIZON, slotsFor, startsOf, cleanTemplate, cleanOverrides, monthKey };
