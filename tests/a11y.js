#!/usr/bin/env node
'use strict';
/* Automated accessibility scan (WCAG 2.2 AA rules via axe-core) of the main screens, light and dark.
   Run: node tests/a11y.js          Exit code 1 if any violation is found. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createServer } = require('../server.js');
const D = require('../server/db');

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

(async () => {
  const server = createServer({ dbPath: ':memory:', quiet: true, mailer: { send: async () => { } } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  server.db.prepare("INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('pm1','pm@example.org',?,'pm','live','Project Manager',?)").run(D.hashPassword('project manager pass'), Date.now());
  const browser = await chromium.launch();
  let total = 0; const seen = new Map(); const errors = [];

  async function scan(label, page) {
    await page.evaluate(AXE);
    const r = await page.evaluate(async tags => await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }), TAGS);
    for (const v of r.violations) {
      total += v.nodes.length;
      const k = v.id; if (!seen.has(k)) seen.set(k, { help: v.help, impact: v.impact, where: [] });
      seen.get(k).where.push(label + ' (' + v.nodes.length + '): ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | '));
    }
    console.log((r.violations.length ? '  ✘ ' : '  ✔ ') + label + (r.violations.length ? '  ' + r.violations.map(v => v.id + ' ×' + v.nodes.length).join(', ') : ''));
  }

  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, colorScheme: scheme });
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push('pageerror: ' + e.message));
    const tag = s => `${s} [${scheme}]`;
    for (const h of ['home', 'how', 'think', 'serve', 'contact', 'urgent', 'privacy', 'stories', 'signin']) { await p.goto(base + '#' + h); await p.waitForSelector('h1'); await scan(tag('#' + h), p); }
    // the booking flow
    await p.goto(base + '#book'); await p.waitForSelector('h1'); await scan(tag('book: doors'), p);
    await p.click('[data-act=door][data-d=narrow]'); await p.waitForSelector('#q1'); await scan(tag('book: questions'), p);
    await p.selectOption('#q2', 'eu'); await p.check('input[name=q3][value=np]'); await p.click('[data-act=match]'); await p.waitForSelector('.profile'); await scan(tag('book: people'), p);
    await p.click('[data-act=choose] >> nth=0'); await p.waitForSelector('[data-act=conn]'); await scan(tag('book: connection check'), p);
    await p.click('[data-act=conn][data-a=none]'); await p.waitForSelector('.slot'); await scan(tag('book: times'), p);
    await p.click('.slot >> nth=0'); await p.waitForSelector('text=Check and confirm'); await scan(tag('book: confirm'), p);
    await p.check('input[name=tr][value=no]'); await p.click('[data-act=book]'); await p.waitForURL(/#ticket\//); await p.waitForSelector('text=You are booked.'); await scan(tag('ticket'), p);
    await p.goto(base + '#survey'); await p.waitForSelector('h1'); await scan(tag('survey'), p);
    // staff
    await p.goto(base + '#signin'); await p.fill('#si-email', 'pm@example.org'); await p.fill('#si-pw', 'project manager pass'); await p.click('button[type=submit]'); await p.waitForURL(/#me/);
    await p.goto(base + '#admin'); await p.waitForSelector('text=Ombuds onboarding'); await scan(tag('admin: review'), p);
    for (const t of ['panel', 'cover', 'invite', 'options']) { await p.click('#adt-' + t); await p.waitForTimeout(150); await scan(tag('admin: ' + t), p); }
    // the invitation wizard
    await p.click('#adt-invite'); await p.fill('#iv-n', 'Test Person'); await p.fill('#iv-e', 'tp' + scheme + '@example.org'); await p.click('button[type=submit]'); await p.waitForSelector('#ivlink');
    const link = await p.inputValue('#ivlink'); const w = await ctx.newPage(); await w.goto(link); await w.waitForSelector('text=Welcome, Test');
    await scan(tag('wizard: step 1'), w); await ctx.close();
  }
  await browser.close(); server.close();
  if (errors.length) { console.log('\nScript errors:'); [...new Set(errors)].forEach(e => console.log('  ' + e)); total += errors.length; }
  console.log('\n' + (total ? total + ' violation(s) in ' + seen.size + ' rule(s):' : 'No violations.'));
  for (const [id, v] of seen) { console.log('\n• ' + id + ' [' + v.impact + '] ' + v.help); [...new Set(v.where)].slice(0, 6).forEach(w => console.log('    ' + w)); }
  process.exit(total ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
