'use strict';
/* API tests: booking, tickets, privacy purge, staff login and availability. Run: npm run test:api  (Node 22.13+) */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server.js');
const D = require('../server/db');
/* Tests must not depend on the content the organisation puts in server/forms.json: they use an empty one (no spec surveys, no ended_as) unless a test supplies its own. */
const EMPTY_FORMS = (() => {
  const f = require('path').join(require('os').tmpdir(), 'resolve-empty-forms-' + process.pid + '.json');
  require('fs').writeFileSync(f, JSON.stringify({ endofcall: [], threeweek: [], ended_as: [] }));
  return f;
})();

let server, base, db;
test.before(async () => {
  server = createServer({ dbPath: ':memory:', quiet: true, formsFile: EMPTY_FORMS });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  db = server.db;
  db.prepare('UPDATE staff SET email=?, pass=? WHERE id=?').run(
    'o1@example.org',
    D.hashPassword('correct horse battery'),
    'o1'
  );
});
test.after(() => server.close());

let cookie = '';
async function call(method, path, body, withCookie) {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(withCookie && cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
}
const panel = async () => (await call('GET', '/api/panel')).body.ombuds;
const book = (o, slot, extra) =>
  call('POST', '/api/book', {
    ombudsId: o,
    slot,
    lang: 'en',
    region: 'inW',
    trainee: 'no',
    joining: 'me',
    connection: 'none',
    door: 'narrow',
    ...extra,
  });

test('health and page flag', async () => {
  assert.equal((await call('GET', '/api/health')).body.ok, true);
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /resolve-live/);
});

test('panel shows live ombuds with slots, and never exposes legal name or email', async () => {
  const list = await panel();
  assert.equal(list.length, 12);
  const o = list.find(x => x.id === 'o1');
  assert.ok(o.slots.length > 5);
  assert.equal(o.legal, undefined);
  assert.equal(o.email, undefined);
  assert.equal(o.pass, undefined);
  const min = Date.now() + 48 * 3600e3 - 1000;
  assert.ok(
    o.slots.every(s => s >= min),
    '48-hour minimum notice'
  );
});

test('booking: ticket, one-time token, double booking refused, nothing personal stored', async () => {
  const o = (await panel()).find(x => x.id === 'o1'),
    slot = o.slots[0];
  const b = await book('o1', slot, { camOff: true, heard: 'A friend' });
  assert.equal(b.status, 200);
  assert.match(b.body.token, /^[0-9a-f]{32}$/);
  assert.equal(b.body.ticket.state, 'booked');
  assert.match(b.body.ticket.meetUrl, /^https:\/\//);
  assert.match(b.body.ticket.id, /^contact-\d+$/);
  // same slot again -> 409
  const again = await book('o1', slot);
  assert.equal(again.status, 409);
  // the slot has left the panel
  assert.ok(!(await panel()).find(x => x.id === 'o1').slots.includes(slot));
  // the database holds only the hash of the token, and no free text anywhere in contacts
  const row = db.prepare('SELECT * FROM contacts WHERE m=?').get(+b.body.ticket.id.split('-')[1]);
  assert.notEqual(row.token_hash, b.body.token);
  assert.equal(row.token_hash, D.sha(b.body.token));
  assert.equal(Object.keys(row).filter(k => /name|email|phone|ip|matter/.test(k)).length, 0);
  // ticket lookup
  const t = await call('POST', '/api/ticket', { token: b.body.token });
  assert.equal(t.body.ticket.slot, slot);
  assert.equal((await call('POST', '/api/ticket', { token: 'x'.repeat(32) })).status, 404);
});

test('booking validates the time, the person and the trainee answer', async () => {
  assert.equal((await book('o1', Date.now() + 3600e3)).status, 409); // inside 48h / not an offered time
  assert.equal((await book('nope', 1)).status, 400);
  const o = (await panel()).find(x => x.id === 'o2');
  assert.equal((await book('o2', o.slots[0], { trainee: '' })).status, 400);
});

test('cancel releases the time and clears it from the ticket; reschedule moves it atomically', async () => {
  const o = (await panel()).find(x => x.id === 'o3'),
    [s1, s2] = [o.slots[0], o.slots[1]];
  const b = (await book('o3', s1)).body,
    tk = b.token;
  const r = await call('POST', '/api/ticket/reschedule', { token: tk, slot: s2 });
  assert.equal(r.body.ticket.slot, s2);
  const after = (await panel()).find(x => x.id === 'o3').slots;
  assert.ok(after.includes(s1) && !after.includes(s2));
  assert.equal((await call('POST', '/api/ticket/reschedule', { token: tk, slot: Date.now() + 1000 })).status, 409);
  const c = await call('POST', '/api/ticket/cancel', { token: tk });
  assert.equal(c.body.ticket.state, 'cancelled');
  assert.equal(c.body.ticket.slot, null);
  assert.equal(c.body.ticket.meetUrl, null);
  assert.ok((await panel()).find(x => x.id === 'o3').slots.includes(s2));
});

test('delete ticket removes everything that could identify the time; purge does the same after 30 days', async () => {
  const o = (await panel()).find(x => x.id === 'o4'),
    a = (await book('o4', o.slots[0])).body,
    b = (await book('o4', o.slots[1])).body;
  assert.equal((await call('POST', '/api/ticket/delete', { token: a.token })).body.ok, true);
  assert.equal((await call('POST', '/api/ticket', { token: a.token })).status, 404);
  const m = +a.ticket.id.split('-')[1],
    row = db.prepare('SELECT * FROM contacts WHERE m=?').get(m);
  assert.equal(row.slot, null);
  assert.equal(row.token_hash, null);
  assert.equal(row.meet_url, null);
  assert.equal(row.state, 'generalised');
  assert.ok(db.prepare('SELECT 1 FROM anon_users WHERE n=?').get(row.user_n), 'the numbered rows stay');
  // age the second booking by 31 days and run the nightly job
  db.prepare('UPDATE contacts SET last=? WHERE m=?').run(Date.now() - 31 * 86400e3, +b.ticket.id.split('-')[1]);
  const { createApi } = require('../server/api');
  const n = createApi(db).purge();
  assert.ok(n >= 1);
  assert.equal((await call('POST', '/api/ticket', { token: b.token })).status, 404);
});

test('monthly limit stops further bookings in a month', async () => {
  db.prepare('UPDATE staff SET limit_m=1 WHERE id=?').run('o5');
  const o = (await panel()).find(x => x.id === 'o5'),
    s = o.slots[0],
    mk = new Date(s).toISOString().slice(0, 7);
  await book('o5', s);
  assert.ok((await panel()).find(x => x.id === 'o5').slots.every(x => new Date(x).toISOString().slice(0, 7) !== mk));
});

test('survey and concern: anonymous, refuse contact details, store only the week', async () => {
  assert.equal((await call('POST', '/api/survey', { a: { q1: 'Yes' }, comment: 'write me at a@b.com' })).status, 400);
  assert.equal((await call('POST', '/api/survey', { a: {}, comment: '' })).status, 400);
  assert.equal(
    (await call('POST', '/api/survey', { a: { q1: 'Yes', q3: 'Agree' }, comment: 'Thank you' })).status,
    200
  );
  const row = db.prepare('SELECT * FROM survey').get();
  assert.deepEqual(Object.keys(row).sort(), ['a', 'comment', 'id', 'kind', 'week']); // which survey, the answers, and the week: no key to a booking
  assert.equal((await call('POST', '/api/concern', { cat: 'Other', text: 'call +91 98765 43210' })).status, 400);
  assert.equal((await call('POST', '/api/concern', { cat: 'Other', text: 'Short note' })).status, 200);
});

test('counters accept only known names', async () => {
  await call('POST', '/api/counters', { c: { door_browse: 1, 'drop table': 3, q_lang_en: 2 } });
  const ks = db
    .prepare('SELECT k FROM counters')
    .all()
    .map(r => r.k);
  assert.ok(ks.includes('door_browse') && ks.includes('q_lang_en') && !ks.includes('drop table'));
});

test('staff: sample ombuds cannot log in; wrong password refused; session, availability, bookings, password change', async () => {
  assert.equal((await call('GET', '/api/me/bookings')).status, 401);
  assert.equal((await call('POST', '/api/login', { email: 'o2@example.org', password: 'whatever12345' })).status, 401);
  assert.equal(
    (await call('POST', '/api/login', { email: 'o1@example.org', password: 'wrong password!!' })).status,
    401
  );
  const ok = await call('POST', '/api/login', { email: 'o1@example.org', password: 'correct horse battery' });
  assert.equal(ok.status, 200);
  const sc = ok.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/);
  assert.match(sc, /SameSite=Strict/);
  assert.equal(ok.body.user.legal, undefined);
  assert.equal((await call('GET', '/api/me', null, true)).body.user.id, 'o1');
  // availability: bad window refused, good one saved and reflected in the panel
  assert.equal((await call('PUT', '/api/me/availability', { tpl: { 1: [[600, 630]] }, ovr: {} }, true)).status, 400);
  const sv = await call('PUT', '/api/me/availability', { tpl: { 1: [[600, 760]], 3: [[1080, 1260]] }, ovr: {} }, true);
  assert.equal(sv.status, 200);
  assert.ok(sv.body.slotCount > 0);
  const o1 = (await panel()).find(x => x.id === 'o1');
  assert.ok(
    o1.slots.every(s => [1, 3].includes(new Date(s + 330 * 60000).getUTCDay())),
    'only the days now open'
  );
  const bk = await call('GET', '/api/me/bookings', null, true);
  assert.ok(bk.body.upcoming.length >= 1);
  assert.ok(bk.body.upcoming[0].userId.startsWith('anonymous-user-'));
  // password change signs out nothing here but is checked and enforced
  assert.equal(
    (await call('POST', '/api/me/password', { current: 'nope', next: 'a much longer password' }, true)).status,
    400
  );
  assert.equal(
    (await call('POST', '/api/me/password', { current: 'correct horse battery', next: 'short' }, true)).status,
    400
  );
  assert.equal(
    (await call('POST', '/api/me/password', { current: 'correct horse battery', next: 'a much longer password' }, true))
      .status,
    200
  );
  await call('POST', '/api/logout', {}, true);
  assert.equal((await call('GET', '/api/me', null, true)).status, 401);
});

