#!/usr/bin/env node
'use strict';
/* Check that a database backup is sound, without touching the live database.
   node scripts/backup-check.js [path-to-backup.db]     (default: the newest file in the backups folder next to DB_PATH)
   It opens the file read-only, runs SQLite's integrity check, and prints row counts, so "we have backups" is something you have verified.
   To restore: stop the service, copy the backup over the database file, start the service (see docs/HANDOVER.md). */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'resolve.db');
let file = process.argv[2];
if (!file) {
  const dir = path.join(path.dirname(path.resolve(dbPath)), 'backups');
  const all = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter(n => n.endsWith('.db'))
        .map(n => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs }))
        .sort((a, b) => b.t - a.t)
    : [];
  if (!all.length) {
    console.error('No backups found in ' + dir);
    process.exit(1);
  }
  file = path.join(dir, all[0].n);
}
const db = new DatabaseSync(file, { readOnly: true });
const ok = db.prepare('PRAGMA integrity_check').get().integrity_check;
const n = t => {
  try {
    return db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
  } catch (e) {
    return 'missing';
  }
};
console.log(
  'Backup:',
  file,
  '(' + Math.round(fs.statSync(file).size / 1024) + ' KB, ' + new Date(fs.statSync(file).mtimeMs).toISOString() + ')'
);
console.log('Integrity check:', ok);
console.log('Schema version:', db.prepare('PRAGMA user_version').get().user_version);
console.log(
  'Rows: staff',
  n('staff'),
  '| bookings',
  n('contacts'),
  '| anonymous users',
  n('anon_users'),
  '| survey answers',
  n('survey'),
  '| counters',
  n('counters')
);
const stale = (() => {
  try {
    return db
      .prepare('SELECT COUNT(*) n FROM contacts WHERE slot IS NOT NULL AND last < ?')
      .get(Date.now() - 31 * 86400e3).n;
  } catch (e) {
    return 0;
  }
})();
console.log(
  'Bookings older than 30 days still holding an exact time:',
  stale,
  stale ? '  <-- the nightly purge should have removed these' : ''
);
if (ok !== 'ok') process.exit(1);
