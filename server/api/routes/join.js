'use strict';
/* The invitation wizard (keyed by the private link) and Google sign-in. */
const D = require('../../db');
const PR = require('../../profile');
const G = require('../../google');
const { HttpError, bad } = require('../shared');

module.exports = function register(kit) {
  const {
    ref,
    q,
    limit,
    parseCookies,
    route,
    inviteRow,
    startSession,
    blankForm,
    availOf,
    cleanAvail,
    hasHours,
    P2,
    finalizeJoin,
    cleanPhoto,
    putPhoto,
    publicConfig,
    joinErr,
  } = kit;

  /* --- the invited person (no account yet): everything is keyed by the private link --- */
  route('POST', '/api/join/get', (req, b, ctx) => {
    limit('join:' + ctx.ip, 40, 60e3);
    const r = inviteRow(b.token);
    if (!r)
      throw new HttpError(
        404,
        'This invitation link has expired or has already been used. Ask the Project Manager for a new one.',
        'invite'
      );
    const o = D.toOmbuds(r),
      d = r.draft ? P2(r.draft) : null;
    return {
      role: r.role,
      name: o.invitedName,
      email: o.email,
      sentBack: o.sentBack,
      google: G.configured(),
      hasPhoto: !!q('SELECT 1 x FROM photos WHERE staff_id=? AND data IS NOT NULL').get(r.id),
      acks: !!(d && d.acks),
      form: d && d.form ? d.form : o.name && o.legalName ? PR.formOf(o, ref) : blankForm(o.invitedName),
      avail: d && d.avail ? d.avail : hasHours(o.tpl) ? availOf(o) : { tpl: {}, ovr: {}, limit: 3 },
    };
  });

  route('POST', '/api/join/save', (req, b, ctx) => {
    limit('join:' + ctx.ip, 40, 60e3);
    const r = inviteRow(b.token);
    if (!r) throw new HttpError(404, 'This invitation link has expired or has already been used.', 'invite');
    const c = PR.cleanDetails(b.form, ref, true);
    let avail = { tpl: {}, ovr: {}, limit: 3 };
    try {
      avail = cleanAvail(b.avail || {});
    } catch (e) {
      /* keep an unfinished schedule as empty */
    }
    q('UPDATE staff SET draft=? WHERE id=?').run(JSON.stringify({ form: c.value, avail, acks: b.acks === true }), r.id);
    return { ok: true };
  });

  route('POST', '/api/join/submit', (req, b, ctx) => {
    limit('join:' + ctx.ip, 20, 60e3);
    const r = inviteRow(b.token);
    if (!r) throw new HttpError(404, 'This invitation link has expired or has already been used.', 'invite');
    const c = PR.cleanDetails(b.form, ref);
    if (c.problems) {
      const e = new HttpError(422, 'Some answers still need attention.', 'incomplete');
      e.problems = c.problems;
      throw e;
    }
    const avail = cleanAvail(b.avail || {});
    if (r.role !== 'trainee' && !hasHours(avail.tpl)) {
      const e = new HttpError(422, 'Please open at least one window of time in your usual week.', 'incomplete');
      e.problems = { avail: 'Please open at least one window of time in your usual week.' };
      throw e;
    }
    const pw = String(b.password || '');
    if (pw.length < 10) {
      const e = new HttpError(422, 'Please choose a password of at least 10 characters.', 'incomplete');
      e.problems = { password: 'Please choose a password of at least 10 characters.' };
      throw e;
    }
    if (!(Array.isArray(b.acks) && b.acks.length === 3 && b.acks.every(x => x === true))) {
      const e = new HttpError(422, 'Please read and tick all three acknowledgements.', 'incomplete');
      e.problems = { acks: 'Please read and tick all three acknowledgements.' };
      throw e;
    }
    finalizeJoin(r, c.value, avail, D.hashPassword(pw), null, ctx);
    return { ok: true };
  });

  route('POST', '/api/join/photo', (req, b, ctx) => {
    limit('join:' + ctx.ip, 20, 60e3);
    const r = inviteRow(b.token);
    if (!r) throw new HttpError(404, 'This invitation link has expired or has already been used.', 'invite');
    putPhoto(r.id, cleanPhoto(b), false);
    return { ok: true };
  });

  route('GET', '/api/auth/config', () => publicConfig());

  route('GET', '/api/auth/google/start', (req, b, ctx) => {
    if (!G.configured()) throw bad('Google sign-in is not set up yet.');
    const url = new URL(req.url, 'http://x'),
      invite = url.searchParams.get('invite') || '',
      st = G.newState();
    ctx.setCookie(
      `gs=${st}.${invite}; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=600${ctx.secure ? '; Secure' : ''}`
    );
    return { __redirect: G.authUrl(req, st) };
  });

  route('GET', '/api/auth/google/callback', async (req, b, ctx) => {
    const url = new URL(req.url, 'http://x'),
      st = url.searchParams.get('state') || '',
      code = url.searchParams.get('code');
    const ck = parseCookies(req).gs || '',
      i = ck.indexOf('.'),
      want = ck.slice(0, i),
      invite = ck.slice(i + 1);
    ctx.setCookie(`gs=; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=0${ctx.secure ? '; Secure' : ''}`);
    if (!code || !st || st !== want)
      return invite
        ? joinErr('Google sign-in was cancelled. You can try again.', invite)
        : { __redirect: '/#signin?e=cancelled' };
    let g;
    try {
      g = await G.exchange(req, code);
    } catch (e) {
      console.error('[google]', e.message);
      return invite
        ? joinErr('Google sign-in did not work. You can use a password instead.', invite)
        : { __redirect: '/#signin?e=google' };
    }
    if (invite) {
      const r = inviteRow(invite);
      if (!r) return joinErr('This invitation link has expired or has already been used.', invite);
      if (r.email !== g.email)
        return joinErr(
          `That Google account is ${g.email}. The invitation was sent to a different address, so please use the Google account it was sent to, or a password.`,
          invite
        );
      const d = P2(r.draft || 'null') || {},
        c = PR.cleanDetails(d.form, ref);
      if (c.problems || !d.avail || !hasHours(d.avail.tpl || {}))
        return joinErr('Please finish your details and your usual week first, then continue with Google.', invite);
      if (!d.acks) return joinErr('Please tick the three acknowledgements first, then continue with Google.', invite);
      finalizeJoin(r, c.value, cleanAvail(d.avail), null, g.sub, ctx);
      return { __redirect: '/#me' };
    }
    const row = q('SELECT * FROM staff WHERE email=?').get(g.email);
    if (!row || row.status === 'closed' || row.status === 'invited' || (row.google_sub && row.google_sub !== g.sub))
      return { __redirect: '/#signin?e=noaccount' };
    if (!row.google_sub) q('UPDATE staff SET google_sub=? WHERE id=?').run(g.sub, row.id);
    startSession(row.id, ctx);
    return { __redirect: '/#me' };
  });
};
