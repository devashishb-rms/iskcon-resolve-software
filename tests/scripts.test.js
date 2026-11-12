'use strict';
/* The page's scripts share one global scope, in the order listed in index.html. Two files defining the same name either stops the whole page
   (a duplicate const) or silently replaces the other's version (a duplicate function): both have happened. This test makes it impossible to miss.
   Run: npm run test:scripts */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', 'public');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const files = [...html.matchAll(/<script src="(js\/[\w.-]+\.js)"><\/script>/g)].map(m => m[1]);
const src = Object.fromEntries(files.map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));

test('every script listed in index.html exists and the full set parses as one program', () => {
  assert.ok(files.length >= 8);
  new vm.Script(files.map(f => src[f]).join('\n;\n'));
});

test('the live bundle (without the demo-only scripts) parses too', () => {
  new vm.Script(
    files
      .filter(f => !['js/staff.js', 'js/ombuds.js'].includes(f))
      .map(f => src[f])
      .join('\n;\n')
  );
});

test('no top-level name is defined in more than one file', () => {
  const seen = {};
  for (const f of files)
    for (const m of src[f].matchAll(/(?:^|\n)(?:async\s+)?(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/g))
      (seen[m[1]] = seen[m[1]] || new Set()).add(f);
  const dups = Object.entries(seen)
    .filter(([, v]) => v.size > 1)
    .map(([n, v]) => n + ' in ' + [...v].join(', '));
  assert.deepEqual(dups, []);
});

test('no click/action handler (ACT.name) is defined in two files, except the live overrides installed behind a LIVE check', () => {
  const seen = {};
  for (const f of files)
    for (const m of src[f].matchAll(/(?:^|\n)ACT\.(\w+)\s*=/g)) (seen[m[1]] = seen[m[1]] || new Set()).add(f);
  const dups = Object.entries(seen)
    .filter(([, v]) => v.size > 1)
    .map(([n, v]) => n + ' in ' + [...v].join(', '));
  assert.deepEqual(dups, []);
});

test('live code does not depend on names that only the demo-only scripts define', () => {
  const demoOnly = new Set();
  for (const f of ['js/staff.js', 'js/ombuds.js'])
    for (const m of src[f].matchAll(/(?:^|\n)(?:async\s+)?(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/g))
      demoOnly.add(m[1]);
  const liveFiles = files.filter(f => !['js/staff.js', 'js/ombuds.js'].includes(f));
  // names the live files use at the top level of a function body but never define themselves; allowed only if the demo scripts do not define them
  const allowed = new Set(['meView', 'staffView', 'generalise', 'T_inc']); // only reached in demo mode (core.js demo render, visitor.js demo handlers that live.js replaces)
  const used = [];
  for (const n of demoOnly) {
    if (allowed.has(n) || n.length < 4) continue; // very short names (bar, dt, chk) are too common to test reliably
    for (const f of liveFiles)
      if (
        new RegExp('(?<![\\w$.\'"#-])' + n.replace(/\$/g, '\\$') + '\\s*\\(').test(src[f].replace(/`[^`]*`/g, m => m))
      )
        used.push(n + ' used in ' + f);
  }
  assert.deepEqual([...new Set(used)], []);
});

test('no AI assistant or vendor name appears anywhere the website or its data files can serve it', () => {
  const fs = require('fs'),
    path = require('path'),
    root = path.join(__dirname, '..');
  const walk = d =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap(e =>
        e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]
      );
  const files = ['public', 'server', 'locales', 'scripts', 'deploy']
    .flatMap(d => walk(path.join(root, d)))
    .concat(path.join(root, 'server.js'));
  const rx = /claude|sonnet|fable|anthropic/i,
    hits = files.filter(f => !/\.(png|jpg|ico|db)$/.test(f) && rx.test(fs.readFileSync(f, 'utf8')));
  assert.deepStrictEqual(hits, [], 'remove the name from: ' + hits.join(', '));
});
