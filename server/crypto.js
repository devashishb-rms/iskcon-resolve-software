'use strict';
/* Field encryption for the only personal data the service can hold: the optional name and email a visitor chooses to give.
   AES-256-GCM. The key lives OUTSIDE the database and its backups (RESOLVE_DATA_KEY, or a 0600 file next to the database),
   so a stolen database file or backup alone reveals nothing. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function loadKey(dbPath) {
  if (process.env.RESOLVE_DATA_KEY) {
    const k = Buffer.from(process.env.RESOLVE_DATA_KEY, 'base64');
    if (k.length !== 32) throw new Error('RESOLVE_DATA_KEY must be 32 bytes, base64 encoded');
    return k;
  }
  if (!dbPath || dbPath === ':memory:') return crypto.randomBytes(32);
  const f = path.join(path.dirname(path.resolve(dbPath)), 'resolve.key');
  try {
    const k = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64');
    if (k.length === 32) return k;
  } catch (e) {
    /* create below */
  }
  const k = crypto.randomBytes(32);
  fs.writeFileSync(f, k.toString('base64') + '\n', { mode: 0o600 });
  return k;
}

function makeBox(key) {
  return {
    seal(plain) {
      if (plain == null || plain === '') return null;
      const iv = crypto.randomBytes(12),
        c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
    },
    open(blob) {
      if (!blob) return '';
      try {
        const b = Buffer.from(blob, 'base64'),
          d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
      } catch (e) {
        return '';
      }
    },
  };
}

module.exports = { loadKey, makeBox };