test('API refuses non-JSON writes and unknown routes; static mode has no API', async () => {
  const r = await fetch(base + '/api/counters', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: '{}',
  });
  assert.equal(r.status, 415);
  assert.equal((await call('GET', '/api/nothing')).status, 404);
  const s = createServer();
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const h = await fetch('http://127.0.0.1:' + s.address().port + '/api/health');
  assert.equal(h.status, 404);
  assert.match(h.headers.get('content-security-policy'), /connect-src 'none'/);
  s.close();
});

/* ---------------- onboarding ---------------- */
const goodForm = (over = {}) => ({
  name: 'Gopāla Dāsa',
  legal: 'Gopal Menon',
  g: 'm',
  speaks: 'anyone',
  reg: 'inS',
  city: 'Kochi',
  temple: '',
  tz: 'UTC+5:30',
  lvl: { ta: 'native', en: 'fluent', hi: 'working' },
  skills: ['Active listening', 'Mediation'],
  domains: ['Education'],
  yrs: '10–20',
  oyrs: '2–5',
  expCats: [1, 3],
  seva: 'Educator',
  shown: { seva: false, temple: false, city: false },
  exR: [],
  exT: [],
  bio: 'I taught for twenty years and now mostly listen. I will not hurry you.',
  ...over,
});
const goodAvail = { tpl: { 2: [[1080, 1260]], 4: [[1080, 1260]] }, ovr: {}, limit: 3 };
let adminCookie = '',
  ombCookie = '';
