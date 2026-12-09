#!/usr/bin/env node
'use strict';
/* Takes screenshots of the main screens (desktop and phone, light and dark) for a visual review.  node tests/shots.js [outdir] */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createServer } = require('../server.js');
const D = require('../server/db');
const out = process.argv[2] || require('path').join(require('os').tmpdir(), 'resolve-shots');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const server = createServer({ dbPath: ':memory:', quiet: true, mailer: { send: async () => {} } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  server.db
    .prepare(
      "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('pm1','pm@example.org',?,'admin','live','Administrator',?)"
    )
    .run(D.hashPassword('administrator pass'), Date.now());
  server.db
    .prepare("UPDATE staff SET email='o1@example.org', pass=? WHERE id='o1'")
    .run(D.hashPassword('ombuds password one'));
  const browser = await chromium.launch();
  const shot = async (p, name, full = true) => {
    await p.waitForTimeout(250);
    await p.screenshot({ path: path.join(out, name + '.png'), fullPage: full });
  };
  for (const [dev, vp] of [
    ['desk', { width: 1280, height: 800 }],
    ['phone', { width: 390, height: 800 }],
  ]) {
    const scheme = process.env.SCHEME || 'light';
    const ctx = await browser.newContext({ viewport: vp, colorScheme: scheme, deviceScaleFactor: 1 }),
      p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    const n = s => `${dev}-${scheme}-${s}`;
    await p.goto(base + '#home');
    await p.waitForSelector('h1');
    await shot(p, n('01-home'));
    await p.goto(base + '#how');
    await p.waitForSelector('h1');
    await shot(p, n('02-how'));
    await p.goto(base + '#book');
    await p.waitForSelector('h1');
    await shot(p, n('03-doors'));
    await p.click('[data-act=door][data-d=narrow]');
    await p.waitForSelector('#q1');
    await shot(p, n('04-questions'));
    await p.selectOption('#q2', 'eu');
    await p.check('input[name=q3][value=np]');
    await p.click('[data-act=match]');
    await p.waitForSelector('.profile');
    await shot(p, n('05-people'));
    await p.click('[data-act=choose] >> nth=0');
    await p.waitForSelector('[data-act=conn]');
    await p.click('[data-act=conn][data-a=none]');
    await p.waitForSelector('.slot');
    await shot(p, n('06-times'));
    await p.click('.slot >> nth=0');
    await p.waitForSelector('text=Check and confirm');
    await shot(p, n('07-confirm'));
    await p.check('input[name=tr][value=no]');
    await p.click('[data-act=book]');
    await p.waitForURL(/#ticket\//);
    await p.waitForSelector('text=You are booked.');
    await shot(p, n('08-ticket'));
    await p.goto(base + '#signin');
    await p.waitForSelector('h1');
    await shot(p, n('09-signin'));
    await p.fill('#si-email', 'pm@example.org');
    await p.fill('#si-pw', 'administrator pass');
    await p.click('button[type=submit]');
    await p.waitForURL(/#admin/);
    await p.goto(base + '#admin');
    await p.waitForSelector('text=Ombuds onboarding');
    await shot(p, n('10-admin-review'));
    await p.click('#adt-panel');
    await shot(p, n('11-admin-panel'));
    await p.click('#adt-reports');
    await p.waitForSelector('text=Each person against their own limit');
    await shot(p, n('12-reports'));
    await p.click('#adt-invite');
    await p.fill('#iv-n', 'Test Person');
    await p.fill('#iv-e', 'tp' + dev + '@example.org');
    await p.click('button[type=submit]');
    await p.waitForSelector('#ivlink');
    const link = await p.inputValue('#ivlink');
    const w = await ctx.newPage();
    await w.goto(link);
    await w.waitForSelector('text=Welcome, Test');
    await shot(w, n('13-wizard'));
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log('screenshots in', out);
})().catch(e => {
  console.error(e);
  process.exit(2);
});
