#!/usr/bin/env node
'use strict';
/* Records the rendered visitor pages (HTML) of a checkout, to prove a refactor left the English output byte-identical.
   node tests/copy-snapshot.js <checkout-dir> <out.json> [lang]      then:  node tests/copy-snapshot.js --diff a.json b.json  */
const fs = require('fs'),
  path = require('path');
if (process.argv[2] === '--diff') {
  const a = JSON.parse(fs.readFileSync(process.argv[3])),
    b = JSON.parse(fs.readFileSync(process.argv[4]));
  let bad = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (a[k] !== b[k]) {
      bad++;
      const x = String(a[k]),
        y = String(b[k]);
      let i = 0;
      while (x[i] === y[i]) i++;
      console.log(
        'DIFF',
        k,
        '\n  was:',
        JSON.stringify(x.slice(Math.max(0, i - 40), i + 80)),
        '\n  now:',
        JSON.stringify(y.slice(Math.max(0, i - 40), i + 80))
      );
    }
  console.log(bad ? bad + ' page(s) differ' : 'identical (' + Object.keys(a).length + ' pages)');
  process.exit(bad ? 1 : 0);
}
const root = path.resolve(process.argv[2]),
  out = process.argv[3],
  lang = process.argv[4] || 'en';
const { chromium } = require(path.join(__dirname, '..', 'node_modules', 'playwright'));
const { createServer } = require(path.join(root, 'server.js'));
const EMPTY = path.join(require('os').tmpdir(), 'snap-forms-' + process.pid + '.json');
fs.writeFileSync(EMPTY, JSON.stringify({ endofcall: [], threeweek: [], ended_as: [] }));
(async () => {
  {
    let z = 11;
    Math.random = () => (z = (z * 16807) % 2147483647) / 2147483647;
  } // the server's own rotation: make it repeatable
  const server = createServer({ dbPath: ':memory:', quiet: true, formsFile: EMPTY, mailer: { send: async () => {} } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(),
    snap = {};
  const mk = async () => {
    const c = await browser.newContext({ viewport: { width: 1100, height: 900 }, timezoneId: 'UTC' });
    await c.addInitScript(l => {
      const dn = Date.now.bind(Date);
      Date.now = () => {
        const r = dn();
        return r - (r & 0xffff) + 4660;
      };
      let s = 7;
      Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      try {
        localStorage.setItem('lang', l);
      } catch (e) {}
    }, lang);
    const p = await c.newPage();
    p.setDefaultTimeout(6000);
    return p;
  };
  const grab = async (p, name) => {
    await p.waitForTimeout(60);
    snap[name] = await p.evaluate(() =>
      (document.querySelector('#app') || document.body).innerHTML
        .replace(/\s+id="tk[^"]*"/g, '')
        .replace(/#ticket\/[A-Za-z0-9_-]+/g, '#ticket/X')
        .replace(/127\.0\.0\.1:\d+/g, 'HOST')
        .replace(/value="[A-Za-z0-9_-]{20,}"/g, 'value="X"')
        .replace(/data-t="[0-9a-f]{16,}"/g, 'data-t="X"')
    );
  };
  const setLang = async p => {
    if (lang !== 'en') {
      await p.evaluate(l => {
        const s = document.getElementById('langsel');
        if (s) {
          s.value = l;
          s.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, lang);
    }
  };
  const tryClick = async (p, sel, i = 0) => {
    try {
      await p.locator(sel).nth(i).click({ timeout: 2500 });
      return true;
    } catch (e) {
      return false;
    }
  };
  for (const demo of ['', '?demo']) {
    const p = await mk();
    for (const r of ['home', 'how', 'serve', 'contact', 'urgent', 'stories', 'privacy', 'think', 'survey', 'book']) {
      await p.goto(base + demo + '#' + r);
      await p.waitForSelector('h1');
      await setLang(p);
      await grab(p, `${demo || 'live'} #${r}`);
    }
    await p.goto(base + demo + '#think');
    await p.waitForSelector('h1');
    for (let i = 0; i < 7; i++) {
      if (!(await tryClick(p, '[data-act=pathPick]'))) break;
      await grab(p, `${demo || 'live'} think step ${i}`);
    }
    await p.close();
  }
  const p = await mk();
  await p.goto(base + '#book');
  await p.waitForSelector('h1');
  await setLang(p);
  await tryClick(p, '[data-act=door][data-d=narrow]');
  await grab(p, 'q');
  await tryClick(p, '[data-act=match]');
  await grab(p, 'q error');
  await p.selectOption('#q1', 'en');
  await p.selectOption('#q2', 'eu');
  await p.check('input[name=q3][value=np]');
  await grab(p, 'q filled');
  await tryClick(p, '[data-act=assign]');
  await grab(p, 'assigned');
  await tryClick(p, '[data-act=seeFit]');
  await grab(p, 'pick');
  await tryClick(p, '[data-act=backToQ]');
  await tryClick(p, '[data-act=match]');
  await grab(p, 'matched');
  await tryClick(p, '[data-act=choose]');
  await grab(p, 'connection');
  await tryClick(p, '[data-act=conn][data-a=none]');
  await grab(p, 'time');
  await tryClick(p, '.slot');
  await grab(p, 'confirm');
  await tryClick(p, '[data-act=book]');
  await grab(p, 'confirm errors');
  await p.check('input[name=tr][value=no]').catch(() => {});
  await tryClick(p, '[data-act=book]');
  await p.waitForTimeout(500);
  const tkHash = await p.evaluate(() => location.hash);
  await grab(p, 'ticket');
  await tryClick(p, '[data-act=askCancel]');
  await grab(p, 'ticket cancel?');
  await tryClick(p, '[data-act=keepTicket]');
  await tryClick(p, '[data-act=reschedTicket]');
  await grab(p, 'resched');
  await tryClick(p, '.slot');
  await p.waitForTimeout(300);
  await grab(p, 'moved');
  await p.goto(base + tkHash);
  await p.waitForTimeout(300);
  await tryClick(p, '[data-act=askCancel]');
  await tryClick(p, '[data-act=cancelTicket]');
  await p.waitForTimeout(300);
  await grab(p, 'cancelled');
  await p.goto(base + '#survey');
  await p.waitForSelector('h1');
  await tryClick(p, '[data-act=subSurvey]');
  await grab(p, 'survey error');
  await p.goto(base + '#ticket/nonexistent-ticket-token');
  await grab(p, 'ticket missing');
  fs.writeFileSync(out, JSON.stringify(snap, null, 1));
  await browser.close();
  server.close();
  console.log('wrote', out, Object.keys(snap).length, 'pages');
  process.exit(0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