async function as(who, method, path, body) {
  const jar = who === 'admin' ? adminCookie : ombCookie;
  const r = await fetch(base + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(jar ? { Cookie: jar } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const sc = r.headers.get('set-cookie');
  if (sc && /^rs=[^;]+/.test(sc)) {
    if (who === 'admin') adminCookie = sc.split(';')[0];
    else ombCookie = sc.split(';')[0];
  }
  return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
}

test('onboarding: only the Administrator can invite; the link is single-use; details are validated', async () => {
  db.prepare(
    "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('pm1','pm@example.org',?,'admin','live','Administrator',?)"
  ).run(D.hashPassword('administrator pass'), Date.now());
  assert.equal(
    (await as('admin', 'POST', '/api/admin/invite', { name: 'Gopāla', email: 'g@example.org' })).status,
    401
  );
  assert.equal(
    (await as('admin', 'POST', '/api/login', { email: 'pm@example.org', password: 'administrator pass' })).status,
    200
  );
  assert.equal((await as('admin', 'POST', '/api/admin/invite', { name: 'X', email: 'nope' })).status, 400);
  const inv = await as('admin', 'POST', '/api/admin/invite', { name: 'Gopāla Dāsa', email: 'Gopal@Example.org' });
  assert.equal(inv.status, 200);
  const tk = inv.body.token;
  assert.equal(
    (await as('admin', 'POST', '/api/admin/invite', { name: 'Again', email: 'gopal@example.org' })).status,
    409
  );
  // an ombuds-role user cannot use admin routes
  assert.equal(
    (await call('POST', '/api/login', { email: 'o1@example.org', password: 'a much longer password' })).status,
    200
  );
  assert.equal((await call('GET', '/api/admin/ombuds', null, true)).status, 403);
  await call('POST', '/api/logout', {}, true);
  // the invited person opens the link: sees their name, nothing else about anyone
  const g = await call('POST', '/api/join/get', { token: tk });
  assert.equal(g.status, 200);
  assert.equal(g.body.email, 'gopal@example.org');
  assert.equal(g.body.form.name, 'Gopāla Dāsa');
  assert.equal((await call('POST', '/api/join/get', { token: 'x'.repeat(30) })).status, 404);
  // incomplete form: field-by-field messages
  const bad1 = await call('POST', '/api/join/submit', {
    token: tk,
    form: goodForm({ legal: '', bio: 'short', lvl: { en: 'working' } }),
    avail: goodAvail,
    password: 'a long enough password',
  });
  assert.equal(bad1.status, 422);
  assert.ok(bad1.body.problems.legal && bad1.body.problems.bio && bad1.body.problems.lvl);
  assert.equal(
    (
      await call('POST', '/api/join/submit', {
        token: tk,
        form: goodForm(),
        avail: { tpl: {}, ovr: {} },
        password: 'a long enough password',
      })
    ).status,
    422
  );
  assert.equal(
    (await call('POST', '/api/join/submit', { token: tk, form: goodForm(), avail: goodAvail, password: 'short' }))
      .status,
    422
  );
  // draft save works while incomplete
  assert.equal(
    (await call('POST', '/api/join/save', { token: tk, form: { name: 'Gopāla Dāsa', bio: 'half' }, avail: goodAvail }))
      .status,
    200
  );
  assert.equal((await call('POST', '/api/join/get', { token: tk })).body.form.bio, 'half');
  // submit
  const noAcks = await call('POST', '/api/join/submit', {
    token: tk,
    form: goodForm(),
    avail: goodAvail,
    password: 'a long enough password',
    acks: [true, true, false],
  });
  assert.equal(noAcks.status, 422);
  assert.ok(noAcks.body.problems.acks, 'all three acknowledgements are required');
  const sub = await call('POST', '/api/join/submit', {
    token: tk,
    form: goodForm(),
    avail: goodAvail,
    password: 'a long enough password',
    acks: [true, true, true],
  });
  assert.equal(sub.status, 200);
  assert.equal((await call('POST', '/api/join/get', { token: tk })).status, 404, 'link is single-use');
  // not on the visitor panel until approved
  assert.ok(!(await panel()).some(o => o.name === 'HG Gopāla Dāsa'));
  globalThis.__gopal = db.prepare("SELECT id FROM staff WHERE email='gopal@example.org'").get().id;
});

test('onboarding: admin sees legal name; send back keeps answers; approve makes them live; legal name never reaches visitors', async () => {
  const id = globalThis.__gopal;
  const list = (await as('admin', 'GET', '/api/admin/ombuds')).body.ombuds,
    row = list.find(o => o.id === id);
  assert.equal(row.status, 'pending');
  assert.equal(row.legal, 'Gopal Menon');
  assert.ok(row.review.changed.length > 5);
  assert.equal((await as('admin', 'POST', '/api/admin/sendback', { id, reason: 'made up' })).status, 400);
  assert.equal(
    (await as('admin', 'POST', '/api/admin/sendback', { id, reason: 'Please shorten your introduction' })).status,
    200
  );
  assert.equal(db.prepare('SELECT status,sent_back FROM staff WHERE id=?').get(id).status, 'invited');
  assert.equal(db.prepare('SELECT bio FROM staff WHERE id=?').get(id).bio.startsWith('I taught'), true, 'answers kept');
  // they sign in, see the reason, resubmit
  assert.equal(
    (await as('omb', 'POST', '/api/login', { email: 'gopal@example.org', password: 'a long enough password' })).status,
    200
  );
  const pr = (await as('omb', 'GET', '/api/me/profile')).body;
  assert.equal(pr.sentBack, 'Please shorten your introduction');
  assert.equal(pr.form.legal, 'Gopal Menon');
  assert.equal(
    (
      await as('omb', 'PUT', '/api/me/profile', {
        form: goodForm({ bio: 'I listen first, and I will never hurry you through it.' }),
        limit: 4,
      })
    ).status,
    200
  );
  assert.equal(db.prepare('SELECT status FROM staff WHERE id=?').get(id).status, 'pending');
  assert.equal((await as('admin', 'POST', '/api/admin/approve', { id })).status, 200);
  const o = (await panel()).find(x => x.id === id);
  assert.ok(o && o.slots.length > 0 && o.name === 'HG Gopāla Dāsa');
  assert.equal(JSON.stringify(o).includes('Menon'), false, 'legal name must not reach visitors');
  assert.equal(JSON.stringify(o).includes('gopal@'), false);
  assert.deepEqual(o.langs.sort(), ['en', 'ta'], 'working knowledge is not used for matching');
});

test('onboarding: live edits wait for approval, but availability and the monthly limit apply at once', async () => {
  const id = globalThis.__gopal;
  const edit = await as('omb', 'PUT', '/api/me/profile', {
    form: goodForm({ bio: 'A new introduction that is long enough to pass the check.', skills: ['Coaching'] }),
    limit: 2,
  });
  assert.equal(edit.body.pending, true);
  assert.ok(edit.body.changed.includes('bio') && edit.body.changed.includes('skills'));
  let o = (await panel()).find(x => x.id === id);
  assert.ok(o.bio.startsWith('I listen first'), 'visitors still see the approved text');
  assert.equal(db.prepare('SELECT limit_m FROM staff WHERE id=?').get(id).limit_m, 2, 'limit is immediate');
  const av = await as('omb', 'PUT', '/api/me/availability', { tpl: { 1: [[600, 760]] }, ovr: {} });
  assert.equal(av.status, 200);
  o = (await panel()).find(x => x.id === id);
  assert.ok(
    o.slots.every(s => new Date(s + 330 * 60000).getUTCDay() === 1),
    'availability is immediate'
  );
  const rv = (await as('admin', 'GET', '/api/admin/ombuds')).body.ombuds.find(x => x.id === id);
  assert.deepEqual(rv.review.changed.sort(), ['bio', 'skills']);
  assert.equal((await as('admin', 'POST', '/api/admin/approve', { id })).status, 200);
  assert.ok((await panel()).find(x => x.id === id).bio.startsWith('A new introduction'));
});

test('onboarding: pause hides a person from visitors; resume restores; coverage reports gaps', async () => {
  const id = globalThis.__gopal;
  await as('admin', 'POST', '/api/admin/pause', { id });
  assert.ok(!(await panel()).some(o => o.id === id));
  await as('admin', 'POST', '/api/admin/resume', { id });
  assert.ok((await panel()).some(o => o.id === id));
  const cov = (await as('admin', 'GET', '/api/admin/coverage')).body;
  assert.ok(cov.live >= 13 && cov.langs.ta >= 1);
  assert.ok(Array.isArray(cov.gapRegions));
});

test('google sign-in is off until configured', async () => {
  assert.equal((await call('GET', '/api/auth/config')).body.google, false);
  assert.equal((await call('GET', '/api/auth/google/start')).status, 400);
});

/* ---------------- optional email contact (option C) ---------------- */
test('email is off by default: the option is not offered and a supplied address is ignored', async () => {
  assert.equal((await call('GET', '/api/auth/config')).body.mail, false);
  const o = (await panel()).find(x => x.id === 'o6'),
    r = await book('o6', o.slots[0], { contact: { email: 'x@example.org', name: 'X', tz: 'Asia/Kolkata' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.ticket.email, null);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM contact_details').get().n, 0);
});

test('email on: confirmation, plain subject, encrypted at rest, scheduled follow-ups, and everything removed on cancel/delete/purge', async () => {
  const sent = [],
    { createApi } = require('../server/api');
  const s2 = createServer({
    dbPath: ':memory:',
    quiet: true,
    mailer: {
      send: async m => {
        sent.push(m);
      },
    },
  });
  await new Promise(r => s2.listen(0, '127.0.0.1', r));
  const b2 = 'http://127.0.0.1:' + s2.address().port,
    d2 = s2.db;
  try {
    const c2 = async (method, path, body) => {
      const r = await fetch(b2 + path, {
        method,
        headers: body ? { 'Content-Type': 'application/json', host: 'resolve.test' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    };
    assert.equal((await c2('GET', '/api/auth/config')).body.mail, true);
    const ombuds = (await c2('GET', '/api/panel')).body.ombuds,
      o = ombuds.find(x => x.id === 'o3');
    const base = {
      ombudsId: 'o3',
      lang: 'en',
      region: 'inE',
      trainee: 'no',
      joining: 'me',
      connection: 'none',
      door: 'narrow',
    };

    // bad addresses refused (including header injection), blank is fine
    assert.equal(
      (await c2('POST', '/api/book', { ...base, slot: o.slots[0], contact: { email: 'not-an-email' } })).status,
      400
    );
    assert.equal(
      (await c2('POST', '/api/book', { ...base, slot: o.slots[0], contact: { email: 'a@b.org\r\nBcc: evil@x.org' } }))
        .status,
      400
    );
    assert.equal(
      (await c2('POST', '/api/book', { ...base, slot: o.slots[0], contact: { email: '', name: '' } })).status,
      200
    );

    const bk = await c2('POST', '/api/book', {
      ...base,
      slot: o.slots[1],
      uiLang: 'en',
      contact: { name: 'Hari', email: 'hari@example.org', tz: 'Asia/Kolkata', plain: true },
    });
    assert.equal(bk.status, 200);
    assert.equal(bk.body.ticket.email, 'h***@example.org');
    await new Promise(r => setTimeout(r, 150));
    assert.equal(sent.length, 1, 'confirmation sent at once');
    const m = sent[0];
    assert.equal(m.to, 'hari@example.org');
    assert.equal(m.subject, 'Your appointment', 'plain subject by default');
    assert.ok(
      m.text.includes(bk.body.ticket.meetUrl) &&
        m.text.includes('/#ticket/' + bk.body.token) &&
        m.text.includes('Dear Hari')
    );
    assert.ok(
      m.text.includes('Join with the link below at the time. Nothing to install.') &&
        m.text.includes('Cancel or move it using the link below.') &&
        /If things get worse before \w+day/.test(m.text),
      'wording follows the specification'
    );
    assert.ok(!/matter|about why|topic/i.test(m.subject), 'nothing about why');
    // encrypted at rest
    const row = d2.prepare('SELECT * FROM contact_details').get();
    assert.ok(
      !JSON.stringify(row).includes('hari@example.org') &&
        !JSON.stringify(row).includes('Hari') &&
        !JSON.stringify(row).includes(bk.body.token)
    );
    // follow-ups are scheduled in the visitor's morning (09:00 Asia/Kolkata = 03:30 UTC) and three weeks on
    const jobs = d2.prepare("SELECT kind,due FROM email_jobs WHERE state='pending' ORDER BY due").all();
    assert.deepEqual(
      jobs.map(j => j.kind),
      ['morning', 'threeweek']
    );
    assert.equal(new Date(jobs[0].due).toISOString().slice(11, 16), '03:30');
    assert.ok(jobs[0].due > o.slots[1]);
    assert.ok(Math.abs(jobs[1].due - (o.slots[1] + 21 * 86400e3)) < 2 * 86400e3);
    // the morning-after email: two links, nothing that identifies the booking
    d2.prepare("UPDATE email_jobs SET due=? WHERE kind='morning'").run(Date.now() - 1000);
    assert.equal(await s2.api.runMail(), 1);
    const morn = sent.find(x => x.subject === 'Following up');
    assert.ok(
      morn && morn.text.includes('/#survey') && morn.text.includes('/#again/o3'),
      'two links: the survey and a route back to the same person'
    );
    assert.ok(
      !morn.text.includes(bk.body.token) && !/contact-\d|anonymous-user/.test(morn.text),
      'nothing that links the survey to the booking'
    );
    // reschedule sends a "moved" email and re-plans the follow-ups
    const rs = await c2('POST', '/api/ticket/reschedule', { token: bk.body.token, slot: o.slots[3] });
    assert.equal(rs.status, 200);
    await new Promise(r => setTimeout(r, 150));
    assert.ok(
      sent.some(x => x.subject === 'Your appointment has moved' && x.text.includes('The video link is unchanged'))
    );
    assert.deepEqual(
      d2
        .prepare("SELECT kind FROM email_jobs WHERE state='pending' ORDER BY due")
        .all()
        .map(j => j.kind),
      ['morning', 'threeweek']
    );
    // remove the address without cancelling
    const rm = await c2('POST', '/api/ticket/remove-email', { token: bk.body.token });
    assert.equal(rm.body.ticket.email, null);
    assert.equal(d2.prepare('SELECT COUNT(*) n FROM contact_details').get().n, 0);
    assert.equal(d2.prepare('SELECT COUNT(*) n FROM email_jobs').get().n, 0);
    assert.equal(
      (await c2('POST', '/api/ticket', { token: bk.body.token })).body.ticket.state,
      'booked',
      'the booking itself is untouched'
    );
    // delete-ticket and cancel also remove the address
    const b3 = await c2('POST', '/api/book', {
      ...base,
      slot: o.slots[4],
      contact: { email: 'a@example.org', tz: 'UTC' },
    });
    await c2('POST', '/api/ticket/cancel', { token: b3.body.token });
    assert.equal(d2.prepare('SELECT COUNT(*) n FROM contact_details').get().n, 0);
    const b4 = await c2('POST', '/api/book', {
      ...base,
      slot: o.slots[5],
      contact: { email: 'b@example.org', tz: 'UTC' },
    });
    d2.prepare('UPDATE contacts SET last=? WHERE m=?').run(Date.now() - 31 * 86400e3, +b4.body.ticket.id.split('-')[1]);
    createApi(d2, { dbPath: ':memory:' }).purge();
    assert.equal(
      d2.prepare('SELECT COUNT(*) n FROM contact_details').get().n,
      0,
      'the 30-day purge removes the address'
    );
  } finally {
    s2.close();
  }
});

/* ---------------- taxonomy migration (version 2) ---------------- */
test('taxonomy migration: old regions and category numbers are remapped once, nothing identifying is created', () => {
  const db2 = D.open(':memory:');
  D.seedSamples(db2);
  // pretend this is a database from before the final specification
  db2.exec('PRAGMA user_version=1');
  const ins = db2.prepare(
    'INSERT INTO staff(id,email,role,status,name,reg,exr,exp_cats,pending,draft,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)'
  );
  ins.run(
    'r1',
    'r1@example.org',
    'ombuds',
    'live',
    'Real One',
    'usc',
    '["usc","oth","ru"]',
    '[0,6,7,8]',
    JSON.stringify({ reg: 'sea', exR: ['fe', 'cn'], expCats: [8, 6, 1] }),
    JSON.stringify({ form: { reg: 'oth', exR: ['ru'], expCats: [7] }, avail: {} }),
    Date.now()
  );
  ins.run('r2', 'r2@example.org', 'ombuds', 'live', 'Real Two', 'oth', '[]', '[]', null, null, Date.now());
  db2.prepare("UPDATE staff SET reg='oth', exr='[\"usc\"]', exp_cats='[]' WHERE id='o5'").run(); // a sample, scrambled to prove it is re-read from the reference data
  [['usc'], ['oth'], ['lac'], ['fe'], ['']].forEach(([r]) =>
    db2.prepare('INSERT INTO anon_users(region,lang) VALUES(?,?)').run(r, 'en')
  );
  db2.prepare("INSERT INTO counters(k,v) VALUES('q_reg_usc',5),('q_cat_6',2),('q_lang_en',9)").run();
  D.migrate(db2);
  const get = id => db2.prepare('SELECT * FROM staff WHERE id=?').get(id),
    J = JSON.parse;
  const r1 = get('r1');
  assert.equal(r1.reg, 'na');
  assert.deepEqual(J(r1.exr).sort(), ['aus', 'me', 'na', 'rca']);
  assert.deepEqual(J(r1.exp_cats), [0, 6, 7], 'child protection dropped; 7 to 6; 8 to 7');
  assert.deepEqual(J(r1.pending), { reg: 'asia', exR: ['asia'], expCats: [7, 1] });
  assert.deepEqual(J(r1.draft).form, { reg: '', exR: ['rca'], expCats: [6] });
  assert.equal(get('r2').reg, '', 'an unknown catch-all region is left blank to be re-chosen');
  assert.equal(get('o5').reg, 'aus');
  assert.deepEqual(J(get('o5').exr), ['aus']);
  assert.deepEqual(J(get('o5').exp_cats), [3, 6]);
  assert.deepEqual(
    db2
      .prepare('SELECT region FROM anon_users ORDER BY n')
      .all()
      .map(x => x.region),
    ['na', '', 'lac', 'asia', '']
  );
  assert.deepEqual(
    db2
      .prepare('SELECT k FROM counters ORDER BY k')
      .all()
      .map(x => x.k),
    ['q_lang_en'],
    'counters whose meaning changed are cleared'
  );
  assert.equal(db2.prepare('PRAGMA user_version').get().user_version, D.MIGRATIONS[D.MIGRATIONS.length - 1].v);
  D.migrate(db2);
  assert.equal(get('r1').reg, 'na', 'running it again changes nothing');
  db2.close();
});

/* ---------------- organisation-wide options ---------------- */
test('options: defaults, admin-only, unbuilt choices refused, changes persist and show in the public config', async () => {
  const pub = (await call('GET', '/api/auth/config')).body;
  assert.equal(pub.survey, 'ten');
  assert.equal(pub.mentorTiers, false);
  assert.equal((await call('GET', '/api/admin/settings')).status, 401, 'no session');
  const list = (await as('admin', 'GET', '/api/admin/settings')).body.settings;
  assert.deepEqual(
    list.map(s => s.key),
    ['survey_variant', 'mentor_tiers']
  );
  assert.equal(list[0].values.find(v => v.value === 'spec').available, false);
  assert.equal(
    (await as('admin', 'POST', '/api/admin/settings', { key: 'survey_variant', value: 'spec' })).status,
    400,
    'not built yet'
  );
  assert.equal((await as('admin', 'POST', '/api/admin/settings', { key: 'mentor_tiers', value: 'maybe' })).status, 400);
  assert.equal((await as('admin', 'POST', '/api/admin/settings', { key: 'nope', value: 'x' })).status, 400);
  assert.equal((await as('admin', 'POST', '/api/admin/settings', { key: 'survey_variant', value: 'ten' })).status, 200);
  // an ombuds (non-admin) cannot change them
  assert.equal(
    (await call('POST', '/api/login', { email: 'o1@example.org', password: 'a much longer password' })).status,
    200
  );
  assert.equal((await call('POST', '/api/admin/settings', { key: 'survey_variant', value: 'ten' }, true)).status, 403);
  await call('POST', '/api/logout', {}, true);
  // the setting machinery itself: an available choice is stored and read back
  const st = server.api.settings;
  st.set('survey_variant', 'ten');
  assert.equal(db.prepare("SELECT v FROM settings WHERE k='survey_variant'").get().v, 'ten');
});

/* ---------------- onboarding additions: photograph, acknowledgements, yearly declaration, invitation email ---------------- */
// a small valid PNG (64x64, noisy so it is over 200 bytes)
function pngBase64() {
  const zlib = require('zlib'),
    W = 64,
    H = 64,
    raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W * 3; x++) raw[y * (W * 3 + 1) + 1 + x] = (x * 7 + y * 13 + ((x * y) % 251)) & 255;
  const crcT = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcT[n] = c >>> 0;
  }
  const crc = b => {
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (t, d) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]),
      c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([l, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}
test("photograph: only real images, hidden until live, a live ombuds' new photo waits for approval and is promoted on approve", async () => {
  const id = globalThis.__gopal,
    png = pngBase64();
  assert.equal((await call('POST', '/api/me/photo', { data: png })).status, 401, 'needs a session');
  assert.equal(
    (
      await as('omb', 'POST', '/api/me/photo', {
        data: Buffer.from('not an image at all '.repeat(20)).toString('base64'),
      })
    ).status,
    400
  );
  // gopal is live from the earlier tests: the first upload goes to "pending"
  const up = await as('omb', 'POST', '/api/me/photo', { data: png });
  assert.equal(up.body.pending, true);
  assert.equal((await fetch(base + '/api/photo?id=' + id)).status, 404, 'visitors see nothing until approved');
  const rv = (await as('admin', 'GET', '/api/admin/ombuds')).body.ombuds.find(x => x.id === id);
  assert.ok(rv.photoPending && rv.review.changed.includes('photo'));
  const adminImg = await fetch(base + '/api/admin/photo?id=' + id + '&which=new', { headers: { Cookie: adminCookie } });
  assert.equal(adminImg.status, 200);
  assert.equal(adminImg.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(base + '/api/admin/photo?id=' + id + '&which=new')).status, 401, 'admin only');
  assert.equal((await as('admin', 'POST', '/api/admin/approve', { id })).status, 200);
  const pub = await fetch(base + '/api/photo?id=' + id);
  assert.equal(pub.status, 200);
  assert.equal(pub.headers.get('content-type'), 'image/png');
  assert.match(pub.headers.get('cache-control'), /public/);
  assert.ok((await panel()).find(x => x.id === id).photo > 0, 'panel carries the photo version for cache-busting');
  // too large
  assert.equal(
    (await as('omb', 'POST', '/api/me/photo', { data: Buffer.alloc(500 * 1024, 1).toString('base64') })).status,
    400
  );
  // a second photo, sent back by the Administrator: the old one stays
  await as('omb', 'POST', '/api/me/photo', { data: png });
  assert.equal(
    (await as('admin', 'POST', '/api/admin/sendback', { id, reason: 'Please check your languages and levels' })).status,
    200
  );
  assert.equal(db.prepare('SELECT COUNT(*) n FROM photos WHERE staff_id=? AND new_data IS NOT NULL').get(id).n, 0);
  assert.equal((await fetch(base + '/api/photo?id=' + id)).status, 200);
});

test('acknowledgements and the yearly exclusions declaration', async () => {
  const id = globalThis.__gopal;
  let me = (await as('omb', 'GET', '/api/me')).body.user;
  assert.equal(me.acksNeeded, false, 'signed during onboarding');
  assert.equal(me.exclDue, false, 'confirmed during onboarding');
  // an ombuds without acknowledgements (e.g. onboarded before they existed) is asked to sign
  db.prepare('UPDATE staff SET acks_at=NULL, excl_declared=? WHERE id=?').run(Date.now() - 400 * 86400e3, id);
  me = (await as('omb', 'GET', '/api/me')).body.user;
  assert.equal(me.acksNeeded, true);
  assert.equal(me.exclDue, true, 'more than about 11 months ago');
  assert.equal((await as('omb', 'POST', '/api/me/acks', { acks: [true, false, true] })).status, 400);
  assert.equal((await as('omb', 'POST', '/api/me/acks', { acks: [true, true, true] })).status, 200);
  assert.equal((await as('omb', 'POST', '/api/me/declare-exclusions', {})).status, 200);
  me = (await as('omb', 'GET', '/api/me')).body.user;
  assert.equal(me.acksNeeded, false);
  assert.equal(me.exclDue, false);
  const row = (await as('admin', 'GET', '/api/admin/ombuds')).body.ombuds.find(x => x.id === id);
  assert.ok(row.acksAt && row.exclDeclared);
});

test('invitation by email: sent when email is set up, with the private link and nothing else; the link is still shown', async () => {
  const sent = [],
    s3 = createServer({
      dbPath: ':memory:',
      quiet: true,
      mailer: {
        send: async m => {
          sent.push(m);
        },
      },
    });
  await new Promise(r => s3.listen(0, '127.0.0.1', r));
  const b3 = 'http://127.0.0.1:' + s3.address().port;
  try {
    s3.db
      .prepare(
        "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('pmx','pmx@example.org',?,'admin','live','Administrator',?)"
      )
      .run(D.hashPassword('administrator pass'), Date.now());
    const login = await fetch(b3 + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pmx@example.org', password: 'administrator pass' }),
    });
    const ck = login.headers.get('set-cookie').split(';')[0],
      H = { 'Content-Type': 'application/json', Cookie: ck, host: 'resolve.test' };
    const inv = await (
      await fetch(b3 + '/api/admin/invite', {
        method: 'POST',
        headers: H,
        body: JSON.stringify({ name: 'Hari', email: 'hari@example.org', send: true }),
      })
    ).json();
    assert.equal(inv.emailed, true);
    assert.ok(inv.token);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'hari@example.org');
    assert.ok(sent[0].text.includes('/#join/' + inv.token));
    assert.ok(sent[0].text.includes('Dear Hari'));
    const inv2 = await (
      await fetch(b3 + '/api/admin/invite', {
        method: 'POST',
        headers: H,
        body: JSON.stringify({ name: 'Ravi', email: 'ravi@example.org' }),
      })
    ).json();
    assert.equal(inv2.emailed, false);
    assert.equal(sent.length, 1, 'only sent when asked');
  } finally {
    s3.close();
  }
});

const bookX = (ip, o, slot, extra) =>
  fetch(base + '/api/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify({
      ombudsId: o,
      slot,
      lang: 'en',
      region: 'inW',
      trainee: 'no',
      joining: 'me',
      connection: 'none',
      door: 'narrow',
      ...extra,
    }),
  }).then(async r => ({ status: r.status, body: await r.json() })); // its own address each time, so the booking rate limit is not what is being tested here
