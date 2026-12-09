'use strict';
/* SQLite storage (Node's built-in node:sqlite, nothing to compile).
   What is deliberately NOT here: a visitor's name, email, phone number, IP address, or why they booked.
   A visitor exists as an anonymous-user number, a contact number, a region, a language and a time.
   The ticket token is stored only as a SHA-256 hash. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS staff(
  id TEXT PRIMARY KEY, email TEXT UNIQUE, pass TEXT, role TEXT NOT NULL DEFAULT 'ombuds',
  status TEXT NOT NULL DEFAULT 'live', sample INTEGER NOT NULL DEFAULT 0,
  name TEXT, legal TEXT, g TEXT, reg TEXT, utc_off INTEGER NOT NULL DEFAULT 0, tz TEXT,
  langs TEXT NOT NULL DEFAULT '[]', limit_m INTEGER NOT NULL DEFAULT 3, bio TEXT, col TEXT,
  skills TEXT NOT NULL DEFAULT '[]', domains TEXT NOT NULL DEFAULT '[]', yrs TEXT, oyrs TEXT,
  seva TEXT, temple TEXT, city TEXT, shown TEXT NOT NULL DEFAULT '{}',
  exr TEXT NOT NULL DEFAULT '[]', ext TEXT NOT NULL DEFAULT '[]', speaks TEXT NOT NULL DEFAULT 'anyone',
  tpl TEXT NOT NULL DEFAULT '{}', ovr TEXT NOT NULL DEFAULT '{}', skip TEXT NOT NULL DEFAULT '{}',
  created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS anon_users(n INTEGER PRIMARY KEY AUTOINCREMENT, region TEXT, lang TEXT);
CREATE TABLE IF NOT EXISTS contacts(
  m INTEGER PRIMARY KEY AUTOINCREMENT, user_n INTEGER NOT NULL, ombuds_id TEXT NOT NULL,
  slot INTEGER, week INTEGER NOT NULL, last INTEGER NOT NULL, token_hash TEXT UNIQUE,
  state TEXT NOT NULL, case_no TEXT, cam_off INTEGER NOT NULL DEFAULT 0, trainee TEXT, joining TEXT,
  connection TEXT, door TEXT, heard TEXT, meet_url TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_slot ON contacts(ombuds_id, slot) WHERE state='booked';
CREATE INDEX IF NOT EXISTS ix_contacts_ombuds ON contacts(ombuds_id, state);
CREATE TABLE IF NOT EXISTS counters(k TEXT PRIMARY KEY, v INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS survey(id INTEGER PRIMARY KEY AUTOINCREMENT, week INTEGER NOT NULL, a TEXT NOT NULL, comment TEXT);
CREATE TABLE IF NOT EXISTS interest(id TEXT PRIMARY KEY, created INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, langs TEXT NOT NULL DEFAULT '[]', loc TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');   -- people who offered to serve as an ombuds; deleted when invited or declined, or after 90 days
CREATE TABLE IF NOT EXISTS concerns(id INTEGER PRIMARY KEY AUTOINCREMENT, week INTEGER NOT NULL, cat TEXT NOT NULL, text TEXT);
CREATE TABLE IF NOT EXISTS sessions(h TEXT PRIMARY KEY, staff_id TEXT NOT NULL, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT NOT NULL, updated INTEGER NOT NULL);
/* The quarterly access review (spec 1.9): a dated record of which checks were confirmed, and by whom. */
CREATE TABLE IF NOT EXISTS access_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, by_id TEXT NOT NULL, items TEXT NOT NULL);
/* Records (spec 3.1). A "case" is one closed matter and identifies nobody: no name, no contact, no exact time of day. Conversations hold fixed choices only. */
CREATE TABLE IF NOT EXISTS cases(case_number TEXT PRIMARY KEY, ombuds_id TEXT NOT NULL, date_opened INTEGER, date_closed INTEGER NOT NULL, case_days INTEGER,
  region_operational TEXT, region_reporting TEXT, language TEXT, heard_from TEXT, door TEXT, connection_answer TEXT, trainee_consent TEXT, camera_off INTEGER,
  visitors_joining TEXT, visitors_count INTEGER, visitor_category TEXT, issues TEXT NOT NULL, risk_level TEXT NOT NULL, conversations_held INTEGER NOT NULL, hours_spent REAL NOT NULL,
  handled_as TEXT NOT NULL, ended_as TEXT, impacts TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS conversations(id INTEGER PRIMARY KEY AUTOINCREMENT, case_number TEXT NOT NULL, seq INTEGER NOT NULL, ombuds_id TEXT NOT NULL, week INTEGER NOT NULL,
  took_place TEXT, duration_band TEXT, terms_stated_early TEXT, options_set_out TEXT, camera_state TEXT, pointed_toward TEXT, topic_mismatch TEXT, mismatch_outcome TEXT,
  gave_direct_contact TEXT, mentor_consulted TEXT, wellbeing_flag TEXT);
CREATE INDEX IF NOT EXISTS ix_conv_case ON conversations(case_number);
/* The ombuds' photograph. cur_* is what visitors see; new_* waits for the Administrator's approval when the person is already live. */
CREATE TABLE IF NOT EXISTS photos(staff_id TEXT PRIMARY KEY, mime TEXT, data BLOB, updated INTEGER, new_mime TEXT, new_data BLOB, new_updated INTEGER);
/* Optional: only if a visitor chooses "email me my ticket". Encrypted, kept apart from everything else, deleted at 30 days. */
CREATE TABLE IF NOT EXISTS contact_details(contact_m INTEGER PRIMARY KEY, name_enc TEXT, email_enc TEXT NOT NULL, ticket_enc TEXT, tz TEXT, ui_lang TEXT, plain INTEGER NOT NULL DEFAULT 1, origin TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS email_jobs(id INTEGER PRIMARY KEY AUTOINCREMENT, contact_m INTEGER NOT NULL, kind TEXT NOT NULL, due INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'pending', tries INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS ix_email_jobs ON email_jobs(state, due);
`;

/* ---------- migrations ----------
   Numbered, in order, each applied once (the number is stored in PRAGMA user_version). Before the first pending one, an existing database is copied to
   <data folder>/backups/premigrate-v<from>-<time>.db. Each step runs in its own transaction: if it fails the step is rolled back and the server refuses to
   start, rather than running on a half-changed database. A step that manages its own transaction says so (selfTx).
   To add one: append { v: <next number>, name, up(db) }. Never edit or reorder a step that has already shipped. */
const INDEXES = `
CREATE INDEX IF NOT EXISTS ix_contacts_state_last ON contacts(state, last);
CREATE INDEX IF NOT EXISTS ix_contacts_slot ON contacts(slot);
CREATE INDEX IF NOT EXISTS ix_cases_closed ON cases(date_closed);
CREATE INDEX IF NOT EXISTS ix_cases_ombuds ON cases(ombuds_id);
CREATE INDEX IF NOT EXISTS ix_conv_ombuds_week ON conversations(ombuds_id, week);
CREATE INDEX IF NOT EXISTS ix_sessions_exp ON sessions(exp);
CREATE INDEX IF NOT EXISTS ix_sessions_staff ON sessions(staff_id);
CREATE INDEX IF NOT EXISTS ix_interest_created ON interest(created);
CREATE INDEX IF NOT EXISTS ix_staff_role_status ON staff(role, status);
`;
/* The administrators' activity log: who did what, to which person, when. It never holds visitor data, free text or contents of any kind. */
const AUDIT = `
CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, staff_id TEXT NOT NULL, action TEXT NOT NULL, target TEXT);
CREATE INDEX IF NOT EXISTS ix_audit_at ON audit_log(at);
`;
const MIGRATIONS = [
  { v: 2, name: 'taxonomy: 13 locations, 9 issue categories', up: taxonomyMigrate, selfTx: true },
  { v: 3, name: 'indexes for the common lookups', up: db => db.exec(INDEXES) },
  {
    v: 4,
    name: 'administrators activity log, and last-seen time on sessions',
    up: db => {
      db.exec(AUDIT);
    },
  },
  {
    v: 5,
    name: "role 'pm' (Project Manager) becomes 'admin' (Administrator)",
    up: db => {
      db.exec("UPDATE staff SET role='admin' WHERE role='pm'");
      db.exec("UPDATE staff SET name='Administrator' WHERE role='admin' AND name='Project Manager'");
    },
  },
  {
    v: 6,
    name: 'everyone on the panel is addressed as HG',
    up: db => {
      db.exec(
        "UPDATE staff SET name='HG '||name WHERE role IN ('ombuds','trainee') AND name IS NOT NULL AND name<>'' AND name NOT LIKE 'HG %'"
      );
    },
  },
];

function runMigrations(db, file) {
  const from = db.prepare('PRAGMA user_version').get().user_version;
  const due = MIGRATIONS.filter(m => m.v > from);
  if (!due.length) return [];
  const hasData = db.prepare('SELECT COUNT(*) n FROM staff').get().n > 0;
  if (file && file !== ':memory:' && hasData) {
    const dir = path.join(path.dirname(path.resolve(file)), 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `premigrate-v${from}-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  }
  for (const m of due) {
    if (m.selfTx) {
      m.up(db);
      db.exec(`PRAGMA user_version=${m.v}`);
      continue;
    }
    db.exec('BEGIN');
    try {
      m.up(db);
      db.exec(`PRAGMA user_version=${m.v}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${m.v} (${m.name}) failed and was rolled back: ${e.message}`);
    }
  }
  return due.map(m => m.v);
}

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA synchronous=NORMAL;');
  db.exec(SCHEMA);
  migrate(db, file);
  db.exec(require('./reports').ANNUAL_VIEW); // the only thing the annual report may read: no ombuds, no exact dates, six regions
  return db;
}

