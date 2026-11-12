'use strict';
/* Project Manager and Director: invitations, offers to serve, review and approval, settings, reports, coverage. */
const crypto = require('crypto');
const A = require('../../availability');
const D = require('../../db');
const PR = require('../../profile');
const G = require('../../google');
const RP = require('../../reports');
const { SEND_BACK_REASONS, INVITE_DAYS, HttpError, bad } = require('../shared');

module.exports = function register(kit) {
  const {
    ref,
    q,
    settings,
    mailer,
    slotsOf,
    tiersOn,
    route,
    requireAdmin,
    newToken,
    rowById,
    emailInvite,
    adminRow,
    photoNew,
    P2,
    photoOut,
    db,
  } = kit;
  route('GET', '/api/admin/audit', req => {
    requireAdmin(req);
    return {
      entries: q(
        'SELECT a.at, a.action, a.target, s.name AS who, t.name AS target_name FROM audit_log a LEFT JOIN staff s ON s.id=a.staff_id LEFT JOIN staff t ON t.id=a.target ORDER BY a.id DESC LIMIT 300'
      ).all(),
    };
  });

  route('POST', '/api/admin/invite', async (req, b, ctx) => {
    requireAdmin(req);
    const name = String(b.name || '').trim(),
      email = String(b.email || '')
        .trim()
        .toLowerCase();
    if (name.length < 2 || name.length > 80) throw bad('Please enter the name to greet them by.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('That does not look like an email address.');
    if (q('SELECT 1 FROM staff WHERE email=?').get(email))
      throw new HttpError(409, 'Someone with that email address already has an account or an invitation.', 'exists');
    const id = 'u' + crypto.randomBytes(4).toString('hex'),
      tk = newToken();
    const role = tiersOn() && b.role === 'trainee' ? 'trainee' : 'ombuds';
    q(
      `INSERT INTO staff(id,email,role,status,invited_name,name,created,invite_hash,invite_exp,langs,g,reg,utc_off,tz,limit_m) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      id,
      email,
      role,
      'invited',
      name,
      name,
      Date.now(),
      D.sha(tk),
      Date.now() + INVITE_DAYS * A.DAY,
      '[]',
      '',
      '',
      0,
      'UTC+0',
      3
    );
    if (typeof b.interestId === 'string') q('DELETE FROM interest WHERE id=?').run(b.interestId); // their details now live on their own profile
    return {
      id,
      token: tk,
      days: INVITE_DAYS,
      emailed: b.send ? await emailInvite(req, ctx, email, name, tk) : false,
      mail: !!mailer,
    };
  });

  route('GET', '/api/admin/interest', req => {
    requireAdmin(req);
    return {
      interest: q('SELECT * FROM interest ORDER BY created DESC')
        .all()
        .map(r => ({
          id: r.id,
          created: r.created,
          name: r.name,
          email: r.email,
          langs: P2(r.langs) || [],
          loc: r.loc,
          note: r.note,
        })),
    };
  });

  route('POST', '/api/admin/interest/remove', (req, b) => {
    requireAdmin(req);
    q('DELETE FROM interest WHERE id=?').run(String(b.id || ''));
    return { ok: true };
  });

  route('POST', '/api/admin/reinvite', async (req, b, ctx) => {
    requireAdmin(req);
    const r = rowById(b.id);
    if (!r || r.status !== 'invited') throw bad('Only people who have not yet submitted can be re-invited.');
    const tk = newToken();
    q('UPDATE staff SET invite_hash=?, invite_exp=? WHERE id=?').run(D.sha(tk), Date.now() + INVITE_DAYS * A.DAY, r.id);
    return {
      id: r.id,
      token: tk,
      days: INVITE_DAYS,
      emailed: b.send ? await emailInvite(req, ctx, r.email, r.invited_name || r.name, tk) : false,
      mail: !!mailer,
    };
  });

  route('GET', '/api/admin/ombuds', req => {
    requireAdmin(req);
    const rows = q(
      "SELECT * FROM staff WHERE role IN ('ombuds','trainee') ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'invited' THEN 1 WHEN 'live' THEN 2 ELSE 3 END, name"
    ).all();
    return { ombuds: rows.map(adminRow), reasons: SEND_BACK_REASONS, google: G.configured(), mail: !!mailer };
  });

  route('POST', '/api/admin/approve', (req, b) => {
    requireAdmin(req);
    const r = rowById(b.id);
    if (!r) throw bad('Not found.');
    const o = D.toOmbuds(r);
    if (r.status === 'pending') {
      if (
        tiersOn() &&
        !r.mentor_id &&
        q("SELECT COUNT(*) n FROM staff WHERE is_mentor=1 AND role='ombuds' AND status='live'").get().n > 0
      )
        throw bad('Please assign a mentor first (spec 1.8: everyone is onboarded with a named mentor).');
      q("UPDATE staff SET status='live', sent_back=NULL, pending=NULL, draft=NULL WHERE id=?").run(r.id);
    } else if (r.status === 'live' && (o.pending || photoNew(r.id))) {
      if (o.pending) {
        const c = PR.applyColumns(o.pending, ref),
          keys = Object.keys(c);
        q(
          `UPDATE staff SET ${keys.map(k => k + '=?').join(', ')}, pending=NULL, sent_back=NULL, draft=NULL WHERE id=?`
        ).run(...keys.map(k => c[k]), r.id);
      }
      q(
        'UPDATE photos SET mime=new_mime, data=new_data, updated=new_updated, new_mime=NULL, new_data=NULL, new_updated=NULL WHERE staff_id=? AND new_data IS NOT NULL'
      ).run(r.id);
    } else throw bad('There is nothing waiting for approval.');
    return { ok: true };
  });

  route('POST', '/api/admin/sendback', (req, b) => {
    requireAdmin(req);
    const r = rowById(b.id);
    if (!r) throw bad('Not found.');
    if (!SEND_BACK_REASONS.includes(b.reason)) throw bad('Please choose a reason from the list.');
    const o = D.toOmbuds(r);
    if (r.status === 'pending') q("UPDATE staff SET status='invited', sent_back=? WHERE id=?").run(b.reason, r.id);
    else if (r.status === 'live' && (o.pending || photoNew(r.id))) {
      if (o.pending)
        q('UPDATE staff SET draft=?, pending=NULL, sent_back=? WHERE id=?').run(
          JSON.stringify(o.pending),
          b.reason,
          r.id
        );
      else q('UPDATE staff SET sent_back=? WHERE id=?').run(b.reason, r.id);
      q('UPDATE photos SET new_mime=NULL, new_data=NULL, new_updated=NULL WHERE staff_id=?').run(r.id);
    } else throw bad('There is nothing waiting for approval.');
    return { ok: true };
  });

  route('POST', '/api/admin/pause', (req, b) => {
    requireAdmin(req);
    const r = rowById(b.id);
    if (!r || r.status !== 'live') throw bad('Only a live ombuds can be paused.');
    q("UPDATE staff SET status='paused' WHERE id=?").run(r.id);
    return { ok: true };
  });

  route('POST', '/api/admin/resume', (req, b) => {
    requireAdmin(req);
    const r = rowById(b.id);
    if (!r || r.status !== 'paused') throw bad('Only a paused ombuds can be resumed.');
    q("UPDATE staff SET status='live' WHERE id=?").run(r.id);
    return { ok: true };
  });

  /* Organisation-wide options (survey choice, mentor tiers). Only the Project Manager and Director can read or change them. */
  route('GET', '/api/admin/settings', req => {
    requireAdmin(req);
    return { settings: settings.describe() };
  });

  route('POST', '/api/admin/settings', (req, b) => {
    requireAdmin(req);
    const r = settings.set(String(b.key || ''), String(b.value || ''));
    if (r.error) throw bad(r.error);
    return { settings: settings.describe() };
  });

  /* The three reports (spec 3.5). Counts only. Per-person wellbeing figures are for the Director only. */
  route('GET', '/api/admin/reports', req => {
    const u = requireAdmin(req),
      sp = new URL(req.url, 'http://x').searchParams,
      which = sp.get('which');
    if (which === 'funnel') return { funnel: RP.funnel(db) };
    if (which === 'capacity') {
      const panel = q("SELECT * FROM staff WHERE role='ombuds' AND status='live'")
        .all()
        .map(D.toOmbuds)
        .map(o => Object.assign(o, { slots: slotsOf(o) }));
      return { capacity: RP.capacity(db, ref, { panel, role: u.role }) };
    }
    if (which === 'annual') {
      const year = Math.floor(+sp.get('year')) || new Date().getUTCFullYear();
      return {
        annual: RP.annual(db, ref, year),
        survey: RP.surveyOutcomes(db),
        years: q('SELECT DISTINCT year FROM annual_cases ORDER BY year DESC')
          .all()
          .map(r => r.year),
      };
    }
    throw bad('Choose a report: capacity, funnel or annual.');
  });

  route('GET', '/api/admin/coverage', req => {
    requireAdmin(req);
    const live = q("SELECT * FROM staff WHERE role='ombuds' AND status='live'").all().map(D.toOmbuds);
    const tally = (list, f) => {
      const m = {};
      list.forEach(o =>
        f(o).forEach(k => {
          m[k] = (m[k] || 0) + 1;
        })
      );
      return m;
    };
    const langs = tally(live, o => o.langs),
      regs = tally(live, o => [o.reg]),
      skills = tally(live, o => o.skills),
      cats = tally(live, o => o.expCats.map(String));
    return {
      live: live.length,
      langs,
      regs,
      skills,
      cats,
      gapRegions: ref.REGIONS.filter(r => !regs[r.id]).map(r => r.label),
      gapLangs: Object.keys(ref.LANGS)
        .filter(k => !langs[k])
        .map(k => ref.LANGS[k]),
      gapCats: ref.CATS.map((c, i) => [c[0], i])
        .filter(([, i]) => !cats[i])
        .map(([n]) => n),
    };
  });

  route('GET', '/api/admin/photo', req => {
    requireAdmin(req);
    const sp = new URL(req.url, 'http://x').searchParams;
    return photoOut(
      q('SELECT * FROM photos WHERE staff_id=?').get(sp.get('id') || ''),
      sp.get('which') === 'new' ? 'new' : 'cur',
      'private, no-store'
    );
  });
};