/* ---------------- records: end-of-conversation report, linking, closing ---------------- */
test('records: report each conversation, link a returning visitor, mentor prompt at the third, close the matter; only fixed choices; only your own', async () => {
  db.prepare("UPDATE staff SET limit_m=6 WHERE id='o1'").run(); // room for the bookings below
  assert.equal(
    (await call('POST', '/api/login', { email: 'o1@example.org', password: 'a much longer password' })).status,
    200
  );
  const o = (await panel()).find(x => x.id === 'o1');
  // three bookings, made to have happened (the slot moved into the past)
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const b = await bookX('10.0.0.' + (i + 1), 'o1', o.slots[10 + i], { region: 'inW', heard: 'A friend' });
    assert.equal(b.status, 200);
    const m = +b.body.ticket.id.split('-')[1];
    db.prepare('UPDATE contacts SET slot=? WHERE m=?').run(Date.now() - (5 + i) * 3600e3, m);
    ids.push('contact-' + m);
  }
  const rec = (await call('GET', '/api/me/records', null, true)).body;
  assert.ok(
    ids.every(id => rec.toRecord.some(t => t.id === id)),
    'all three are waiting to be recorded'
  );
  assert.ok(
    rec.toRecord.every(t => /^anonymous-user-\d+$/.test(t.userId)),
    'numbers only'
  );
  const full = {
    took_place: 'yes',
    duration_band: 'full 60',
    terms_stated_early: 'yes',
    options_set_out: 'yes',
    camera_state: 'both on',
    pointed_toward: ['time to think', 'mediation'],
    topic_mismatch: 'no',
    gave_direct_contact: 'no',
    wellbeing_flag: 'fine',
  };
  const post = (p, body) => call('POST', p, body, true);
  // validation: incomplete, or a choice that is not in the list
  assert.equal((await post('/api/me/conversation', { contact: ids[0], took_place: 'yes' })).status, 400);
  assert.equal(
    (await post('/api/me/conversation', { contact: ids[0], ...full, camera_state: 'whatever' })).status,
    400
  );
  assert.equal(
    (await post('/api/me/conversation', { contact: ids[0], ...full, pointed_toward: ['nonsense'] })).status,
    400
  );
  assert.equal(
    (await post('/api/me/conversation', { contact: ids[0], ...full, topic_mismatch: 'excluded topic' })).status,
    400,
    'a mismatch needs its outcome'
  );
  // not someone else's
  const other = (await panel()).find(x => x.id === 'o2'),
    ob = await bookX('10.0.1.1', 'o2', other.slots[0], { region: 'inW' });
  assert.equal(
    (await post('/api/me/conversation', { contact: ob.body.ticket.id, ...full })).status,
    404,
    "another ombuds's contact is invisible"
  );
  // first conversation
  const r1 = await post('/api/me/conversation', { contact: ids[0], ...full });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.seq, 1);
  assert.equal(r1.body.mentorPrompt, false);
  assert.equal((await post('/api/me/conversation', { contact: ids[0], ...full })).status, 400, 'only once');
  // the second contact is the same person: link it to the first matter
  assert.equal((await post('/api/me/link', { contact: ids[1], sameAs: ids[0] })).status, 200);
  const r2 = await post('/api/me/conversation', { contact: ids[1], ...full });
  assert.equal(r2.body.seq, 2);
  await post('/api/me/link', { contact: ids[2], sameAs: ids[0] });
  // the third conversation with the same visitor: the mentor question is required
  assert.equal((await post('/api/me/conversation', { contact: ids[2], ...full })).status, 400);
  const r3 = await post('/api/me/conversation', { contact: ids[2], ...full, mentor_consulted: 'will do' });
  assert.equal(r3.body.seq, 3);
  assert.equal(r3.body.mentorPrompt, true);
  const rows = db.prepare('SELECT * FROM conversations ORDER BY seq').all();
  assert.deepEqual(
    Object.keys(rows[0]).filter(k => /name|email|phone|text|note|date|time/.test(k)),
    [],
    'no identifying or free-text columns'
  );
  // close
  const caseNo = (await call('GET', '/api/me/records', null, true)).body.openCases.find(c =>
    c.contacts.some(x => x.id === ids[0])
  ).caseNo;
  const close = {
    case: caseNo,
    visitor_category: 'Congregation',
    visitors_count: 1,
    issues: ['0.1', '2.0'],
    risk: [false, false, false, true],
    handled_as: ['Coaching', 'Listening (no option chosen)'],
    impacts: [],
    hours_spent: 4.5,
    notes_destroyed: true,
  };
  assert.equal(
    (await post('/api/me/close', { ...close, notes_destroyed: false })).status,
    400,
    'notes must be confirmed destroyed'
  );
  assert.equal((await post('/api/me/close', { ...close, issues: ['99.9'] })).status, 400);
  assert.equal((await post('/api/me/close', { ...close, hours_spent: 4.3 })).status, 400);
  assert.equal((await post('/api/me/close', { ...close, risk: [false, false] })).status, 400);
  const done = await post('/api/me/close', close);
  assert.equal(done.status, 200);
  assert.equal(done.body.risk, 'medium', 'risk rule: only "others affected" gives medium');
  const row = db.prepare('SELECT * FROM cases WHERE case_number=?').get(caseNo);
  assert.equal(row.conversations_held, 3);
  assert.equal(row.region_operational, 'inW');
  assert.equal(row.region_reporting, 'India');
  assert.equal(row.language, 'en');
  assert.equal(row.hours_spent, 4.5);
  assert.deepEqual(
    Object.keys(row).filter(k => /name|email|phone|text|note|token|user|contact/.test(k)),
    [],
    'a case identifies nobody'
  );
  assert.equal(
    db.prepare('SELECT COUNT(*) n FROM contacts WHERE case_no=?').get(caseNo).n,
    0,
    'the contacts lose their link to the closed matter'
  );
  assert.equal((await post('/api/me/close', close)).status, 404, 'cannot close twice');
  // risk: any of the first three "yes" makes it high
  // (checked with a second matter below)
});