/* Columns added after the first release. Safe to run on every start. */
const ADD = {
  sessions: [['seen', 'INTEGER']], // last use, for the administrators' idle timeout
  staff: [
    ['lvl', "TEXT NOT NULL DEFAULT '{}'"],
    ['exp_cats', "TEXT NOT NULL DEFAULT '[]'"],
    ['pending', 'TEXT'],
    ['sent_back', 'TEXT'],
    ['invited_name', 'TEXT'],
    ['invite_hash', 'TEXT'],
    ['invite_exp', 'INTEGER'],
    ['draft', 'TEXT'],
    ['google_sub', 'TEXT'],
    ['submitted', 'INTEGER'],
    ['acks_at', 'INTEGER'],
    ['excl_declared', 'INTEGER'],
    ['mentor_id', 'TEXT'],
    ['is_mentor', 'INTEGER NOT NULL DEFAULT 0'],
  ],
  survey: [['kind', "TEXT NOT NULL DEFAULT 'ten'"]],
  contacts: [['recorded', 'INTEGER NOT NULL DEFAULT 0']], // 1 once the ombuds has filed the end-of-conversation report
};
function migrate(db, file) {
  for (const [table, cols] of Object.entries(ADD)) {
    const have = new Set(
      db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map(c => c.name)
    );
    cols.forEach(([n, t]) => {
      if (!have.has(n)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${n} ${t}`);
    });
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_staff_invite ON staff(invite_hash) WHERE invite_hash IS NOT NULL');
  runMigrations(db, file);
}

/* Version 2: the final specification's locations and issue categories (spec 3.2, 3.3).
   Regions: usc to na; ru to rca; cn, sea, fe to asia; the old catch-all "oth" is unknown for a visitor (blank), a named place for the two samples that used it,
   and means both Middle East and Australasia inside someone's "will not take matters from" list. lac, eu, af and the India regions keep their ids.
   Issue categories were numbered 0..8: child protection (6) is gone, so 7 becomes 6 and 8 becomes 7; the new "Other" is 8. */
const REGION_MAP = { usc: 'na', ru: 'rca', cn: 'asia', sea: 'asia', fe: 'asia' };
const mapRegion = (r, id) => (r === 'oth' ? { o5: 'aus', o11: 'me' }[id] || '' : REGION_MAP[r] || r || '');
const mapExclusions = list => [
  ...new Set((Array.isArray(list) ? list : []).flatMap(r => (r === 'oth' ? ['me', 'aus'] : [REGION_MAP[r] || r]))),
];
const mapCats = list => [
  ...new Set((Array.isArray(list) ? list : []).filter(i => i !== 6).map(i => (i > 6 ? i - 1 : i))),
];
function remapForm(f, id) {
  if (f && typeof f === 'object') {
    f.reg = mapRegion(f.reg, id);
    f.exR = mapExclusions(f.exR);
    f.expCats = mapCats(f.expCats);
  }
  return f;
}
function taxonomyMigrate(db) {
  const jp = x => {
    try {
      return JSON.parse(x);
    } catch (e) {
      return null;
    }
  };
  db.exec('BEGIN');
  try {
    const up = db.prepare('UPDATE staff SET reg=?, exr=?, exp_cats=?, pending=?, draft=? WHERE id=?');
    db.prepare('SELECT id, reg, exr, exp_cats, pending, draft FROM staff')
      .all()
      .forEach(r => {
        const pend = jp(r.pending),
          draft = jp(r.draft);
        if (pend) remapForm(pend, r.id);
        if (draft && draft.form) remapForm(draft.form, r.id);
        up.run(
          mapRegion(r.reg, r.id),
          J(mapExclusions(jp(r.exr))),
          J(mapCats(jp(r.exp_cats))),
          pend ? J(pend) : null,
          draft ? J(draft) : null,
          r.id
        );
      });
    const ua = db.prepare('UPDATE anon_users SET region=? WHERE n=?');
    db.prepare('SELECT n, region FROM anon_users')
      .all()
      .forEach(r => {
        const m = mapRegion(r.region, '');
        if (m !== r.region) ua.run(m, r.n);
      });
    db.exec("DELETE FROM counters WHERE k LIKE 'q_reg_%' OR k LIKE 'q_cat_%'"); // their meaning changed with the new lists
    // the sample ombuds follow the reference data exactly (real, converted accounts have sample=0 and are left alone)
    const { OMBUDS } = loadReference(),
      us = db.prepare('UPDATE staff SET reg=?, exr=?, exp_cats=? WHERE id=? AND sample=1');
    OMBUDS.forEach(o => us.run(o.reg, J(o.exR || []), J(o.expCats || []), o.id));
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/* The reference lists (regions, languages, ...) live in public/js/data.js for the browser. Read them from there so the two never drift. */
function loadReference() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'data.js'), 'utf8');
  return vm.runInNewContext(
    src +
      '\n;({REGIONS,LANGS,HEARD,OMBUDS,SKILLS,DOMAINS,SEVAS,YRS,OYRS,LVL,TZS,CATS,ISSUES,SURVEY,CONV,ENDED_AS,SERVICES,IMPACTS,VISITOR_CATS})',
    {}
  );
}

const J = v => JSON.stringify(v == null ? null : v);
const insertStaff = `INSERT INTO staff(id,email,pass,role,status,sample,name,legal,g,reg,utc_off,tz,langs,limit_m,bio,col,skills,domains,yrs,oyrs,seva,temple,city,shown,exr,ext,speaks,tpl,ovr,skip,created,lvl,exp_cats)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

/* On first run only: the twelve sample ombuds from the prototype, so the site is usable before real people are onboarded.
   They have no login and are flagged as samples; the admin pauses them as real ombuds join. */
function seedSamples(db) {
  if (db.prepare('SELECT COUNT(*) n FROM staff').get().n > 0) {
    backfillSamples(db);
    return 0;
  }
  const { OMBUDS } = loadReference(),
    st = db.prepare(insertStaff);
  db.exec('BEGIN');
  OMBUDS.forEach(o =>
    st.run(
      o.id,
      null,
      null,
      'ombuds',
      'live',
      1,
      o.name,
      o.legal || null,
      o.g,
      o.reg,
      o.off,
      o.tz,
      J(o.langs),
      o.limit,
      o.bio,
      o.col,
      J(o.skills || []),
      J(o.domains || []),
      o.yrs || null,
      o.oyrs || null,
      o.seva || null,
      o.temple || null,
      o.city || null,
      J(o.show || {}),
      J(o.exR || []),
      J(o.exT || []),
      o.speaks || 'anyone',
      J(o.tpl || {}),
      '{}',
      '{}',
      Date.now(),
      J(o.lvl || {}),
      J(o.expCats || [])
    )
  );
  db.exec('COMMIT');
  return OMBUDS.length;
}

/* Sample ombuds seeded before experience areas existed: fill them in once. */
function backfillSamples(db) {
  const { OMBUDS } = loadReference(),
    up = db.prepare("UPDATE staff SET exp_cats=?, lvl=? WHERE id=? AND sample=1 AND exp_cats='[]'");
  OMBUDS.forEach(o => up.run(J(o.expCats || []), J(o.lvl || {}), o.id));
}

/* ---------- passwords and tokens ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return 's1$' + salt.toString('base64') + '$' + crypto.scryptSync(pw, salt, 64).toString('base64');
}
function checkPassword(pw, stored) {
  try {
    const [v, s, h] = String(stored || '').split('$');
    if (v !== 's1') return false;
    const want = Buffer.from(h, 'base64'),
      got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 64);
    return want.length === got.length && crypto.timingSafeEqual(want, got);
  } catch (e) {
    return false;
  }
}
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');

/* ---------- row <-> object ---------- */
const P = (s, d) => {
  try {
    return JSON.parse(s);
  } catch (e) {
    return d;
  }
};
function toOmbuds(r) {
  if (!r) return null;
  return {
    id: r.id,
    email: r.email,
    role: r.role,
    status: r.status,
    sample: !!r.sample,
    name: r.name,
    legal: r.legal,
    g: r.g,
    reg: r.reg,
    off: r.utc_off,
    tz: r.tz,
    langs: P(r.langs, []),
    limit: r.limit_m,
    bio: r.bio,
    col: r.col,
    skills: P(r.skills, []),
    domains: P(r.domains, []),
    yrs: r.yrs,
    oyrs: r.oyrs,
    seva: r.seva,
    temple: r.temple,
    city: r.city,
    show: P(r.shown, {}),
    exR: P(r.exr, []),
    exT: P(r.ext, []),
    speaks: r.speaks,
    tpl: P(r.tpl, {}),
    ovr: P(r.ovr, {}),
    skip: P(r.skip, {}),
    lvl: P(r.lvl, {}),
    expCats: P(r.exp_cats, []),
    pending: P(r.pending, null),
    sentBack: r.sent_back,
    invitedName: r.invited_name,
    submitted: r.submitted,
    legalName: r.legal,
    acksAt: r.acks_at,
    exclDeclared: r.excl_declared,
    mentorId: r.mentor_id,
    isMentor: !!r.is_mentor,
  };
}
/* What a visitor may see. Never the legal name, email or role. */
function publicOmbuds(o) {
  const p = {
    id: o.id,
    name: o.name,
    g: o.g,
    reg: o.reg,
    off: o.off,
    tz: o.tz,
    langs: o.langs,
    bio: o.bio,
    col: o.col,
    skills: o.skills,
    domains: o.domains,
    yrs: o.yrs,
    oyrs: o.oyrs,
    show: o.show,
    exR: o.exR,
    exT: o.exT,
    speaks: o.speaks,
    sample: o.sample,
    expCats: o.expCats,
  };
  if (o.show.seva) p.seva = o.seva;
  if (o.show.temple) p.temple = o.temple;
  if (o.show.city) p.city = o.city;
  return p;
}

const weekOf = t => {
  const x = new Date(t);
  x.setUTCHours(0, 0, 0, 0);
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.getTime();
};

module.exports = {
  open,
  migrate,
  runMigrations,
  MIGRATIONS,
  loadReference,
  seedSamples,
  hashPassword,
  checkPassword,
  sha,
  toOmbuds,
  publicOmbuds,
  weekOf,
  J,
};
