'use strict';
const crypto = require('crypto');
const A = require('./availability');
const D = require('./db');
const { createMeeting } = require('./meet');
const PR = require('./profile');
const G = require('./google');
const M = require('./mail');
const E = require('./emails');
const C = require('./crypto');
const SET = require('./settings').makeSettings;
const RP = require('./reports');

const PII_RX = /[\w.+-]+@[\w-]+\.[\w.-]+|(?:\+?\d[\d\s().-]{7,}\d)/;
const COUNTER_RX =
  /^(door_(browse|narrow)|s_[a-z]+|conv_(browse|narrow)|conn_[a-z]+|q_(lang|reg|gen|cat|first)_[a-zA-Z0-9]+|site_[a-z]{2}|path_E[1-7]|unmet_[0-4])$/;
const SESSION_MS = 7 * 24 * 3600e3;
const SEND_BACK_REASONS = [
  'Please shorten your introduction',
  'Please add more about your background',
  'We could not verify your legal name',
  'Please check your languages and levels',
  'Please check your time zone and region',
  'Something else: the Project Manager will be in touch',
];
const INVITE_DAYS = 14;
const CONCERN_CATS = [
  'The ombuds seemed distracted or unprepared',
  'I did not feel respected',
  'I was worried about confidentiality',
  'Something about the booking process',
  'Other',
];

class HttpError extends Error {
  constructor(status, msg, code) {
    super(msg);
    this.status = status;
    this.code = code;
  }
}
const bad = (m, code) => new HttpError(400, m, code);

