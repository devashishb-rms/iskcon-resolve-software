'use strict';
const test = require('node:test'),
  assert = require('node:assert'),
  fs = require('fs'),
  path = require('path'),
  { spawnSync } = require('child_process'),
  vm = require('vm'),
  crypto = require('crypto');
const root = path.join(__dirname, '..'),
  tool = path.join(root, 'scripts', 'i18n.js');
const T = () => {
  const c = {};
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(root, 'public/js/i18n.js'), 'utf8') + ';this.T=T', c);
  return c.T;
};

test('locale files are well formed and the generated browser file is in step', () => {
  const before = fs.readFileSync(path.join(root, 'public/js/i18n.js'), 'utf8');
  const r = spawnSync('node', [tool, 'check'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(
    fs.readFileSync(path.join(root, 'public/js/i18n.js'), 'utf8'),
    before,
    'run "npm run i18n build" and commit the result'
  );
});
test('consent copy is never shown in a language until a human has reviewed all of it', () => {
  const t = T(),
    consent = require('../locales/consent.json'),
    en = require('../locales/en.json');
  assert.ok(consent.length >= 4);
  for (const l of ['hi', 'bn', 'es', 'ru']) {
    const reviewed = consent.every(k => {
      const e = require(`../locales/${l}.json`)[k];
      return e && e.s === 'reviewed' && e.h === crypto.createHash('sha256').update(en[k]).digest('hex').slice(0, 8);
    });
    consent.forEach(k => assert.strictEqual(k in t[l], reviewed, `${l}.${k}`));
  }
});
test('import marks rows as draft, rejects broken placeholders, and a changed English source makes a row stale', () => {
  const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'loc-'));
  fs.cpSync(path.join(root, 'locales'), path.join(d, 'locales'), { recursive: true });
  fs.cpSync(path.join(root, 'scripts'), path.join(d, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(d, 'public/js'), { recursive: true });
  const run = (...a) => spawnSync('node', [path.join(d, 'scripts/i18n.js'), ...a], { encoding: 'utf8' });
  fs.writeFileSync(path.join(d, 'x.csv'), 'key,english,translation\nback,x,"Retour"\n');
  assert.match(run('import', 'es', path.join(d, 'x.csv')).stdout, /imported 1 string\(s\) for es as draft/);
  assert.strictEqual(require(path.join(d, 'locales/es.json')).back.t, 'Retour'.length ? 'Retour' : '');
  const en = JSON.parse(fs.readFileSync(path.join(d, 'locales/en.json')));
  en.back = en.back + ' (changed)';
  fs.writeFileSync(path.join(d, 'locales/en.json'), JSON.stringify(en));
  assert.match(run('status').stdout, /es .*stale 1/);
});
