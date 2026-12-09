'use strict';
/* The helpers every route group shares: database access, rate limiting, sessions, booking logic, mail jobs, the purge, and the dispatcher.
   createKit(db, opts) returns them as one object; each file in ./routes registers its own routes against it. */
const crypto = require('crypto');
const A = require('../availability');
const D = require('../db');
const PR = require('../profile');
const G = require('../google');
const M = require('../mail');
const E = require('../emails');
const C = require('../crypto');
const SET = require('../settings').makeSettings;
const { SESSION_MS, INVITE_DAYS, HttpError, bad, readJson, ADMIN_IDLE_MS } = require('./shared');

function createKit(db, opts = {}) {
  const ref = D.loadReference();

  const REGION_IDS = new Set(ref.REGIONS.map(r => r.id)),
    LANG_IDS = new Set(Object.keys(ref.LANGS)),
    HEARD = new Set(ref.HEARD);

  const q = sql => db.prepare(sql);

  const loadForms = require('../forms').makeForms(opts.formsFile);

  const settings = SET(db, { specReady: () => loadForms().specReady });

  const mailer = M.createMailer(opts.mailer);
  // null when email is not set up
  const box = C.makeBox(C.loadKey(opts.dbPath));
  // encrypts the optional name and email

  /* ---------- tiny in-memory rate limiter (never written to disk, so no IP is kept) ---------- */
  const hits = new Map();

  function limit(key, max, windowMs) {
    const now = Date.now(),
      a = (hits.get(key) || []).filter(t => t > now - windowMs);
    if (a.length >= max) {
      hits.set(key, a);
      throw new HttpError(429, 'Too many attempts. Please wait a little and try again.', 'rate');
    }
    a.push(now);
    hits.set(key, a);
  }

  setInterval(() => {
    const now = Date.now();
    for (const [k, a] of hits) if (!a.some(t => t > now - 3600e3)) hits.delete(k);
  }, 600e3).unref();

  /* ---------- helpers ---------- */
  const staffById = id => D.toOmbuds(q('SELECT * FROM staff WHERE id=?').get(id));

  const liveOmbuds = id => {
    const o = staffById(id);
    return o && o.role === 'ombuds' && o.status === 'live' ? o : null;
  };

  function bookedFor(oid, exceptM) {
    const rows = q("SELECT slot,m FROM contacts WHERE ombuds_id=? AND state='booked' AND slot IS NOT NULL").all(oid);
    const booked = new Set(),
      monthly = {};
    rows.forEach(r => {
      if (r.m === exceptM) return;
      booked.add(r.slot);
      const k = A.monthKey(r.slot);
      monthly[k] = (monthly[k] || 0) + 1;
    });
    return { booked, monthly };
  }

  function slotsOf(o, exceptM) {
    const { booked, monthly } = bookedFor(o.id, exceptM);
    return A.slotsFor(o, booked, monthly);
  }

  function count(k, n = 1) {
    q('INSERT INTO counters(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=v+?').run(k, n, n);
  }

  const stateOf = c => (c.state === 'booked' && c.slot && c.slot + A.SLOT * 60000 < Date.now() ? 'held' : c.state);

  function ticketView(c) {
    const o = staffById(c.ombuds_id),
      u = q('SELECT * FROM anon_users WHERE n=?').get(c.user_n);
    return {
      id: 'contact-' + c.m,
      userId: 'anonymous-user-' + c.user_n,
      state: stateOf(c),
      slot: c.slot,
      camOff: !!c.cam_off,
      trainee: c.trainee,
      joining: c.joining,
      connection: c.connection,
      door: c.door,
      meetUrl: stateOf(c) === 'booked' || stateOf(c) === 'held' ? c.meet_url : null,
      region: u ? u.region : '',
      lang: u ? u.lang : '',
      email: (() => {
        const det = q('SELECT email_enc FROM contact_details WHERE contact_m=?').get(c.m);
        return det ? masked(box.open(det.email_enc)) : null;
      })(),
      ombuds: o ? { id: o.id, name: o.name, g: o.g, off: o.off, tz: o.tz, langs: o.langs } : null,
    };
  }

  const contactByToken = tk => {
    if (typeof tk !== 'string' || tk.length < 16 || tk.length > 200) return null;
    return q('SELECT * FROM contacts WHERE token_hash=?').get(D.sha(tk));
  };

  /* The case number is cleared once its matter is closed (the record then identifies nobody). While a matter is still open it stays, so the ombuds can still file the report and close it. */
  const KEEP_OPEN_CASE =
    'case_no = CASE WHEN EXISTS(SELECT 1 FROM cases WHERE cases.case_number = contacts.case_no) THEN NULL ELSE case_no END';

  function generalise(c) {
    q(
      `UPDATE contacts SET token_hash=NULL, slot=NULL, meet_url=NULL, ${KEEP_OPEN_CASE}, state='generalised' WHERE m=?`
    ).run(c.m);
    dropContact(c.m);
  }

  /* ---------- the optional email contact (option C): any name, any address, kept at most 30 days ---------- */
  function dropContact(m) {
    q('DELETE FROM contact_details WHERE contact_m=?').run(m);
    q('DELETE FROM email_jobs WHERE contact_m=?').run(m);
  }

  const masked = e => {
    const [u, d] = String(e).split('@');
    return (u ? u[0] : '') + '***@' + (d || '');
  };

  function cleanContact(c) {
    if (!c || typeof c !== 'object') return null;
    const email = String(c.email || '').trim();
    if (!email) return null;
    if (email.length > 120 || !/^[^\s@<>",;:\\]+@[^\s@<>",;:\\]+\.[^\s@<>",;:\\]{2,}$/.test(email))
      throw bad('That does not look like an email address. Check it, or leave it blank.');
    const name = String(c.name || '')
      // eslint-disable-next-line no-control-regex -- stripping control characters is the point
      .replace(/[\u0000-\u001f\u007f<>]/g, '')
      .trim()
      .slice(0, 60);
    let tz = 'UTC';
    try {
      new Intl.DateTimeFormat('en', { timeZone: String(c.tz) });
      tz = String(c.tz);
    } catch (e) {
      /* keep UTC */
    }
    return { email, name, tz, plain: c.plain !== false };
  }

  function tzOffsetMin(utc, tz) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
        .formatToParts(new Date(utc))
        .map(x => [x.type, x.value])
    );
    return (
      (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(utc / 1000) * 1000) / 60000
    );
  }

  /* 09:00 on the day that is `days` after the local date of afterMs, in the visitor's own time zone */
  function localNine(afterMs, days, tz) {
    const off = tzOffsetMin(afterMs, tz),
      l = new Date(afterMs + off * 60000),
      guess = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() + days, 9, 0, 0);
    let utc = guess - off * 60000;
    const off2 = tzOffsetMin(utc, tz);
    if (off2 !== off) utc = guess - off2 * 60000;
    return utc;
  }

  function scheduleJobs(m, slot, tz, kinds) {
    q("DELETE FROM email_jobs WHERE contact_m=? AND state='pending' AND kind IN ('morning','threeweek','moved')").run(
      m
    );
    const ins = q('INSERT INTO email_jobs(contact_m,kind,due) VALUES(?,?,?)'),
      now = Date.now();
    kinds.forEach(k =>
      ins.run(
        m,
        k,
        k === 'morning' ? localNine(slot + A.SLOT * 60000, 1, tz) : k === 'threeweek' ? localNine(slot, 21, tz) : now
      )
    );
  }

  function originOf(req, ctx) {
    if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost',
      o = (ctx.secure ? 'https://' : 'http://') + host;
    return /^https?:\/\/[\w.:-]+$/.test(o) ? o : 'http://localhost';
  }

  /* Send what is due. Runs every minute from server.js; also right after a booking. A failure retries with back-off, five times. */
  async function runMail(now = Date.now()) {
    if (!mailer) return 0;
    const jobs = q("SELECT * FROM email_jobs WHERE state='pending' AND due<=? ORDER BY due LIMIT 20").all(now);
    let sent = 0;
    for (const j of jobs) {
      const c = q('SELECT * FROM contacts WHERE m=?').get(j.contact_m),
        det = q('SELECT * FROM contact_details WHERE contact_m=?').get(j.contact_m),
        o = c && staffById(c.ombuds_id);
      const needsBooked = j.kind === 'confirm' || j.kind === 'moved';
      if (j.kind === 'threeweek' && publicConfig().survey !== 'spec') {
        q("UPDATE email_jobs SET state='skipped' WHERE id=?").run(j.id);
        continue;
      } // the ten-question survey is asked once, from the ticket page
      if (
        !c ||
        !det ||
        !o ||
        c.state === 'generalised' ||
        c.state === 'cancelled' ||
        (needsBooked && stateOf(c) !== 'booked')
      ) {
        q("UPDATE email_jobs SET state='skipped' WHERE id=?").run(j.id);
        continue;
      }
      const d = {
        name: box.open(det.name_enc),
        plain: !!det.plain,
        tz: det.tz,
        ui_lang: det.ui_lang,
        origin: det.origin,
        ticketUrl: det.origin + '/#ticket/' + box.open(det.ticket_enc),
        meetUrl: c.meet_url,
        slot: c.slot,
        ombuds: { id: o.id, name: o.name, g: o.g, off: o.off },
      };
      const mail = E[j.kind](d);
      try {
        await mailer.send({ to: box.open(det.email_enc), subject: mail.subject, text: mail.text });
        q("UPDATE email_jobs SET state='sent' WHERE id=?").run(j.id);
        sent++;
      } catch (e) {
        const t = j.tries + 1;
        q('UPDATE email_jobs SET tries=?, state=?, due=? WHERE id=?').run(
          t,
          t >= 5 ? 'failed' : 'pending',
          now + t * 10 * 60e3,
          j.id
        );
        console.error('[mail]', j.kind, e.message);
      }
    }
    return sent;
  }

  /* The nightly job: 30 days after the last conversation the exact time, the ticket and the video link are deleted. The numbered rows stay. */
  function purge(now = Date.now()) {
    const rows = q("SELECT m FROM contacts WHERE state IN ('booked','held','done','cancelled') AND last <= ?").all(
      now - 30 * A.DAY
    );
    rows.forEach(r => {
      q(
        `UPDATE contacts SET token_hash=NULL, slot=NULL, meet_url=NULL, ${KEEP_OPEN_CASE}, state='generalised' WHERE m=?`
      ).run(r.m);
      dropContact(r.m);
    });
    q("DELETE FROM contact_details WHERE contact_m IN (SELECT m FROM contacts WHERE state='generalised')").run(); // belt and braces
    q("DELETE FROM email_jobs WHERE state<>'pending' AND due < ?").run(now - 30 * A.DAY);
    q('DELETE FROM sessions WHERE exp < ?').run(now);
    q('DELETE FROM audit_log WHERE at < ?').run(now - 400 * A.DAY);
    q('DELETE FROM interest WHERE created < ?').run(now - 90 * A.DAY); // an offer to serve is kept 90 days at most
    return rows.length;
  }

  /* ---------- sessions (staff only) ---------- */
  function parseCookies(req) {
    const o = {};
    String(req.headers.cookie || '')
      .split(';')
      .forEach(p => {
        const i = p.indexOf('=');
        if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
      });
    return o;
  }

  function sessionUser(req) {
    const sid = parseCookies(req).rs;
    if (!sid) return null;
    const s = q('SELECT * FROM sessions WHERE h=? AND exp>?').get(D.sha(sid), Date.now());
    if (!s) return null;
    const u = staffById(s.staff_id);
    if (!u || u.status === 'closed') return null;
    const now = Date.now(),
      last = s.seen || s.exp - SESSION_MS;
    if (['admin', 'director'].includes(u.role) && now - last > ADMIN_IDLE_MS) {
      q('DELETE FROM sessions WHERE h=?').run(s.h); // idle too long: sign in again
      return null;
    }
    if (now - last > 60e3) q('UPDATE sessions SET seen=? WHERE h=?').run(now, s.h);
    return u;
  }

  function requireUser(req) {
    const u = sessionUser(req);
    if (!u) throw new HttpError(401, 'Please sign in.', 'auth');
    return u;
  }

  const tiersOn = () => settings.get('mentor_tiers') === 'on';
  // the optional Trainee and Mentor tiers
  const privateProfile = u => ({
    tiers: tiersOn(),
    isMentor: !!u.isMentor,
    mentorName: u.mentorId ? (staffById(u.mentorId) || {}).name || null : null,
    id: u.id,
    email: u.email,
    role: u.role,
    name: u.name || u.invitedName,
    tz: u.tz,
    off: u.off,
    status: u.status,
    limit: u.limit,
    langs: u.langs,
    g: u.g,
    reg: u.reg,
    sentBack: u.sentBack,
    hasPending: !!u.pending,
    acksNeeded: u.role === 'ombuds' && !u.acksAt,
    exclDeclared: u.exclDeclared || null,
    exclDue: u.role === 'ombuds' && (!u.exclDeclared || Date.now() - u.exclDeclared > 335 * A.DAY),
  });

  /* ---------- the routes ---------- */
  const R = {};

  /* The administrators' activity log: who did what, to which person, and when. It records the action and the staff id acted on, nothing else:
     never a visitor, never what anyone wrote. Listed here, in one place, so that adding an administrative action means adding a line. */
  const AUDITED = {
    'POST /api/login': 'sign_in',
    'GET /api/admin/ombuds': 'view_panel',
    'GET /api/admin/photo': 'view_photo',
    'POST /api/admin/invite': 'invite',
    'POST /api/admin/reinvite': 'reinvite',
    'POST /api/admin/interest/remove': 'decline_offer',
    'POST /api/admin/approve': 'approve',
    'POST /api/admin/sendback': 'send_back',
    'POST /api/admin/pause': 'pause',
    'POST /api/admin/resume': 'resume',
    'POST /api/admin/settings': 'change_setting',
    'POST /api/admin/mentor': 'set_mentor',
    'POST /api/admin/mentor-flag': 'mentor_flag',
    'POST /api/admin/promote': 'promote',
    'POST /api/admin/offboard': 'offboard',
    'POST /api/admin/access-review': 'access_review',
  };
  function writeAudit(req, action, body, out) {
    const who = action === 'sign_in' ? out && out.user : sessionUser(req);
    if (!who || !['admin', 'director'].includes(who.role)) return; // only administrators' actions are logged
    const sp = new URL(req.url, 'http://x').searchParams;
    const t = String(
      (body && (body.id || body.key)) || (out && typeof out.id === 'string' && out.id) || sp.get('id') || ''
    ).slice(0, 60);
    q('INSERT INTO audit_log(at,staff_id,action,target) VALUES(?,?,?,?)').run(Date.now(), who.id, action, t || null);
  }
  const route = (method, p, fn) => {
    const key = method + ' ' + p,
      action = AUDITED[key];
    R[key] = action
      ? async (req, b, ctx, res) => {
          const out = await fn(req, b, ctx, res);
          try {
            writeAudit(req, action, b, out);
          } catch (e) {
            console.error('[audit]', e.message); // never let the log break the action
          }
          return out;
        }
      : fn;
  };

  /* ====================== onboarding ======================
     The Administrator invites by email -> the person fills in their details (draft saved on the server, keyed by the private link)
     -> creates their account with a password or Google -> waits for approval -> goes live.
     Availability and the monthly limit apply at once; anything a visitor reads, or that affects matching, waits for approval. */
  const requireAdmin = req => {
    const u = requireUser(req);
    if (!['admin', 'director'].includes(u.role))
      throw new HttpError(403, 'Only the Administrator can do that.', 'forbidden');
    return u;
  };

  const newToken = () => crypto.randomBytes(24).toString('base64url');

  const rowById = id => q('SELECT * FROM staff WHERE id=?').get(id);

  const inviteRow = tk => {
    if (typeof tk !== 'string' || tk.length < 20 || tk.length > 100) return null;
    const r = q('SELECT * FROM staff WHERE invite_hash=? AND invite_exp>?').get(D.sha(tk), Date.now());
    return r && r.status === 'invited' ? r : null;
  };

  const startSession = (id, ctx) => {
    const sid = crypto.randomBytes(24).toString('base64url');
    q('INSERT INTO sessions(h,staff_id,exp) VALUES(?,?,?)').run(D.sha(sid), id, Date.now() + SESSION_MS);
    ctx.setCookie(
      `rs=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${ctx.secure ? '; Secure' : ''}`
    );
  };

  const blankForm = name => ({
    name: name || '',
    legal: '',
    g: '',
    speaks: 'anyone',
    reg: '',
    city: '',
    temple: '',
    tz: '',
    lvl: {},
    skills: [],
    domains: [],
    yrs: '',
    oyrs: '',
    expCats: [],
    seva: '',
    shown: { seva: false, temple: false, city: false },
    exR: [],
    exT: [],
    bio: '',
  });

  const availOf = o => ({ tpl: o.tpl || {}, ovr: o.ovr || {}, limit: o.limit || 3 });

  function cleanAvail(b) {
    let tpl, ovr;
    try {
      tpl = A.cleanTemplate(b.tpl || {});
      ovr = A.cleanOverrides(b.ovr || {});
    } catch (e) {
      throw bad(e.message);
    }
    const limit = PR.LIMITS.includes(+b.limit) ? +b.limit : 3;
    return { tpl, ovr, limit };
  }

  const hasHours = tpl => Object.values(tpl).some(ws => ws.length);

  /* If email is set up, the invitation can be sent from here. Otherwise the Administrator copies the private link. */
  async function emailInvite(req, ctx, to, name, tk) {
    if (!mailer) return false;
    try {
      await mailer.send({
        to,
        subject: 'Your ISKCON Resolve ombuds profile',
        text: `Dear ${name},\n\nPlease tell us about yourself and when you are free. It takes about ten minutes, and works on a phone.\n\n${originOf(req, ctx)}/#join/${tk}\n\nThe link is private to you. It works for ${INVITE_DAYS} days.\n\nISKCON Resolve\n`,
      });
      return true;
    } catch (e) {
      console.error('[invite mail]', e.message);
      return false;
    }
  }

  function adminRow(r) {
    const o = D.toOmbuds(r),
      cur = PR.formOf(o, ref),
      complete = !PR.cleanDetails(cur, ref).problems;
    const proposed = o.pending || null,
      ph = q('SELECT (data IS NOT NULL) h, (new_data IS NOT NULL) n FROM photos WHERE staff_id=?').get(r.id) || {};
    const changed = proposed ? PR.diff(cur, proposed) : [];
    if (ph.n && o.status === 'live') changed.push('photo');
    const mentor = o.mentorId ? staffById(o.mentorId) : null,
      upcoming = q("SELECT COUNT(*) n FROM contacts WHERE ombuds_id=? AND state='booked' AND slot>?").get(
        o.id,
        Date.now()
      ).n;
    return {
      isMentor: !!o.isMentor,
      mentorId: o.mentorId || null,
      mentorName: mentor ? mentor.name : null,
      upcoming,
      menteeCount: q("SELECT COUNT(*) n FROM staff WHERE mentor_id=? AND status<>'closed'").get(o.id).n,
      id: o.id,
      email: o.email,
      role: o.role,
      status: o.status,
      sample: o.sample,
      sentBack: o.sentBack,
      name: o.name,
      legal: o.legalName,
      hasLogin: !!r.pass || !!r.google_sub,
      langs: o.langs,
      reg: o.reg,
      tz: o.tz,
      seva: o.seva,
      temple: o.temple,
      city: o.city,
      limit: o.limit,
      complete,
      invitedName: o.invitedName,
      submitted: o.submitted,
      acksAt: o.acksAt,
      exclDeclared: o.exclDeclared,
      hasPhoto: !!ph.h,
      photoPending: !!ph.n,
      invitePending: !!r.invite_hash,
      inviteExpired: !!r.invite_hash && r.invite_exp < Date.now(),
      nextSlot: o.status === 'live' ? slotsOf(o)[0] || null : null,
      slotCount: o.status === 'live' ? slotsOf(o).length : 0,
      review:
        o.status === 'pending'
          ? { current: null, proposed: cur, changed: [...Object.keys(cur), ...(ph.h ? ['photo'] : [])] }
          : proposed || (ph.n && o.status === 'live')
            ? { current: cur, proposed: proposed || cur, changed }
            : null,
    };
  }

  const photoNew = id => q('SELECT 1 x FROM photos WHERE staff_id=? AND new_data IS NOT NULL').get(id);

  const P2 = s => {
    try {
      return JSON.parse(s);
    } catch (e) {
      return null;
    }
  };

  function finalizeJoin(r, form, avail, passHash, googleSub, ctx) {
    const cols = PR.applyColumns(form, ref),
      keys = Object.keys(cols);
    q(
      `UPDATE staff SET ${keys.map(k => k + '=?').join(', ')}, tpl=?, ovr=?, limit_m=?, pass=COALESCE(?,pass), google_sub=COALESCE(?,google_sub), status='pending', sent_back=NULL, draft=NULL, pending=NULL, submitted=?, invite_hash=NULL, invite_exp=NULL WHERE id=?`
    ).run(
      ...keys.map(k => cols[k]),
      JSON.stringify(avail.tpl),
      JSON.stringify(avail.ovr),
      avail.limit,
      passHash,
      googleSub,
      Date.now(),
      r.id
    );
    q('UPDATE staff SET acks_at=?, excl_declared=? WHERE id=?').run(Date.now(), Date.now(), r.id); // the acknowledgements were ticked, and the exclusions confirmed, in this same sitting
    startSession(r.id, ctx);
  }

  /* --- photographs: JPEG, PNG or WebP, up to 400 KB (the page shrinks it first). Visitors see it only for a live ombuds; changes by a live ombuds wait for approval. --- */
  const sniff = buf =>
    buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
      ? 'image/jpeg'
      : buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        ? 'image/png'
        : buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP'
          ? 'image/webp'
          : null;

  function cleanPhoto(b) {
    const raw = String(b.data || '');
    if (raw.length > 600000) throw bad('That photograph is too large. Please choose a smaller one.');
    const buf = Buffer.from(raw, 'base64');
    if (buf.length < 200) throw bad('That does not look like a photograph.');
    if (buf.length > 400 * 1024) throw bad('That photograph is too large. Please choose a smaller one.');
    const mime = sniff(buf);
    if (!mime) throw bad('Please use a JPEG, PNG or WebP photograph.');
    return { mime, buf };
  }

  const putPhoto = (id, p, pending) =>
    pending
      ? q(
          'INSERT INTO photos(staff_id,new_mime,new_data,new_updated) VALUES(?,?,?,?) ON CONFLICT(staff_id) DO UPDATE SET new_mime=excluded.new_mime,new_data=excluded.new_data,new_updated=excluded.new_updated'
        ).run(id, p.mime, p.buf, Date.now())
      : q(
          'INSERT INTO photos(staff_id,mime,data,updated) VALUES(?,?,?,?) ON CONFLICT(staff_id) DO UPDATE SET mime=excluded.mime,data=excluded.data,updated=excluded.updated'
        ).run(id, p.mime, p.buf, Date.now());

  const photoOut = (row, which, cache) => {
    const d = which === 'new' ? row && row.new_data : row && row.data;
    if (!d) throw new HttpError(404, 'No photograph.');
    return { __binary: { mime: which === 'new' ? row.new_mime : row.mime, data: Buffer.from(d), cache } };
  };

  /* --- Google --- */
  const publicConfig = () => {
    const f = loadForms(),
      spec = settings.get('survey_variant') === 'spec' && f.specReady;
    return {
      google: G.configured(),
      mail: !!mailer,
      survey: spec ? 'spec' : 'ten',
      surveys: spec ? { endofcall: f.endofcall, threeweek: f.threeweek } : null,
      mentorTiers: settings.get('mentor_tiers') === 'on',
    };
  };

  const joinErr = (msg, tk) => ({
    __redirect: '/#join/' + encodeURIComponent(tk || '') + '?e=' + encodeURIComponent(msg),
  });

  /* ====================== records: the end-of-conversation report and the closing form (spec 3.1) ======================
     Fixed choices only: there is no free-text field anywhere in here. An ombuds can only reach their own contacts. */
  const CONV = ref.CONV,
    endedList = () => {
      const f = loadForms().ended;
      return f.length ? f : (ref.ENDED_AS || []).map(x => (Array.isArray(x) ? x : [x, x]));
    },
    convOK = (k, v) => CONV[k].some(x => x[0] === v);

  const ISSUE_CODES = new Set(ref.ISSUES.map(i => i.code)),
    SERVICE_SET = new Set(ref.SERVICES),
    IMPACT_SET = new Set(ref.IMPACTS),
    VCAT_SET = new Set(ref.VISITOR_CATS);

  const requireOmbuds = req => {
    const u = requireUser(req);
    if (u.role !== 'ombuds') throw new HttpError(403, 'This is for ombuds.', 'forbidden');
    return u;
  };

  const myContact = (u, id) => {
    const m = /^contact-(\d+)$/.exec(String(id || ''));
    return m ? q('SELECT * FROM contacts WHERE m=? AND ombuds_id=?').get(+m[1], u.id) : null;
  };

  const caseClosed = n => !!q('SELECT 1 x FROM cases WHERE case_number=?').get(n);

  const convCount = n => q('SELECT COUNT(*) n FROM conversations WHERE case_number=?').get(n).n;

  /* ====================== the optional tiers: Trainee and Mentor (spec 1.2, 1.8) ======================
     Off unless Admin > Options says on. A trainee has an account but no bookings and is never shown to visitors. A mentor is an ombuds
     who sees only COUNTS and FLAGS for their mentees (conversations, a matter reaching a third conversation, wellbeing), never case content,
     never who a matter concerns, never a case number. */
  const needTiers = () => {
    if (!tiersOn()) throw new HttpError(404, 'That feature is not switched on.', 'off');
  };

  /* Who can see what (a fixed table, kept in one place) and the quarterly access review (spec 1.2, 1.9). */
  const ACCESS_ITEMS = [
    'Every group membership matches someone’s current role',
    'Recording is still switched off, checked on an account that is not the administrator’s',
    'No AI meeting assistant has appeared on any account',
    'Slot length, gap, minimum notice and horizon are the same for everyone',
    'Contact details older than 30 days are confirmed deleted',
    'The scheduling inbox holds no emails older than a completed booking',
    'Everyone who has left is fully offboarded',
  ];

  /* ---------- dispatcher ---------- */
  async function handle(req, res, ctx) {
    const url = new URL(req.url, 'http://x'),
      key = req.method + ' ' + url.pathname;
    const fn = R[key];
    if (!fn) {
      if (Object.keys(R).some(k => k.endsWith(' ' + url.pathname))) throw new HttpError(405, 'Method not allowed');
      throw new HttpError(404, 'Not found');
    }
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      if (!/^application\/json/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'JSON only.');
      body = await readJson(req, /\/photo$/.test(url.pathname) ? 700 * 1024 : 64 * 1024);
    }
    return fn(req, body, ctx, res);
  }

  return {
    db,
    opts,
    ref,
    REGION_IDS,
    LANG_IDS,
    HEARD,
    q,
    loadForms,
    settings,
    mailer,
    box,
    hits,
    limit,
    staffById,
    liveOmbuds,
    bookedFor,
    slotsOf,
    count,
    stateOf,
    ticketView,
    contactByToken,
    KEEP_OPEN_CASE,
    generalise,
    dropContact,
    masked,
    cleanContact,
    tzOffsetMin,
    localNine,
    scheduleJobs,
    originOf,
    runMail,
    purge,
    parseCookies,
    sessionUser,
    requireUser,
    tiersOn,
    privateProfile,
    R,
    route,
    requireAdmin,
    newToken,
    rowById,
    inviteRow,
    startSession,
    blankForm,
    availOf,
    cleanAvail,
    hasHours,
    emailInvite,
    adminRow,
    photoNew,
    P2,
    finalizeJoin,
    sniff,
    cleanPhoto,
    putPhoto,
    photoOut,
    publicConfig,
    joinErr,
    CONV,
    endedList,
    convOK,
    ISSUE_CODES,
    SERVICE_SET,
    IMPACT_SET,
    VCAT_SET,
    requireOmbuds,
    myContact,
    caseClosed,
    convCount,
    needTiers,
    ACCESS_ITEMS,
    handle,
  };
}

module.exports = { createKit };