function createApi(db, opts = {}) {
  const ref = D.loadReference();
  const REGION_IDS = new Set(ref.REGIONS.map(r => r.id)),
    LANG_IDS = new Set(Object.keys(ref.LANGS)),
    HEARD = new Set(ref.HEARD);
  const q = sql => db.prepare(sql);
  const loadForms = require('./forms').makeForms(opts.formsFile);
  const settings = SET(db, { specReady: () => loadForms().specReady });
  const mailer = M.createMailer(opts.mailer); // null when email is not set up
  const box = C.makeBox(C.loadKey(opts.dbPath)); // encrypts the optional name and email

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
    return u && u.status !== 'closed' ? u : null;
  }
  function requireUser(req) {
    const u = sessionUser(req);
    if (!u) throw new HttpError(401, 'Please sign in.', 'auth');
    return u;
  }
  const tiersOn = () => settings.get('mentor_tiers') === 'on'; // the optional Trainee and Mentor tiers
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
  const route = (method, p, fn) => {
    R[method + ' ' + p] = fn;
  };

  route('GET', '/api/health', () => {
    // answers only if the database is readable; an uptime monitor can alert on anything but "ok":true. Returns no identity or counts.
    try {
      q('SELECT COUNT(*) AS n FROM staff').get();
      return { ok: true, live: true, db: 'ok' };
    } catch (e) {
      throw new HttpError(503, 'database not available', 'health');
    }
  });

  route('GET', '/api/panel', () => {
    const rows = q("SELECT * FROM staff WHERE role='ombuds' AND status='live'").all().map(D.toOmbuds);
    const ph = Object.fromEntries(
      q('SELECT staff_id, updated FROM photos WHERE data IS NOT NULL')
        .all()
        .map(x => [x.staff_id, x.updated])
    );
    return {
      ombuds: rows.map(o => Object.assign(D.publicOmbuds(o), { slots: slotsOf(o), photo: ph[o.id] || 0 })),
      now: Date.now(),
    };
  });

  route('POST', '/api/counters', (req, body, ctx) => {
    limit('cnt:' + ctx.ip, 60, 60e3);
    const c = body && body.c;
    if (!c || typeof c !== 'object') throw bad('No counters.');
    const keys = Object.keys(c).slice(0, 40);
    db.exec('BEGIN');
    try {
      keys.forEach(k => {
        const n = Math.min(5, Math.max(1, Math.floor(+c[k] || 0)));
        if (COUNTER_RX.test(k)) count(k, n);
      });
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { ok: true };
  });

  route('POST', '/api/book', async (req, b, ctx) => {
    limit('book:' + ctx.ip, 12, 3600e3);
    const o = liveOmbuds(b.ombudsId);
    if (!o) throw bad('That person is not taking bookings right now.', 'gone');
    const slot = Math.floor(+b.slot);
    if (!slotsOf(o).includes(slot))
      throw new HttpError(409, 'That time was just taken. Please choose another.', 'taken');
    const lang = LANG_IDS.has(b.lang) && o.langs.includes(b.lang) ? b.lang : o.langs[0];
    const region = REGION_IDS.has(b.region) ? b.region : '';
    const pick = (v, ok, d) => (ok.includes(v) ? v : d);
    if (!['yes', 'no'].includes(b.trainee)) throw bad('Please answer the trainee question.');
    const contact = mailer ? cleanContact(b.contact) : null; // ignored entirely when email is not set up
    const meet = await createMeeting();
    const token = crypto.randomBytes(16).toString('hex'),
      y = new Date().getFullYear();
    let m;
    db.exec('BEGIN');
    try {
      // re-check inside the transaction: another visitor may have booked while the video link was being made
      if (!slotsOf(o).includes(slot))
        throw new HttpError(409, 'That time was just taken. Please choose another.', 'taken');
      const u = q('INSERT INTO anon_users(region,lang) VALUES(?,?)').run(region, lang);
      count('case_' + y);
      const seq = q('SELECT v FROM counters WHERE k=?').get('case_' + y).v;
      const r =
        q(`INSERT INTO contacts(user_n,ombuds_id,slot,week,last,token_hash,state,case_no,cam_off,trainee,joining,connection,door,heard,meet_url)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          u.lastInsertRowid,
          o.id,
          slot,
          D.weekOf(slot),
          slot,
          D.sha(token),
          'booked',
          y + '-' + String(seq).padStart(4, '0'),
          b.camOff ? 1 : 0,
          b.trainee,
          pick(b.joining, ['me', 'one', 'few'], 'me'),
          pick(b.connection, ['none', 'some', 'rather'], 'none'),
          pick(b.door, ['browse', 'narrow'], 'narrow'),
          HEARD.has(b.heard) ? b.heard : '(not answered)',
          meet.url
        );
      m = r.lastInsertRowid;
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      if (e && /UNIQUE/.test(String(e.message)))
        throw new HttpError(409, 'That time was just taken. Please choose another.', 'taken');
      throw e;
    }
    count('s_booked');
    count('conv_' + pick(b.door, ['browse', 'narrow'], 'narrow'));
    if (contact) {
      try {
        q(
          'INSERT INTO contact_details(contact_m,name_enc,email_enc,ticket_enc,tz,ui_lang,plain,origin,created) VALUES(?,?,?,?,?,?,?,?,?)'
        ).run(
          m,
          box.seal(contact.name),
          box.seal(contact.email),
          box.seal(token),
          contact.tz,
          ['en', 'hi', 'bn', 'es', 'ru'].includes(b.uiLang) ? b.uiLang : 'en',
          contact.plain ? 1 : 0,
          originOf(req, ctx),
          Date.now()
        );
        scheduleJobs(m, slot, contact.tz, ['morning', 'threeweek']);
        q('INSERT INTO email_jobs(contact_m,kind,due) VALUES(?,?,?)').run(m, 'confirm', Date.now());
        setImmediate(() => runMail().catch(e => console.error('[mail]', e.message)));
      } catch (e) {
        console.error('[contact]', e.message);
      } // the booking itself is already safe
    }
    return { token, ticket: ticketView(q('SELECT * FROM contacts WHERE m=?').get(m)) };
  });

  route('POST', '/api/ticket', (req, b, ctx) => {
    limit('tk:' + ctx.ip, 60, 60e3);
    const c = contactByToken(b.token);
    if (!c || c.state === 'generalised') throw new HttpError(404, 'We cannot find this ticket.', 'notfound');
    return { ticket: ticketView(c) };
  });

  route('POST', '/api/ticket/cancel', (req, b, ctx) => {
    limit('tk:' + ctx.ip, 60, 60e3);
    const c = contactByToken(b.token);
    if (!c) throw new HttpError(404, 'We cannot find this ticket.', 'notfound');
    if (c.state !== 'booked') return { ticket: ticketView(c) };
    q("UPDATE contacts SET state='cancelled', slot=NULL, meet_url=NULL, last=? WHERE m=?").run(Date.now(), c.m);
    dropContact(c.m); // nothing more will be emailed, and the address is gone
    count('s_cancel');
    return { ticket: ticketView(q('SELECT * FROM contacts WHERE m=?').get(c.m)) };
  });

  route('POST', '/api/ticket/delete', (req, b, ctx) => {
    limit('tk:' + ctx.ip, 60, 60e3);
    const c = contactByToken(b.token);
    if (!c) throw new HttpError(404, 'We cannot find this ticket.', 'notfound');
    generalise(c);
    return { ok: true };
  });

  /* Move a booking to another time, in one step, so a visitor who changes their mind never loses the time they already have. */
  route('POST', '/api/ticket/reschedule', (req, b, ctx) => {
    limit('tk:' + ctx.ip, 30, 60e3);
    const c = contactByToken(b.token);
    if (!c || c.state === 'generalised') throw new HttpError(404, 'We cannot find this ticket.', 'notfound');
    if (stateOf(c) !== 'booked') throw bad('This booking can no longer be moved.');
    const o = liveOmbuds(c.ombuds_id);
    if (!o) throw bad('That person is not taking bookings right now.', 'gone');
    const slot = Math.floor(+b.slot);
    if (!slotsOf(o, c.m).includes(slot))
      throw new HttpError(409, 'That time was just taken. Please choose another.', 'taken');
    try {
      q('UPDATE contacts SET slot=?, week=?, last=? WHERE m=?').run(slot, D.weekOf(slot), slot, c.m);
    } catch (e) {
      if (/UNIQUE/.test(String(e.message)))
        throw new HttpError(409, 'That time was just taken. Please choose another.', 'taken');
      throw e;
    }
    const det = q('SELECT tz FROM contact_details WHERE contact_m=?').get(c.m);
    if (det) {
      scheduleJobs(c.m, slot, det.tz, ['moved', 'morning', 'threeweek']);
      setImmediate(() => runMail().catch(e => console.error('[mail]', e.message)));
    }
    return { ticket: ticketView(q('SELECT * FROM contacts WHERE m=?').get(c.m)) };
  });

  /* A visitor can take their email address back at any time, without cancelling. */
  route('POST', '/api/ticket/remove-email', (req, b, ctx) => {
    limit('tk:' + ctx.ip, 60, 60e3);
    const c = contactByToken(b.token);
    if (!c) throw new HttpError(404, 'We cannot find this ticket.', 'notfound');
    dropContact(c.m);
    return { ticket: ticketView(c) };
  });

  /* The survey. Which survey is active is an option the Project Manager sets (Admin > Options). Answers are checked against that survey's own questions
     and choices; nothing identifies a booking, and the time is rounded to the week. */
  route('POST', '/api/survey', (req, b, ctx) => {
    limit('sv:' + ctx.ip, 10, 3600e3);
    const cfg = publicConfig(),
      kind = b.kind || (cfg.survey === 'spec' ? 'endofcall' : 'ten');
    const defs =
      cfg.survey === 'spec'
        ? { endofcall: cfg.surveys.endofcall, threeweek: cfg.surveys.threeweek }
        : { ten: ref.SURVEY };
    const def = defs[kind];
    if (!def) throw new HttpError(409, 'That survey is not being used any more. Please reload the page.', 'survey');
    const a = {},
      ans = b.a && typeof b.a === 'object' ? b.a : {};
    for (const [k, v] of Object.entries(ans).slice(0, 30)) {
      const qd = def.find(x => x.k === k);
      if (qd && qd.o.includes(v)) a[k] = v;
    }
    const allowComment = kind !== 'endofcall',
      comment = allowComment && typeof b.comment === 'string' ? b.comment.trim().slice(0, 1500) : '';
    if (!Object.keys(a).length && !comment) throw bad('Please answer at least one question.');
    if (PII_RX.test(comment))
      throw bad(
        'Your comment looks like it contains an email address or a phone number. Please remove it: this survey is anonymous and we do not want to hold contact details.'
      );
    // no ticket, no contact, no exact time: just the week
    q('INSERT INTO survey(week,a,comment,kind) VALUES(?,?,?,?)').run(
      D.weekOf(Date.now()),
      JSON.stringify(a),
      comment || null,
      kind
    );
    return { ok: true };
  });

  route('POST', '/api/concern', (req, b, ctx) => {
    limit('cn:' + ctx.ip, 5, 3600e3);
    if (!CONCERN_CATS.includes(b.cat) && !(typeof b.cat === 'string' && b.cat.length < 80))
      throw bad('Please choose what kind of concern it is.');
    const text = typeof b.text === 'string' ? b.text.trim().slice(0, 2000) : '';
    if (PII_RX.test(text))
      throw bad(
        'Your message looks like it contains an email address or a phone number. Please remove it. This form is anonymous and we do not want to hold contact details.'
      );
    q('INSERT INTO concerns(week,cat,text) VALUES(?,?,?)').run(
      D.weekOf(Date.now()),
      String(b.cat).slice(0, 80),
      text || null
    );
    return { ok: true };
  });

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

  /* ====================== onboarding ======================
     PM invites by email -> the person fills in their details (draft saved on the server, keyed by the private link)
     -> creates their account with a password or Google -> waits for approval -> goes live.
     Availability and the monthly limit apply at once; anything a visitor reads, or that affects matching, waits for approval. */
  const requireAdmin = req => {
    const u = requireUser(req);
    if (!['pm', 'director'].includes(u.role))
      throw new HttpError(403, 'Only the Project Manager can do that.', 'forbidden');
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

  /* If email is set up, the invitation can be sent from here. Otherwise the Project Manager copies the private link. */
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

  /* ---------- offering to serve as an ombuds (public form) and the Project Manager's list ---------- */
  route('POST', '/api/interest', (req, b, ctx) => {
    limit('int:' + ctx.ip, 5, 3600e3);
    const name = String(b.name || '').trim(),
      email = String(b.email || '')
        .trim()
        .toLowerCase(),
      note = String(b.note || '').trim();
    if (name.length < 2 || name.length > 80) throw bad('Please give your name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120)
      throw bad('That does not look like an email address.');
    const langs = Array.isArray(b.langs) ? [...new Set(b.langs)] : [];
    if (!langs.length || langs.length > 8 || !langs.every(l => LANG_IDS.has(l)))
      throw bad('Please choose at least one language.');
    const loc = b.loc === '' || b.loc == null ? '' : String(b.loc);
    if (loc && !REGION_IDS.has(loc)) throw bad('Please choose where in the world you are.');
    if (note.length > 600) throw bad('Please keep the note under 600 characters.');
    if (b.consent !== true) throw bad('Please tick the box so we may reply to you.');
    // the same answer whether or not we already know this address, so the form cannot be used to find out who is on the panel
    const known =
      q('SELECT 1 FROM staff WHERE email=?').get(email) || q('SELECT 1 FROM interest WHERE email=?').get(email);
    if (!known)
      q('INSERT INTO interest(id,created,name,email,langs,loc,note) VALUES(?,?,?,?,?,?,?)').run(
        'i' + crypto.randomBytes(5).toString('hex'),
        Date.now(),
        name,
        email,
        JSON.stringify(langs),
        loc,
        note
      );
    return { ok: true };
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
  route('GET', '/api/admin/ombuds', req => {
    requireAdmin(req);
    const rows = q(
      "SELECT * FROM staff WHERE role IN ('ombuds','trainee') ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'invited' THEN 1 WHEN 'live' THEN 2 ELSE 3 END, name"
    ).all();
    return { ombuds: rows.map(adminRow), reasons: SEND_BACK_REASONS, google: G.configured(), mail: !!mailer };
  });

  const photoNew = id => q('SELECT 1 x FROM photos WHERE staff_id=? AND new_data IS NOT NULL').get(id);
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
  const P2 = s => {
    try {
      return JSON.parse(s);
    } catch (e) {
      return null;
    }
  };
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
  route('POST', '/api/join/photo', (req, b, ctx) => {
    limit('join:' + ctx.ip, 20, 60e3);
    const r = inviteRow(b.token);
    if (!r) throw new HttpError(404, 'This invitation link has expired or has already been used.', 'invite');
    putPhoto(r.id, cleanPhoto(b), false);
    return { ok: true };
  });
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
  const photoOut = (row, which, cache) => {
    const d = which === 'new' ? row && row.new_data : row && row.data;
    if (!d) throw new HttpError(404, 'No photograph.');
    return { __binary: { mime: which === 'new' ? row.new_mime : row.mime, data: Buffer.from(d), cache } };
  };
  route('GET', '/api/photo', req => {
    const id = new URL(req.url, 'http://x').searchParams.get('id') || '',
      o = liveOmbuds(id);
    if (!o) throw new HttpError(404, 'No photograph.');
    return photoOut(q('SELECT * FROM photos WHERE staff_id=?').get(id), 'cur', 'public, max-age=86400');
  }); // addresses carry ?v=<time>, so a new photograph is a new address
  route('GET', '/api/me/photo', req => {
    const u = requireUser(req),
      which = new URL(req.url, 'http://x').searchParams.get('which') === 'new' ? 'new' : 'cur';
    return photoOut(q('SELECT * FROM photos WHERE staff_id=?').get(u.id), which, 'private, no-store');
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
  route('GET', '/api/auth/config', () => publicConfig());
  const joinErr = (msg, tk) => ({
    __redirect: '/#join/' + encodeURIComponent(tk || '') + '?e=' + encodeURIComponent(msg),
  });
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

  route('GET', '/api/me/records', req => {
    const u = requireOmbuds(req);
    const rows = q(
      "SELECT c.*, a.region AS a_region, a.lang AS a_lang FROM contacts c JOIN anon_users a ON a.n=c.user_n WHERE c.ombuds_id=? AND c.case_no IS NOT NULL AND c.state IN ('booked','held','done','generalised') ORDER BY c.m"
    ).all(u.id);
    const byCase = {};
    rows.forEach(c => {
      if (!caseClosed(c.case_no)) (byCase[c.case_no] = byCase[c.case_no] || []).push(c);
    });
    const toRecord = [],
      openCases = [];
    for (const [caseNo, cs] of Object.entries(byCase)) {
      const n = convCount(caseNo),
        pending = cs.filter(c => !c.recorded && (stateOf(c) === 'held' || c.state === 'generalised'));
      pending.forEach((c, i) =>
        toRecord.push({
          id: 'contact-' + c.m,
          userId: 'anonymous-user-' + c.user_n,
          caseNo,
          slot: c.slot,
          older: c.state === 'generalised',
          seq: n + 1 + i,
          mentorPrompt: n + 1 + i >= 3,
          lang: c.a_lang,
          region: c.a_region,
        })
      );
      openCases.push({
        caseNo,
        conversations: n,
        contacts: cs.map(c => ({
          id: 'contact-' + c.m,
          userId: 'anonymous-user-' + c.user_n,
          slot: c.slot,
          state: c.state === 'generalised' ? 'older' : stateOf(c),
          recorded: !!c.recorded,
        })),
        canClose: n > 0,
        region: cs[0].a_region,
        lang: cs[0].a_lang,
      });
    }
    return {
      toRecord,
      openCases,
      closedCount: q('SELECT COUNT(*) n FROM cases WHERE ombuds_id=?').get(u.id).n,
      endedAs: endedList(),
    };
  });

  route('POST', '/api/me/conversation', (req, b) => {
    const u = requireOmbuds(req),
      c = myContact(u, b.contact);
    if (!c) throw new HttpError(404, 'We cannot find that conversation.', 'notfound');
    if (c.recorded) throw bad('That conversation has already been recorded.');
    if (!(stateOf(c) === 'held' || c.state === 'generalised')) throw bad('That conversation has not happened yet.');
    if (!c.case_no || caseClosed(c.case_no)) throw bad('That matter is already closed.');
    const seq = convCount(c.case_no) + 1,
      took = convOK('took_place', b.took_place) ? b.took_place : null;
    if (!took) throw bad('Please say whether the conversation took place.');
    const f = {
      took_place: took,
      duration_band: null,
      terms_stated_early: null,
      options_set_out: null,
      camera_state: null,
      pointed_toward: '[]',
      topic_mismatch: null,
      mismatch_outcome: null,
      gave_direct_contact: null,
      mentor_consulted: null,
      wellbeing_flag: null,
    };
    if (took === 'yes') {
      // a no-show, a late cancellation or a technical failure records only that
      for (const k of [
        'duration_band',
        'terms_stated_early',
        'options_set_out',
        'camera_state',
        'topic_mismatch',
        'gave_direct_contact',
        'wellbeing_flag',
      ]) {
        if (!convOK(k, b[k])) throw bad('Please answer every question.');
        f[k] = b[k];
      }
      const pt = Array.isArray(b.pointed_toward) ? [...new Set(b.pointed_toward)] : [];
      if (!pt.every(v => convOK('pointed_toward', v))) throw bad('One of those choices is not valid.');
      f.pointed_toward = JSON.stringify(pt);
      f.mismatch_outcome =
        f.topic_mismatch === 'no'
          ? 'n/a'
          : convOK('mismatch_outcome', b.mismatch_outcome) && b.mismatch_outcome !== 'n/a'
            ? b.mismatch_outcome
            : null;
      if (f.mismatch_outcome === null) throw bad('Please say what happened after the mismatch.');
      if (seq >= 3) {
        if (!convOK('mentor_consulted', b.mentor_consulted))
          throw bad('From the third conversation, please say whether you have spoken to your mentor.');
        f.mentor_consulted = b.mentor_consulted;
      }
    }
    db.exec('BEGIN');
    try {
      q(`INSERT INTO conversations(case_number,seq,ombuds_id,week,took_place,duration_band,terms_stated_early,options_set_out,camera_state,pointed_toward,topic_mismatch,mismatch_outcome,gave_direct_contact,mentor_consulted,wellbeing_flag)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        c.case_no,
        seq,
        u.id,
        D.weekOf(Date.now()),
        f.took_place,
        f.duration_band,
        f.terms_stated_early,
        f.options_set_out,
        f.camera_state,
        f.pointed_toward,
        f.topic_mismatch,
        f.mismatch_outcome,
        f.gave_direct_contact,
        f.mentor_consulted,
        f.wellbeing_flag
      );
      q("UPDATE contacts SET recorded=1, state=CASE WHEN state='generalised' THEN state ELSE 'done' END WHERE m=?").run(
        c.m
      );
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { ok: true, seq, mentorPrompt: seq >= 3 };
  });

  /* "This is someone I have spoken with before": the new contact joins the earlier, still-open matter. The system cannot tell by itself; only the ombuds can. */
  route('POST', '/api/me/link', (req, b) => {
    const u = requireOmbuds(req),
      a = myContact(u, b.contact),
      t = myContact(u, b.sameAs);
    if (!a || !t) throw new HttpError(404, 'We cannot find that conversation.', 'notfound');
    if (a.m === t.m || a.case_no === t.case_no) throw bad('Those are already the same matter.');
    if (a.recorded) throw bad('That conversation has already been recorded.');
    if (!t.case_no || caseClosed(t.case_no)) throw bad('That earlier matter is already closed.');
    q('UPDATE contacts SET user_n=?, case_no=? WHERE m=?').run(t.user_n, t.case_no, a.m);
    return { ok: true, caseNo: t.case_no };
  });

  route('POST', '/api/me/close', (req, b) => {
    const u = requireOmbuds(req),
      caseNo = String(b.case || '');
    const cs = q(
      'SELECT c.*, a.region AS a_region, a.lang AS a_lang FROM contacts c JOIN anon_users a ON a.n=c.user_n WHERE c.ombuds_id=? AND c.case_no=? ORDER BY c.m'
    ).all(u.id, caseNo);
    if (!cs.length) throw new HttpError(404, 'We cannot find that matter.', 'notfound');
    if (caseClosed(caseNo)) throw bad('That matter is already closed.');
    const held = convCount(caseNo);
    if (held < 1) throw bad('Please record at least one conversation before closing the matter.');
    if (b.notes_destroyed !== true) throw bad('Please confirm that your private notes have been destroyed.');
    const vcat =
      b.visitor_category === '' || b.visitor_category == null
        ? null
        : VCAT_SET.has(b.visitor_category)
          ? b.visitor_category
          : (() => {
              throw bad('That visitor category is not valid.');
            })();
    const issues = Array.isArray(b.issues) ? [...new Set(b.issues)] : [];
    if (!issues.length || !issues.every(x => ISSUE_CODES.has(x)))
      throw bad('Please choose at least one issue, from the lists.');
    const handled = Array.isArray(b.handled_as) ? [...new Set(b.handled_as)] : [];
    if (!handled.length || !handled.every(x => SERVICE_SET.has(x)))
      throw bad('Please choose at least one way the matter was handled.');
    const impacts = Array.isArray(b.impacts) ? [...new Set(b.impacts)] : [];
    if (!impacts.every(x => IMPACT_SET.has(x))) throw bad('One of those impacts is not valid.');
    let ended = null;
    const EL = endedList();
    if (EL.length) {
      ended = String(b.ended_as || '');
      if (!EL.some(x => x[0] === ended)) throw bad('Please say how the matter ended.');
    }
    const r = Array.isArray(b.risk) ? b.risk.map(x => x === true) : [];
    if (r.length !== 4) throw bad('Please answer the four risk questions.');
    const risk = r[0] || r[1] || r[2] ? 'high' : r[3] ? 'medium' : 'low'; // recorded for the annual report only: it triggers nothing
    const hours = Number(b.hours_spent);
    if (!(hours >= 0 && hours <= 60) || Math.round(hours * 2) !== hours * 2)
      throw bad('Hours must be between 0 and 60, in half hours.');
    const vc = Math.floor(Number(b.visitors_count));
    if (!(vc >= 1 && vc <= 20)) throw bad('Please say how many visitors there were.');
    const first = cs[0],
      reg = ref.REGIONS.find(x => x.id === first.a_region),
      now = Date.now();
    const opened = Math.min(...cs.filter(c => c.slot).map(c => c.slot), now),
      rank = { me: 0, one: 1, few: 2 };
    const joining = cs.map(c => c.joining || 'me').sort((x, y) => (rank[y] || 0) - (rank[x] || 0))[0];
    q(`INSERT INTO cases(case_number,ombuds_id,date_opened,date_closed,case_days,region_operational,region_reporting,language,heard_from,door,connection_answer,trainee_consent,camera_off,visitors_joining,visitors_count,visitor_category,issues,risk_level,conversations_held,hours_spent,handled_as,ended_as,impacts)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      caseNo,
      u.id,
      opened,
      now,
      Math.max(0, Math.round((now - opened) / A.DAY)),
      first.a_region || '',
      reg ? reg.rep : '',
      first.a_lang || '',
      first.heard || '',
      first.door || '',
      first.connection || '',
      cs.some(c => c.trainee === 'yes') ? 'yes' : 'no',
      cs.some(c => c.cam_off) ? 1 : 0,
      joining,
      vc,
      vcat,
      JSON.stringify(issues),
      risk,
      held,
      hours,
      JSON.stringify(handled),
      ended,
      JSON.stringify(impacts)
    );
    // the matter is closed: the contacts lose their link to it (and, with the 30-day purge, everything else)
    q('UPDATE contacts SET case_no=NULL WHERE case_no=? AND ombuds_id=?').run(caseNo, u.id);
    return { ok: true, caseNumber: caseNo, risk };
  });

  /* ====================== the optional tiers: Trainee and Mentor (spec 1.2, 1.8) ======================
     Off unless Admin > Options says on. A trainee has an account but no bookings and is never shown to visitors. A mentor is an ombuds
     who sees only COUNTS and FLAGS for their mentees (conversations, a matter reaching a third conversation, wellbeing), never case content,
     never who a matter concerns, never a case number. */
  const needTiers = () => {
    if (!tiersOn()) throw new HttpError(404, 'That feature is not switched on.', 'off');
  };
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
  route('GET', '/api/admin/access', req => {
    requireAdmin(req);
    const now = Date.now();
    const people = q(
      "SELECT id,name,email,role,status,is_mentor,mentor_id,sample FROM staff WHERE role IN ('ombuds','trainee','pm','director') ORDER BY CASE role WHEN 'director' THEN 0 WHEN 'pm' THEN 1 WHEN 'ombuds' THEN 2 ELSE 3 END, name"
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
  return { handle, purge, HttpError, count, runMail, mailEnabled: !!mailer, settings, publicConfig };
}

function readJson(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0;
    const chunks = [];
    req.on('data', c => {
      n += c.length;
      if (n > max) {
        reject(new HttpError(413, 'Too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (e) {
        reject(bad('That was not valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

module.exports = { createApi, HttpError };
