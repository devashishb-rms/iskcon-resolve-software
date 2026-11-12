'use strict';
/* Signed-in staff: sign in and out, own bookings, availability and password. */
const crypto = require('crypto');
const A = require('../../availability');
const D = require('../../db');
const PR = require('../../profile');
const { SESSION_MS, HttpError, bad } = require('../shared');

module.exports = function register(kit) {
  const { q, limit, staffById, slotsOf, stateOf, parseCookies, requireUser, privateProfile, route } = kit;

  /* ---------- staff: sign in, workspace ---------- */
  route('POST', '/api/login', (req, b, ctx, res) => {
    const email = String(b.email || '')
        .trim()
        .toLowerCase(),
      pw = String(b.password || '');
    limit('login:' + ctx.ip, 20, 15 * 60e3);
    limit('loginE:' + email, 6, 15 * 60e3);
    const row = q('SELECT * FROM staff WHERE email=?').get(email);
    // do the hashing work even for unknown emails, so timing does not reveal which addresses exist
    const ok = D.checkPassword(pw, row ? row.pass : 's1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA');
    if (!row || !ok || row.status === 'closed')
      throw new HttpError(401, 'That email and password do not match.', 'login');
    const sid = crypto.randomBytes(24).toString('base64url');
    q('INSERT INTO sessions(h,staff_id,exp) VALUES(?,?,?)').run(D.sha(sid), row.id, Date.now() + SESSION_MS);
    ctx.setCookie(
      `rs=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${ctx.secure ? '; Secure' : ''}`
    );
    return { user: privateProfile(D.toOmbuds(row)) };
  });

  route('POST', '/api/logout', (req, b, ctx) => {
    const sid = parseCookies(req).rs;
    if (sid) q('DELETE FROM sessions WHERE h=?').run(D.sha(sid));
    ctx.setCookie(`rs=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${ctx.secure ? '; Secure' : ''}`);
    return { ok: true };
  });

  route('GET', '/api/me', req => ({ user: privateProfile(requireUser(req)) }));

  route('GET', '/api/me/bookings', req => {
    const u = requireUser(req),
      now = Date.now();
    if (u.role !== 'ombuds') throw new HttpError(403, 'This is for ombuds.', 'forbidden'); // a trainee never sees bookings
    const rows = q(
      "SELECT c.*, a.region AS a_region, a.lang AS a_lang FROM contacts c JOIN anon_users a ON a.n=c.user_n WHERE c.ombuds_id=? AND c.state IN ('booked','held','done') ORDER BY c.slot DESC LIMIT 300"
    ).all(u.id);
    const mine = rows.map(c => ({
      id: 'contact-' + c.m,
      userId: 'anonymous-user-' + c.user_n,
      slot: c.slot,
      state: stateOf(c),
      lang: c.a_lang,
      region: c.a_region,
      camOff: !!c.cam_off,
      trainee: c.trainee,
      joining: c.joining,
      connection: c.connection,
      meetUrl: c.meet_url,
    }));
    return {
      upcoming: mine.filter(c => c.state === 'booked').reverse(),
      past: mine.filter(c => c.state !== 'booked'),
      now,
      limit: u.limit,
      usedThisMonth: mine.filter(c => c.slot && A.monthKey(c.slot) === A.monthKey(now) && c.state !== 'cancelled')
        .length,
    };
  });

  route('GET', '/api/me/availability', req => {
    const u = requireUser(req);
    if (u.role !== 'ombuds') throw new HttpError(403, 'This is for ombuds.', 'forbidden');
    return {
      tpl: u.tpl,
      ovr: u.ovr,
      off: u.off,
      tz: u.tz,
      status: u.status,
      limit: u.limit,
      nextSlots: slotsOf(u).slice(0, 6),
    };
  });

  route('PUT', '/api/me/availability', (req, b) => {
    const u = requireUser(req);
    let tpl, ovr;
    try {
      tpl = A.cleanTemplate(b.tpl);
      ovr = A.cleanOverrides(b.ovr);
    } catch (e) {
      throw bad(e.message);
    }
    q('UPDATE staff SET tpl=?, ovr=? WHERE id=?').run(JSON.stringify(tpl), JSON.stringify(ovr), u.id);
    if (PR.LIMITS.includes(+b.limit)) q('UPDATE staff SET limit_m=? WHERE id=?').run(+b.limit, u.id); // the monthly limit applies at once
    const fresh = staffById(u.id);
    return {
      ok: true,
      tpl: fresh.tpl,
      ovr: fresh.ovr,
      limit: fresh.limit,
      slotCount: slotsOf(fresh).length,
      nextSlots: slotsOf(fresh).slice(0, 6),
    };
  });

  route('POST', '/api/me/password', (req, b, ctx) => {
    const u = requireUser(req);
    limit('pw:' + u.id, 8, 3600e3);
    const row = q('SELECT pass FROM staff WHERE id=?').get(u.id);
    if (!D.checkPassword(String(b.current || ''), row.pass))
      throw new HttpError(400, 'Your current password is not right.', 'pw');
    const np = String(b.next || '');
    if (np.length < 10) throw bad('Please choose a password of at least 10 characters.');
    if (np.toLowerCase() === String(u.email).toLowerCase()) throw bad('Your password cannot be your email address.');
    q('UPDATE staff SET pass=? WHERE id=?').run(D.hashPassword(np), u.id);
    const keep = D.sha(parseCookies(req).rs || '');
    q('DELETE FROM sessions WHERE staff_id=? AND h<>?').run(u.id, keep); // sign out every other device
    return { ok: true };
  });
};
