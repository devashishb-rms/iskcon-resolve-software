'use strict';
/* An ombuds' own profile, photograph and acknowledgements. */
const PR = require('../../profile');
const { HttpError, bad } = require('../shared');

module.exports = function register(kit) {
  const { ref, q, liveOmbuds, requireUser, route, P2, cleanPhoto, putPhoto, photoOut } = kit;

  route('POST', '/api/me/photo', (req, b) => {
    const u = requireUser(req);
    if (!['ombuds', 'trainee'].includes(u.role)) throw bad('This page is for ombuds.');
    const live = u.status === 'live';
    putPhoto(u.id, cleanPhoto(b), live);
    return { ok: true, pending: live };
  });

  route('POST', '/api/me/photo/remove', req => {
    const u = requireUser(req);
    if (u.status === 'live')
      q('UPDATE photos SET new_mime=NULL, new_data=NULL, new_updated=NULL WHERE staff_id=?').run(u.id);
    else q('DELETE FROM photos WHERE staff_id=?').run(u.id);
    return { ok: true };
  });

  route('GET', '/api/photo', req => {
    const id = new URL(req.url, 'http://x').searchParams.get('id') || '',
      o = liveOmbuds(id);
    if (!o) throw new HttpError(404, 'No photograph.');
    return photoOut(q('SELECT * FROM photos WHERE staff_id=?').get(id), 'cur', 'public, max-age=86400');
  });
  // addresses carry ?v=<time>, so a new photograph is a new address
  route('GET', '/api/me/photo', req => {
    const u = requireUser(req),
      which = new URL(req.url, 'http://x').searchParams.get('which') === 'new' ? 'new' : 'cur';
    return photoOut(q('SELECT * FROM photos WHERE staff_id=?').get(u.id), which, 'private, no-store');
  });

  /* --- the three acknowledgements (spec 1.8), and the yearly confirmation of exclusions (spec 4.7) --- */
  route('POST', '/api/me/acks', (req, b) => {
    const u = requireUser(req);
    if (u.role !== 'ombuds') throw bad('This is for ombuds.');
    if (!(Array.isArray(b.acks) && b.acks.length === 3 && b.acks.every(x => x === true)))
      throw bad('Please read and tick all three acknowledgements.');
    q('UPDATE staff SET acks_at=? WHERE id=?').run(Date.now(), u.id);
    return { ok: true };
  });

  route('POST', '/api/me/declare-exclusions', req => {
    const u = requireUser(req);
    if (u.role !== 'ombuds') throw bad('This is for ombuds.');
    q('UPDATE staff SET excl_declared=? WHERE id=?').run(Date.now(), u.id);
    return { ok: true, at: Date.now() };
  });

  /* --- the ombuds' own profile page: edit any time --- */
  route('GET', '/api/me/profile', req => {
    const u = requireUser(req);
    const cur = PR.formOf(u, ref),
      draft = u.pending || (P2(q('SELECT draft FROM staff WHERE id=?').get(u.id).draft || 'null') || {}).form || null;
    const ph =
      q('SELECT updated, new_updated, (data IS NOT NULL) h, (new_data IS NOT NULL) n FROM photos WHERE staff_id=?').get(
        u.id
      ) || {};
    return {
      photo: { cur: !!ph.h, pending: !!ph.n, v: ph.new_updated || ph.updated || 0 },
      form: draft || cur,
      live: cur,
      status: u.status,
      pending: !!u.pending,
      changed: u.pending ? PR.diff(cur, u.pending) : [],
      sentBack: u.sentBack,
      limit: u.limit,
    };
  });

  route('PUT', '/api/me/profile', (req, b) => {
    const u = requireUser(req);
    if (!['ombuds', 'trainee'].includes(u.role)) throw bad('This page is for ombuds.');
    const c = PR.cleanDetails(b.form, ref);
    if (c.problems) {
      const e = new HttpError(422, 'Some answers still need attention.', 'incomplete');
      e.problems = c.problems;
      throw e;
    }
    const lim = PR.LIMITS.includes(+b.limit) ? +b.limit : u.limit;
    q('UPDATE staff SET limit_m=? WHERE id=?').run(lim, u.id); // the monthly limit applies at once
    const cur = PR.formOf(u, ref);
    if (u.status === 'live') {
      const changed = PR.diff(cur, c.value);
      q('UPDATE staff SET pending=?, draft=NULL, sent_back=NULL WHERE id=?').run(
        changed.length ? JSON.stringify(c.value) : null,
        u.id
      );
      return { ok: true, status: 'live', pending: changed.length > 0, changed };
    }
    // invited/pending/paused: details are not visible to anyone yet, so they are saved straight away
    const cols = PR.applyColumns(c.value, ref),
      keys = Object.keys(cols);
    q(
      `UPDATE staff SET ${keys.map(k => k + '=?').join(', ')}, status=CASE WHEN status='paused' THEN 'paused' ELSE 'pending' END, sent_back=NULL, draft=NULL, submitted=COALESCE(submitted,?) WHERE id=?`
    ).run(...keys.map(k => cols[k]), Date.now(), u.id);
    return {
      ok: true,
      status: u.status === 'paused' ? 'paused' : 'pending',
      pending: u.status !== 'paused',
      changed: [],
    };
  });
};
