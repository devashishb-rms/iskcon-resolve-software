#!/usr/bin/env node
'use strict';
/* Create or reset a staff login.
   node scripts/create-user.js <email> <role: ombuds|admin|director> "<Display name>" [ombuds-id]
   Password: pass it in the RESOLVE_PASSWORD environment variable, or leave it unset and one is generated and printed once.
   An existing ombuds-id links the login to that profile (e.g. one of the sample ombuds, o1..o12). */
const crypto = require('crypto');
const path = require('path');
const D = require('../server/db');

const [email, roleArg = 'ombuds', name = '', oid] = process.argv.slice(2);
const role = roleArg === 'pm' ? 'admin' : roleArg; // the old name still works
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !['ombuds', 'admin', 'director'].includes(role)) {
  console.error('Usage: node scripts/create-user.js <email> <ombuds|admin|director> "<name>" [ombuds-id]');
  process.exit(1);
}
const db = D.open(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'resolve.db'));
const pw = process.env.RESOLVE_PASSWORD || crypto.randomBytes(9).toString('base64url');
if (pw.length < 10) {
  console.error('Password must be at least 10 characters.');
  process.exit(1);
}
const em = email.trim().toLowerCase(),
  hash = D.hashPassword(pw);

let row = oid
  ? db.prepare('SELECT id FROM staff WHERE id=?').get(oid)
  : db.prepare('SELECT id FROM staff WHERE email=?').get(em);
if (oid && !row) {
  console.error('No staff profile with id ' + oid);
  process.exit(1);
}
if (row) {
  db.prepare("UPDATE staff SET email=?, pass=?, role=?, sample=0, name=COALESCE(NULLIF(?,''),name) WHERE id=?").run(
    em,
    hash,
    role,
    name,
    row.id
  );
  console.log('Updated', row.id);
} else {
  const id = (role === 'ombuds' ? 'u' : role) + crypto.randomBytes(3).toString('hex');
  db.prepare(
    `INSERT INTO staff(id,email,pass,role,status,name,g,reg,utc_off,tz,langs,limit_m,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id,
    em,
    hash,
    role,
    role === 'ombuds' ? 'paused' : 'live',
    name || em,
    'm',
    'oth',
    0,
    'UTC+0',
    '["en"]',
    3,
    Date.now()
  );
  console.log('Created', id, role === 'ombuds' ? '(paused: complete the profile, then make it live)' : '');
}
if (!process.env.RESOLVE_PASSWORD)
  console.log('\nSign-in:', em, '\nPassword:', pw, '\n(shown once; change it after first sign-in)');