test('records: a no-show records only that; risk high rule; unfinished matters survive the 30-day purge', async () => {
  const o = (await panel()).find(x => x.id === 'o1'),
    post = (p, body) => call('POST', p, body, true);
  const mk = async i => {
    const b = await bookX('10.0.2.' + (i + 1), 'o1', o.slots[i], { region: 'eu' });
    const m = +b.body.ticket.id.split('-')[1];
    db.prepare('UPDATE contacts SET slot=? WHERE m=?').run(Date.now() - 4 * 3600e3, m);
    return { id: 'contact-' + m, m };
  };
  const a = await mk(0);
  const ns = await post('/api/me/conversation', { contact: a.id, took_place: 'no-show' });
  assert.equal(ns.status, 200);
  const crow = db.prepare("SELECT * FROM conversations WHERE took_place='no-show'").get();
  assert.equal(crow.duration_band, null);
  const caseNo = db.prepare('SELECT case_no FROM contacts WHERE m=?').get(a.m).case_no;
  const hi = await post('/api/me/close', {
    case: caseNo,
    visitors_count: 1,
    issues: ['2.2'],
    risk: [false, true, false, false],
    handled_as: ['Referral'],
    hours_spent: 0.5,
    notes_destroyed: true,
  });
  assert.equal(hi.body.risk, 'high');
  // an unfinished matter: after 30 days the exact time is gone, but it can still be recorded
  const b = await mk(1);
  db.prepare('UPDATE contacts SET last=? WHERE m=?').run(Date.now() - 31 * 86400e3, b.m);
  const { createApi } = require('../server/api');
  createApi(db, { dbPath: ':memory:' }).purge();
  const after = db.prepare('SELECT * FROM contacts WHERE m=?').get(b.m);
  assert.equal(after.slot, null);
  assert.equal(after.state, 'generalised');
  assert.ok(after.case_no, 'an open matter keeps its number');
  const rec = (await call('GET', '/api/me/records', null, true)).body;
  assert.ok(rec.toRecord.some(t => t.id === b.id && t.older));
  assert.equal((await post('/api/me/conversation', { contact: b.id, took_place: 'technical failure' })).status, 200);
});

