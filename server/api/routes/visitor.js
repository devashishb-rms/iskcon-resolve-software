'use strict';
/* Public routes: the panel, counters, booking, tickets, surveys, the anonymous concern form, and offers to serve. */
const crypto = require('crypto');
const D = require('../../db');
const { createMeeting } = require('../../meet');
const { PII_RX, COUNTER_RX, CONCERN_CATS, HttpError, bad } = require('../shared');

module.exports = function register(kit) {
  const {
    ref,
    REGION_IDS,
    LANG_IDS,
    HEARD,
    q,
    mailer,
    box,
    limit,
    liveOmbuds,
    slotsOf,
    count,
    stateOf,
    ticketView,
    contactByToken,
    generalise,
    dropContact,
    cleanContact,
    scheduleJobs,
    originOf,
    runMail,
    route,
    publicConfig,
    db,
  } = kit;

  route('GET', '/api/health', () => {
    // answers only if the database is readable; an uptime monitor can alert on anything but "ok":true. Returns no identity or counts.
    try {
      q('SELECT COUNT(*) AS n FROM staff').get();
      return { ok: true, live: true, db: 'ok', schema: q('PRAGMA user_version').get().user_version };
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
};
