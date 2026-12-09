'use strict';
/* Optional trainee and mentor tiers, offboarding and the access review. */
const A = require('../../availability');
const D = require('../../db');
const { HttpError, bad } = require('../shared');

module.exports = function register(kit) {
  const { q, staffById, requireUser, tiersOn, route, requireAdmin, rowById, needTiers, ACCESS_ITEMS } = kit;

  route('POST', '/api/admin/mentor', (req, b) => {
    requireAdmin(req);
    needTiers();
    const r = rowById(b.id);
    if (!r || !['ombuds', 'trainee'].includes(r.role) || r.status === 'closed') throw bad('Not found.');
    if (b.mentorId == null || b.mentorId === '') {
      q('UPDATE staff SET mentor_id=NULL WHERE id=?').run(r.id);
      return { ok: true };
    }
    const m = rowById(b.mentorId);
    if (!m || m.role !== 'ombuds' || !m.is_mentor || m.status === 'closed')
      throw bad('Please choose a mentor from the list.');
    if (m.id === r.id) throw bad('Nobody can be their own mentor.');
    q('UPDATE staff SET mentor_id=? WHERE id=?').run(m.id, r.id);
    return { ok: true };
  });

  route('POST', '/api/admin/mentor-flag', (req, b) => {
    requireAdmin(req);
    needTiers();
    const r = rowById(b.id);
    if (!r || r.role !== 'ombuds' || r.status === 'closed') throw bad('Only an ombuds can be a mentor.');
    const on = b.isMentor === true;
    if (!on && q("SELECT COUNT(*) n FROM staff WHERE mentor_id=? AND status<>'closed'").get(r.id).n > 0)
      throw bad('Please give their mentees another mentor first.');
    q('UPDATE staff SET is_mentor=? WHERE id=?').run(on ? 1 : 0, r.id);
    return { ok: true };
  });

  route('POST', '/api/admin/promote', (req, b) => {
    requireAdmin(req);
    needTiers();
    const r = rowById(b.id);
    if (!r || r.role !== 'trainee' || r.status !== 'live') throw bad('Only an active trainee can be promoted.');
    q("UPDATE staff SET role='ombuds' WHERE id=?").run(r.id);
    return { ok: true };
  });

  route('GET', '/api/me/mentees', req => {
    const u = requireUser(req);
    needTiers();
    if (u.role !== 'ombuds' || !u.isMentor) throw new HttpError(403, 'This is for mentors.', 'forbidden');
    const now = Date.now(),
      d = new Date(now),
      monthWeek = (() => {
        const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
        x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
        return x.getTime();
      })();
    const mentees = q("SELECT * FROM staff WHERE mentor_id=? AND status<>'closed' ORDER BY name")
      .all(u.id)
      .map(D.toOmbuds)
      .map(m => {
        const conv = q(
            'SELECT seq,took_place,mentor_consulted,wellbeing_flag,week FROM conversations WHERE ombuds_id=?'
          ).all(m.id),
          recent = conv.filter(x => x.week >= now - 90 * A.DAY);
        return {
          id: m.id,
          name: m.name,
          role: m.role,
          status: m.status,
          conversations: conv.length,
          thisMonth: conv.filter(x => x.week >= monthWeek).length,
          reachedThree: conv.filter(x => x.seq === 3).length, // a count: which matter is never shown
          mentorNotYet: conv.filter(x => x.seq >= 3 && x.took_place === 'yes' && x.mentor_consulted !== 'yes').length,
          wellbeing: {
            heavy: recent.filter(x => x.wellbeing_flag === 'heavy').length,
            limit: recent.filter(x => x.wellbeing_flag === 'at my limit').length,
          },
          lastRecorded: conv.length ? Math.max(...conv.map(x => x.week)) : null,
        };
      });
    return { mentees };
  });

  /* Offboarding (spec 1.10): withdraw the profile first, honour or hand over bookings personally, notes destroyed, account closed, obligations restated. */
  route('POST', '/api/admin/offboard', (req, b) => {
    requireAdmin(req);
    const r = rowById(b.id);
    if (!r || !['ombuds', 'trainee'].includes(r.role) || r.status === 'closed') throw bad('Not found.');
    const upcoming = q("SELECT COUNT(*) n FROM contacts WHERE ombuds_id=? AND state='booked' AND slot>?").get(
      r.id,
      Date.now()
    ).n;
    if (upcoming > 0 && b.bookingsHandled !== true) {
      const e = new HttpError(
        409,
        `They still have ${upcoming} upcoming conversation${upcoming === 1 ? '' : 's'}. Honour them, or hand them over personally (never by an automated cancellation), then confirm.`,
        'bookings'
      );
      e.problems = { upcoming };
      throw e;
    }
    if (b.notesDestroyed !== true || b.restated !== true) throw bad('Please confirm every step of the checklist.');
    if (q("SELECT COUNT(*) n FROM staff WHERE mentor_id=? AND status<>'closed'").get(r.id).n > 0)
      throw bad('Please give their mentees another mentor first.');
    q("UPDATE staff SET status='closed', is_mentor=0 WHERE id=?").run(r.id); // closed first: the profile leaves every visitor list before access ends
    q('DELETE FROM sessions WHERE staff_id=?').run(r.id);
    return { ok: true };
  });

  route('GET', '/api/admin/access', req => {
    requireAdmin(req);
    const now = Date.now();
    const people = q(
      "SELECT id,name,email,role,status,is_mentor,mentor_id,sample FROM staff WHERE role IN ('ombuds','trainee','admin','director') ORDER BY CASE role WHEN 'director' THEN 0 WHEN 'admin' THEN 1 WHEN 'ombuds' THEN 2 ELSE 3 END, name"
    )
      .all()
      .map(p => ({
        id: p.id,
        name: p.name,
        email: p.email,
        role: p.role,
        status: p.status,
        isMentor: !!p.is_mentor,
        sample: !!p.sample,
        mentorName: p.mentor_id ? (staffById(p.mentor_id) || {}).name || null : null,
      }));
    const evidence = {
      staleTimes: q(
        "SELECT COUNT(*) n FROM contacts WHERE slot IS NOT NULL AND last < ? AND state IN ('booked','held','done','cancelled')"
      ).get(now - 31 * A.DAY).n,
      staleAddresses: q(
        'SELECT COUNT(*) n FROM contact_details d JOIN contacts c ON c.m=d.contact_m WHERE c.last < ?'
      ).get(now - 31 * A.DAY).n,
      closedAccounts: people.filter(p => p.status === 'closed').length,
    };
    const reviews = q(
      'SELECT r.id, r.at, r.items, s.name FROM access_reviews r LEFT JOIN staff s ON s.id=r.by_id ORDER BY r.id DESC LIMIT 8'
    )
      .all()
      .map(r => ({
        id: r.id,
        at: r.at,
        by: r.name,
        done: JSON.parse(r.items).filter(Boolean).length,
        of: ACCESS_ITEMS.length,
      }));
    return { items: ACCESS_ITEMS, people, evidence, reviews, tiers: tiersOn() };
  });

  route('POST', '/api/admin/access-review', (req, b) => {
    const u = requireAdmin(req);
    const items = Array.isArray(b.items) ? b.items.map(x => x === true) : [];
    if (items.length !== ACCESS_ITEMS.length) throw bad('Please answer every item.');
    q('INSERT INTO access_reviews(at,by_id,items) VALUES(?,?,?)').run(Date.now(), u.id, JSON.stringify(items));
    return { ok: true, complete: items.every(Boolean) };
  });
};