/* ---------------- reports: capacity, funnel, annual (with suppression below five) ---------------- */
test('reports: admin only; the annual report reads a view with no ombuds and no exact dates; nothing below five is ever published', async () => {
  const ADM = p => as('admin', 'GET', p);
  assert.equal((await call('GET', '/api/admin/reports?which=funnel')).status, 401);
  assert.equal(
    (await as('omb', 'GET', '/api/admin/reports?which=funnel')).status,
    403,
    'an ombuds cannot read the reports'
  );
  assert.equal((await ADM('/api/admin/reports?which=nonsense')).status, 400);
  // the view itself
  const cols = db
    .prepare('PRAGMA table_info(annual_cases)')
    .all()
    .map(c => c.name);
  assert.ok(!cols.some(c => /ombuds|date|case_number|slot/.test(c)), 'view columns: ' + cols.join(','));
  assert.ok(cols.includes('region_reporting') && !cols.includes('region_operational'));
  db.exec('DELETE FROM cases'); // earlier tests closed a couple of matters: start this one from none
  const year = new Date().getUTCFullYear(),
    now = Date.now();
  // fewer than five cases: nothing is published, as a rule
  const ins =
    db.prepare(`INSERT INTO cases(case_number,ombuds_id,date_opened,date_closed,case_days,region_operational,region_reporting,language,heard_from,door,connection_answer,trainee_consent,camera_off,visitors_joining,visitors_count,visitor_category,issues,risk_level,conversations_held,hours_spent,handled_as,ended_as,impacts)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const add = (n, o) => {
    for (let i = 0; i < n; i++)
      ins.run(
        `${year}-T${o.tag}${i}`,
        'o1',
        now - 40 * 86400e3,
        now,
        40,
        'inW',
        o.region || 'India',
        o.lang || 'en',
        'A friend',
        'narrow',
        'none',
        'no',
        0,
        'me',
        o.count || 1,
        o.vc || 'Congregation',
        JSON.stringify(o.issues || ['0.1']),
        o.risk || 'low',
        1,
        1.5,
        JSON.stringify(o.handled || ['Coaching']),
        null,
        '[]'
      );
  };
  add(3, { tag: 'a' });
  let a = (await ADM('/api/admin/reports?which=annual&year=' + year)).body.annual;
  assert.equal(a.available, false);
  assert.equal(a.cases, null);
  assert.ok(!a.byCategory, 'no figures at all');
  // enough cases, with small groups that must not be published
  add(6, { tag: 'b', issues: ['0.2'], risk: 'high' }); // category 1: 9 cases total with the first three, 6 of them high risk
  add(4, { tag: 'c', region: 'Americas', issues: ['3.0'], vc: 'Employee' }); // a small region: 4 cases
  add(2, { tag: 'd', region: 'Africa', issues: ['3.1'], vc: 'Public', handled: ['Referral'] }); // another small one: 2 cases
  add(1, { tag: 'e', region: 'Australasia', issues: ['4.0', '0.2'], risk: 'high', count: 3 }); // a single case, and a multi-visitor row
  a = (await ADM('/api/admin/reports?which=annual&year=' + year)).body.annual;
  assert.equal(a.cases, 16);
  assert.equal(a.available, true);
  const cat = n => a.byCategory.find(x => x.label.startsWith(n));
  assert.equal(cat('Leadership').n, 3 + 6 + 1, 'category 1 counted across all its cases');
  assert.equal(cat('Leadership').high, 7, 'high-risk shown when 5 or more');
  assert.equal(cat('Service').n, 4 + 2, 'category 4');
  assert.equal(cat('Service').high, null, 'high-risk below five is withheld');
  assert.equal(cat('Financial').n, null, 'a category with fewer than five cases is withheld (1 case)');
  const regs = a.byRegion;
  assert.deepEqual(
    regs.filter(r => r.n >= 5 && !r.combined).map(r => r.label),
    ['India'],
    'only regions with five or more are named'
  );
  const other = regs.find(r => r.label.startsWith('Other'));
  assert.equal(other.combined, 3, 'Americas (4), Africa (2) and Australasia (1) combined');
  assert.equal(other.n, 7, 'the combined line is published only because it reaches five');
  assert.equal(a.multiVisitor, null, 'a single multi-visitor case is withheld');
  // a lone small group is withheld, so it cannot be worked out by subtraction
  const lone = RP_publishList([
    ['India', 20],
    ['Africa', 2],
  ]);
  assert.equal(lone.find(x => x.label.startsWith('Other')).n, null);
  // nothing that identifies an ombuds or a day
  const text = JSON.stringify(a);
  assert.ok(!/"o1"|ombuds_id|date_closed|date_opened|case_number|slot/.test(text));
  assert.ok(a.cannotSay.includes('Whether a matter was resolved') && a.limitation);
  // funnel and capacity
  const f = (await ADM('/api/admin/reports?which=funnel')).body.funnel;
  assert.ok(f.stages.length === 6 && f.note);
  const cap = (await ADM('/api/admin/reports?which=capacity')).body.capacity;
  assert.ok(cap.people.length >= 12 && cap.topics.length === 5 && Array.isArray(cap.daysByLanguage));
  assert.ok(
    cap.people.every(p => !p.wellbeing),
    'the Administrator does not see per-person wellbeing figures'
  );
});
function RP_publishList(p) {
  return require('../server/reports').publishList(p);
}

test('reports: the Director sees wellbeing figures per person; they come only from the fixed answers', async () => {
  db.prepare(
    "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('dir1','dir@example.org',?,'director','live','Director',?)"
  ).run(D.hashPassword('director pass phrase'), Date.now());
  const r = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'dir@example.org', password: 'director pass phrase' }),
  });
  const ck = r.headers.get('set-cookie').split(';')[0];
  db.prepare(
    "INSERT INTO conversations(case_number,seq,ombuds_id,week,took_place,wellbeing_flag) VALUES('X-1',1,'o1',?,'yes','heavy')"
  ).run(new Date().setUTCHours(0, 0, 0, 0));
  const cap = (await (await fetch(base + '/api/admin/reports?which=capacity', { headers: { Cookie: ck } })).json())
    .capacity;
  const p = cap.people.find(x => x.id === 'o1');
  assert.ok(p.wellbeing && p.wellbeing.heavy >= 1);
});

/* ---------------- the specification's surveys and ended_as, supplied as data (server/forms.json) ---------------- */
test('forms file: validated strictly; the spec surveys become selectable only when both lists are filled; answers are checked per survey', async () => {
  const fs = require('fs'),
    os = require('os'),
    path = require('path'),
    { validate } = require('../server/forms');
  // validation
  assert.ok(
    validate({ endofcall: [{ k: '1x', t: 'Q', o: ['a'] }] }).problems.length >= 3,
    'bad id, short text, one choice'
  );
  assert.ok(
    validate({ ended_as: [{ v: 'a', l: 'A' }] }).problems.some(p => /five/.test(p)),
    'ended_as must be exactly five when given'
  );
  assert.deepEqual(validate({ endofcall: [], threeweek: [], ended_as: [] }).problems, []);
  const good = {
    endofcall: [
      { k: 'e1', t: 'How did the conversation feel?', o: ['Calm', 'Tense'] },
      { k: 'e2', t: 'Were you heard?', o: ['Yes', 'Partly', 'No'] },
    ],
    threeweek: [
      { k: 't1', t: 'Did it help?', o: ['Yes', 'No'] },
      { k: 't2', t: 'Would you come back?', o: ['Yes', 'No'] },
    ],
    ended_as: [
      ['a', 'Ended as planned'],
      ['b', 'Visitor stopped'],
      ['c', 'Ombuds closed it'],
      ['d', 'Referred on'],
      ['e', 'Other'],
    ].map(([v, l]) => ({ v, l })),
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forms-')),
    file = path.join(dir, 'forms.json');
  fs.writeFileSync(file, JSON.stringify({ endofcall: [], threeweek: [], ended_as: [] }));
  const sent = [],
    sx = createServer({
      dbPath: ':memory:',
      quiet: true,
      formsFile: file,
      mailer: {
        send: async m => {
          sent.push(m);
        },
      },
    });
  await new Promise(r => sx.listen(0, '127.0.0.1', r));
  const bx = 'http://127.0.0.1:' + sx.address().port;
  const J = async (method, p, body, hdr) => {
    const r = await fetch(bx + p, {
      method,
      headers: { 'Content-Type': 'application/json', ...hdr },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    // empty file: spec not available; the ten-question survey works with checked answers
    const descr = () =>
      sx.api.settings
        .describe()
        .find(s => s.key === 'survey_variant')
        .values.find(v => v.value === 'spec');
    assert.equal(descr().available, false);
    assert.match(descr().waiting, /Waiting/);
    assert.equal(sx.api.settings.set('survey_variant', 'spec').error, 'That choice is not available yet.');
    assert.equal((await J('GET', '/api/auth/config')).body.survey, 'ten');
    assert.equal(
      (await J('POST', '/api/survey', { a: { q1: 'Yes', q3: 'Not an option' } })).status,
      200,
      'the valid answer is kept'
    );
    assert.deepEqual(
      JSON.parse(sx.db.prepare("SELECT a FROM survey WHERE kind='ten'").get().a),
      { q1: 'Yes' },
      'an answer that is not one of the choices is dropped'
    );
    assert.equal((await J('POST', '/api/survey', { a: { q3: 'Not an option' } })).status, 400);
    assert.equal(
      (await J('POST', '/api/survey', { kind: 'endofcall', a: { e1: 'Calm' } })).status,
      409,
      'not the active survey'
    );
    // the file is filled in: it takes effect without a restart
    fs.writeFileSync(file, JSON.stringify(good));
    fs.utimesSync(file, new Date(), new Date(Date.now() + 2000));
    assert.equal(descr().available, true);
    assert.equal(sx.api.settings.set('survey_variant', 'spec').ok, true);
    const cfg = (await J('GET', '/api/auth/config')).body;
    assert.equal(cfg.survey, 'spec');
    assert.equal(cfg.surveys.endofcall.length, 2);
    assert.equal(cfg.surveys.threeweek.length, 2);
    assert.equal(
      (
        await J('POST', '/api/survey', {
          kind: 'endofcall',
          a: { e1: 'Calm', e2: 'Maybe' },
          comment: 'a comment that must be ignored',
        })
      ).status,
      200
    );
    const eoc = sx.db.prepare("SELECT * FROM survey WHERE kind='endofcall'").get();
    assert.deepEqual(JSON.parse(eoc.a), { e1: 'Calm' });
    assert.equal(eoc.comment, null, 'the short survey has no comment box');
    assert.equal(
      (await J('POST', '/api/survey', { kind: 'threeweek', a: { t1: 'Yes' }, comment: 'It helped.' })).status,
      200
    );
    assert.equal(sx.db.prepare("SELECT comment FROM survey WHERE kind='threeweek'").get().comment, 'It helped.');
    assert.equal(
      (await J('POST', '/api/survey', { kind: 'ten', a: { q1: 'Yes' } })).status,
      409,
      'the ten-question survey is switched off'
    );
    assert.equal(
      (await J('POST', '/api/survey', { kind: 'threeweek', a: { t1: 'Yes' }, comment: 'write me at a@b.org' })).status,
      400,
      'contact details are still refused'
    );
    // the three-week email: skipped unless the spec surveys are active, and it links to its own page
    const E = require('../server/emails'),
      mail = E.threeweek({ origin: 'https://x.test', ombuds: { id: 'o1', name: 'A', g: 'm', off: 0 }, plain: true });
    assert.ok(mail.text.includes('https://x.test/#survey3'));
    // ended_as: asked on the closing form as soon as the five are supplied
    const o = sx.db.prepare("SELECT * FROM staff WHERE id='o1'").get();
    assert.ok(o);
    sx.db
      .prepare("UPDATE staff SET email='o1x@example.org', pass=? WHERE id='o1'")
      .run(D.hashPassword('another long phrase'));
    const lg = await fetch(bx + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'o1x@example.org', password: 'another long phrase' }),
    });
    const ck = lg.headers.get('set-cookie').split(';')[0];
    const rec = await (await fetch(bx + '/api/me/records', { headers: { Cookie: ck } })).json();
    assert.equal(rec.endedAs.length, 5);
    assert.equal(rec.endedAs[0][0], 'a');
  } finally {
    sx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------------- the optional tiers: Trainee and Mentor ---------------- */
test('tiers: off by default and invisible; when on, trainees, mentors, promotion, a mentor who sees only counts, offboarding and the access review', async () => {
  const ADM = (m, p, b) => as('admin', m, p, b);
  // ---- off: nothing exists
  assert.equal((await ADM('POST', '/api/admin/mentor', { id: 'o1', mentorId: 'o2' })).status, 404);
  assert.equal((await ADM('GET', '/api/admin/access')).status, 200, 'the access review is available regardless');
  let inv = await ADM('POST', '/api/admin/invite', { name: 'Tara Test', email: 'tara@example.org', role: 'trainee' });
  assert.equal(
    db.prepare('SELECT role FROM staff WHERE email=?').get('tara@example.org').role,
    'ombuds',
    'with tiers off, a requested trainee role is ignored'
  );
  db.prepare("DELETE FROM staff WHERE email='tara@example.org'").run();
  // ---- switch on
  assert.equal((await ADM('POST', '/api/admin/settings', { key: 'mentor_tiers', value: 'on' })).status, 200);
  assert.equal((await call('GET', '/api/auth/config')).body.mentorTiers, true);
  try {
    // mentors: only an ombuds can be one
    assert.equal((await ADM('POST', '/api/admin/mentor-flag', { id: 'o1', isMentor: true })).status, 200);
    assert.equal(
      (await ADM('POST', '/api/admin/mentor-flag', { id: 'pm1', isMentor: true })).status,
      400,
      'the Administrator cannot be a mentor'
    );
    // a trainee is invited, fills the form WITHOUT availability, and is approved only with a mentor
    inv = (await ADM('POST', '/api/admin/invite', { name: 'Tara Test', email: 'tara@example.org', role: 'trainee' }))
      .body;
    const tid = db.prepare('SELECT id,role FROM staff WHERE email=?').get('tara@example.org');
    assert.equal(tid.role, 'trainee');
    const sub = await call('POST', '/api/join/submit', {
      token: inv.token,
      form: goodForm({ name: 'Tara Test', legal: 'Tara Tester' }),
      avail: { tpl: {}, ovr: {}, limit: 3 },
      password: 'a trainee passphrase',
      acks: [true, true, true],
    });
    assert.equal(sub.status, 200, 'a trainee needs no availability');
    assert.equal(
      (await ADM('POST', '/api/admin/approve', { id: tid.id })).status,
      400,
      'a mentor must be assigned first'
    );
    assert.equal((await ADM('POST', '/api/admin/mentor', { id: tid.id, mentorId: tid.id })).status, 400);
    assert.equal(
      (await ADM('POST', '/api/admin/mentor', { id: tid.id, mentorId: 'o2' })).status,
      400,
      'o2 is not a mentor'
    );
    assert.equal((await ADM('POST', '/api/admin/mentor', { id: tid.id, mentorId: 'o1' })).status, 200);
    assert.equal((await ADM('POST', '/api/admin/approve', { id: tid.id })).status, 200);
    const row = (await ADM('GET', '/api/admin/ombuds')).body.ombuds.find(x => x.id === tid.id);
    assert.equal(row.role, 'trainee');
    assert.equal(row.mentorId, 'o1');
    assert.equal(row.mentorName, 'HG Mahādeva Dāsa');
    assert.ok(!(await panel()).some(x => x.id === tid.id), 'a trainee is never shown to visitors');
    // the trainee signs in: no bookings, no availability, but their own profile
    const tl = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tara@example.org', password: 'a trainee passphrase' }),
    });
    const tck = tl.headers.get('set-cookie').split(';')[0],
      T = p => fetch(base + p, { headers: { Cookie: tck } });
    assert.equal(tl.status, 200);
    assert.equal((await (await T('/api/me')).json()).user.mentorName, 'HG Mahādeva Dāsa');
    assert.equal((await T('/api/me/bookings')).status, 403);
    assert.equal((await T('/api/me/availability')).status, 403);
    assert.equal((await T('/api/me/records')).status, 403);
    assert.equal((await T('/api/me/mentees')).status, 403);
    assert.equal((await T('/api/me/profile')).status, 200);
    // the mentor sees counts and flags only
    const wk = new Date();
    wk.setUTCHours(0, 0, 0, 0);
    const week = wk.getTime();
    const ic = db.prepare(
      'INSERT INTO conversations(case_number,seq,ombuds_id,week,took_place,mentor_consulted,wellbeing_flag) VALUES(?,?,?,?,?,?,?)'
    );
    ic.run('2026-9001', 1, tid.id, week, 'yes', null, 'fine');
    ic.run('2026-9001', 2, tid.id, week, 'yes', null, 'heavy');
    ic.run('2026-9001', 3, tid.id, week, 'yes', 'not yet', 'at my limit');
    assert.equal(
      (await call('POST', '/api/login', { email: 'o1@example.org', password: 'a much longer password' })).status,
      200
    );
    const mm = await call('GET', '/api/me/mentees', null, true);
    assert.equal(mm.status, 200);
    const me = mm.body.mentees.find(x => x.id === tid.id);
    assert.equal(me.conversations, 3);
    assert.equal(me.reachedThree, 1);
    assert.equal(me.mentorNotYet, 1);
    assert.deepEqual(me.wellbeing, { heavy: 1, limit: 1 });
    assert.ok(
      !/2026-9001|case|contact|anonymous/.test(JSON.stringify(mm.body)),
      'no case number, contact or visitor in the mentor view'
    );
    await call('POST', '/api/logout', {}, true);
    assert.equal((await call('POST', '/api/login', { email: 'o3@example.org', password: 'x' })).status, 401);
    // someone who is not a mentor is refused
    db.prepare("UPDATE staff SET email='o2m@example.org', pass=? WHERE id='o2'").run(
      D.hashPassword('o2 long passphrase')
    );
    await call('POST', '/api/login', { email: 'o2m@example.org', password: 'o2 long passphrase' });
    assert.equal((await call('GET', '/api/me/mentees', null, true)).status, 403);
    await call('POST', '/api/logout', {}, true);
    // promotion
    assert.equal((await ADM('POST', '/api/admin/promote', { id: 'o1' })).status, 400, 'only a trainee can be promoted');
    assert.equal((await ADM('POST', '/api/admin/promote', { id: tid.id })).status, 200);
    assert.equal(db.prepare('SELECT role FROM staff WHERE id=?').get(tid.id).role, 'ombuds');
    // a mentor with mentees cannot stop being one, nor be offboarded, until the mentees have another mentor
    assert.equal((await ADM('POST', '/api/admin/mentor-flag', { id: 'o1', isMentor: false })).status, 400);
    assert.equal(
      (
        await ADM('POST', '/api/admin/offboard', {
          id: 'o1',
          bookingsHandled: true,
          notesDestroyed: true,
          restated: true,
        })
      ).status,
      400
    );
    // ---- offboarding: the checklist is enforced
    const o = (await panel()).find(x => x.id === 'o4'),
      bk = await bookX('10.5.5.5', 'o4', o.slots[0], { region: 'eu' });
    assert.equal(bk.status, 200);
    const off = await ADM('POST', '/api/admin/offboard', { id: 'o4', notesDestroyed: true, restated: true });
    assert.equal(off.status, 409);
    assert.equal(off.body.problems.upcoming, 1, 'upcoming conversations are counted, not cancelled automatically');
    assert.equal(
      (await ADM('POST', '/api/admin/offboard', { id: 'o4', bookingsHandled: true, notesDestroyed: true })).status,
      400,
      'every step must be confirmed'
    );
    assert.equal(
      (
        await ADM('POST', '/api/admin/offboard', {
          id: 'o4',
          bookingsHandled: true,
          notesDestroyed: true,
          restated: true,
        })
      ).status,
      200
    );
    assert.equal(db.prepare('SELECT status FROM staff WHERE id=?').get('o4').status, 'closed');
    assert.ok(!(await panel()).some(x => x.id === 'o4'), 'withdrawn from every visitor list');
    assert.equal(
      db.prepare('SELECT state FROM contacts WHERE m=?').get(+bk.body.ticket.id.split('-')[1]).state,
      'booked',
      'the booking itself was not cancelled by the system'
    );
    // ---- who can see what, and the quarterly access review
    const acc = (await ADM('GET', '/api/admin/access')).body;
    assert.equal(acc.items.length, 7);
    assert.ok(acc.people.some(p => p.role === 'trainee' || p.role === 'ombuds') && acc.evidence.closedAccounts >= 1);
    assert.equal(typeof acc.evidence.staleTimes, 'number');
    assert.equal((await ADM('POST', '/api/admin/access-review', { items: [true, true] })).status, 400);
    const rv = await ADM('POST', '/api/admin/access-review', { items: [true, true, true, true, true, true, false] });
    assert.equal(rv.body.complete, false);
    assert.equal((await ADM('GET', '/api/admin/access')).body.reviews[0].done, 6);
    assert.equal((await call('GET', '/api/admin/access')).status, 401);
  } finally {
    await ADM('POST', '/api/admin/settings', { key: 'mentor_tiers', value: 'off' }); // leave the shared test server as it was
  }
  assert.equal((await call('GET', '/api/auth/config')).body.mentorTiers, false);
  assert.equal(
    (await as('admin', 'POST', '/api/admin/mentor', { id: 'o1', mentorId: 'o2' })).status,
    404,
    'off again: hidden again, data kept'
  );
});

test('offering to serve: validated, no way to learn who is already on the panel, Administrator only, consumed by the invitation, kept 90 days at most', async () => {
  const good = {
    name: 'Rādhā Devī',
    email: 'Radha@Example.org',
    langs: ['en', 'hi'],
    loc: 'inN',
    note: 'I have mediated for ten years.',
    consent: true,
  };
  const post = (o, ip) =>
    fetch(base + '/api/interest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip || '10.9.0.1' },
      body: JSON.stringify(o),
    }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
  const bads = [
    { name: '' },
    { email: 'nope' },
    { langs: [] },
    { langs: ['xx'] },
    { loc: 'mars' },
    { note: 'x'.repeat(601) },
    { consent: false },
    { consent: 'yes' },
  ];
  for (let i = 0; i < bads.length; i++)
    assert.equal(
      (await post({ ...good, ...bads[i] }, '10.9.1.' + i)).status,
      400,
      JSON.stringify(bads[i]).slice(0, 60)
    );
  assert.equal((await post(good, '10.9.0.3')).status, 200);
  assert.equal((await post({ ...good, name: 'Someone else' }, '10.9.0.3')).status, 200); // same address again: same answer, no second row
  assert.equal((await post({ ...good, email: 'pm@example.org' }, '10.9.0.3')).status, 200); // an address that already has an account: same answer, nothing stored
  assert.equal(db.prepare('SELECT COUNT(*) n FROM interest').get().n, 1);
  const row = db.prepare('SELECT * FROM interest').get();
  assert.equal(row.email, 'radha@example.org');
  assert.deepEqual(JSON.parse(row.langs), ['en', 'hi']);
  // only the Administrator can read the list
  assert.equal((await call('GET', '/api/admin/interest')).status, 401);
  db.prepare(
    "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('utest9','o9@example.org',?,'ombuds','live','An Ombuds',?)"
  ).run(D.hashPassword('nine ombuds password'), Date.now());
  assert.equal(
    (await call('POST', '/api/login', { email: 'o9@example.org', password: 'nine ombuds password' })).status,
    200
  );
  assert.equal((await call('GET', '/api/admin/interest', null, true)).status, 403);
  await call('POST', '/api/logout', {}, true);
  assert.equal(
    (await as('admin', 'POST', '/api/login', { email: 'pm@example.org', password: 'administrator pass' })).status,
    200
  );
  const list = await as('admin', 'GET', '/api/admin/interest');
  assert.equal(list.status, 200);
  assert.equal(list.body.interest.length, 1);
  assert.equal(list.body.interest[0].name, 'Rādhā Devī');
  // inviting from the list consumes it
  const inv = await as('admin', 'POST', '/api/admin/invite', {
    name: 'Rādhā Devī',
    email: 'radha@example.org',
    interestId: row.id,
  });
  assert.equal(inv.status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM interest').get().n, 0);
  // declining removes it; old offers disappear on their own after 90 days
  await post({ ...good, email: 'two@example.org' }, '10.9.0.4');
  const two = db.prepare("SELECT id FROM interest WHERE email='two@example.org'").get();
  assert.equal((await as('admin', 'POST', '/api/admin/interest/remove', { id: two.id })).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM interest').get().n, 0);
  db.prepare('INSERT INTO interest(id,created,name,email) VALUES(?,?,?,?)').run(
    'iold',
    Date.now() - 91 * 86400e3,
    'Old',
    'old@example.org'
  );
  db.prepare('INSERT INTO interest(id,created,name,email) VALUES(?,?,?,?)').run(
    'inew',
    Date.now() - 5 * 86400e3,
    'New',
    'new@example.org'
  );
  server.api.purge();
  assert.deepEqual(
    db
      .prepare('SELECT id FROM interest')
      .all()
      .map(r => r.id),
    ['inew']
  );
  // a flood from one address is slowed
  let last = 0;
  for (let i = 0; i < 6; i++) last = (await post({ ...good, email: `f${i}@example.org` }, '10.9.0.5')).status;
  assert.equal(last, 429);
});

test('migration runner: steps apply once and in order, an existing database is backed up first, and a failing step is rolled back', () => {
  const fs = require('fs'),
    os = require('os'),
    path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')),
    file = path.join(dir, 'resolve.db');
  const db = D.open(file);
  D.seedSamples(db);
  const last = D.MIGRATIONS[D.MIGRATIONS.length - 1].v;
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, last);
  assert.deepEqual(D.runMigrations(db, file), [], 'nothing is due on an up-to-date database');
  // an older database: only the steps after its version run, and a backup is taken first
  db.exec('PRAGMA user_version=2');
  db.exec('DROP INDEX ix_contacts_state_last');
  assert.deepEqual(
    D.runMigrations(db, file),
    D.MIGRATIONS.filter(m => m.v > 2).map(m => m.v)
  );
  assert.ok(
    db.prepare("SELECT 1 x FROM sqlite_master WHERE name='ix_contacts_state_last'").get(),
    'the index step ran again'
  );
  const backups = fs.readdirSync(path.join(dir, 'backups')).filter(n => n.startsWith('premigrate-v2-'));
  assert.equal(backups.length, 1, 'a copy was made before migrating');
  // a step that fails leaves no trace and the version unchanged
  D.MIGRATIONS.push({
    v: last + 1,
    name: 'deliberately broken',
    up: d => {
      d.exec('CREATE TABLE half_done(x)');
      throw new Error('boom');
    },
  });
  try {
    assert.throws(() => D.runMigrations(db, file), /rolled back: boom/);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, last);
    assert.equal(
      db.prepare("SELECT 1 x FROM sqlite_master WHERE name='half_done'").get(),
      undefined,
      'the half-made table was rolled back'
    );
  } finally {
    D.MIGRATIONS.pop();
  }
  db.close();
});

test('administrators: actions are logged without any visitor data, only administrators can read the log, and an idle session expires', async () => {
  assert.equal(
    (await as('admin', 'POST', '/api/login', { email: 'pm@example.org', password: 'administrator pass' })).status,
    200
  );
  const inv = await as('admin', 'POST', '/api/admin/invite', {
    name: 'Audit Person',
    email: 'audit.person@example.org',
  });
  assert.equal(inv.status, 200);
  await as('admin', 'GET', '/api/admin/ombuds');
  await as('admin', 'POST', '/api/admin/settings', { key: 'survey_variant', value: 'ten' });
  const log = await as('admin', 'GET', '/api/admin/audit');
  assert.equal(log.status, 200);
  const acts = log.body.entries.map(e => e.action);
  for (const a of ['sign_in', 'invite', 'view_panel', 'change_setting']) assert.ok(acts.includes(a), 'logged: ' + a);
  const invited = log.body.entries.find(e => e.action === 'invite');
  assert.equal(invited.target, inv.body.id);
  assert.equal(invited.who, 'Administrator');
  assert.equal(invited.target_name, 'Audit Person');
  assert.ok(!acts.includes('view_audit'), 'reading the log is not itself logged');
  // nothing but who, what, to whom and when is ever stored
  assert.deepEqual(
    db
      .prepare('PRAGMA table_info(audit_log)')
      .all()
      .map(c => c.name),
    ['id', 'at', 'staff_id', 'action', 'target']
  );
  // an ombuds cannot read it, and an ombuds's own actions are not logged
  db.prepare(
    "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('utest8','o8@example.org',?,'ombuds','live','Eight',?)"
  ).run(D.hashPassword('eight ombuds password'), Date.now());
  assert.equal(
    (await call('POST', '/api/login', { email: 'o8@example.org', password: 'eight ombuds password' })).status,
    200
  );
  assert.equal((await call('GET', '/api/admin/audit', null, true)).status, 403);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE staff_id='utest8'").get().n, 0);
  // idle: the administrator is signed out after 12 hours without use; the ombuds is not
  db.prepare('UPDATE sessions SET seen=? WHERE staff_id=?').run(Date.now() - 13 * 3600e3, 'utest8');
  assert.equal(
    (await call('GET', '/api/me', null, true)).status,
    200,
    'an ombuds session is not subject to the administrators idle limit'
  );
  db.prepare("UPDATE sessions SET seen=? WHERE staff_id='pm1'").run(Date.now() - 13 * 3600e3);
  const before = db.prepare("SELECT COUNT(*) n FROM sessions WHERE staff_id='pm1'").get().n;
  assert.equal((await as('admin', 'GET', '/api/admin/audit')).status, 401, 'idle administrator session has expired');
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM sessions WHERE staff_id='pm1'").get().n,
    before - 1,
    'and that session row is gone'
  );
  // old entries are removed by the nightly job
  db.prepare('INSERT INTO audit_log(at,staff_id,action) VALUES(?,?,?)').run(Date.now() - 401 * 86400e3, 'pm1', 'old');
  server.api.purge();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_log WHERE action='old'").get().n, 0);
});

test('request log: one JSON line per API request with no identity in it; the health check reports the schema version', async () => {
  const out = [],
    orig = process.stdout.write;
  const { createServer: mk } = require('../server.js');
  const s2 = mk({ dbPath: ':memory:', formsFile: EMPTY_FORMS }); // not quiet: logging on
  await new Promise(r => s2.listen(0, '127.0.0.1', r));
  process.stdout.write = chunk => {
    out.push(String(chunk));
    return true;
  };
  try {
    const base2 = 'http://127.0.0.1:' + s2.address().port;
    const h = await fetch(base2 + '/api/health', {
      headers: { 'X-Forwarded-For': '203.0.113.9', Cookie: 'rs=secretvalue' },
    });
    const j = await h.json();
    assert.equal(j.schema, D.MIGRATIONS[D.MIGRATIONS.length - 1].v);
    assert.match(h.headers.get('x-request-id'), /^[0-9a-f]{12}$/);
    await fetch(base2 + '/api/photo?id=o1&token=abcdefghijklmnopqrstuvwxyz');
    await new Promise(r => setTimeout(r, 50));
  } finally {
    process.stdout.write = orig;
    s2.close();
  }
  const lines = out
    .filter(c => c.startsWith('{"t":'))
    .map(c => JSON.parse(c))
    .filter(l => l.evt === 'req');
  assert.equal(lines.length, 2);
  assert.deepEqual(Object.keys(lines[0]).sort(), ['evt', 'm', 'ms', 'p', 'rid', 's', 't']);
  const all = out.join('');
  for (const secret of ['203.0.113.9', 'secretvalue', 'abcdefghijklmnopqrstuvwxyz', 'token='])
    assert.ok(!all.includes(secret), 'the log never holds: ' + secret);
});
