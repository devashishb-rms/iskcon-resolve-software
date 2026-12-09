#!/usr/bin/env node
'use strict';
/* Browser tests for the working (live) version: real server, real SQLite (in memory), headless Chromium.
   Run: node tests/live.e2e.js */
const assert = require('assert');
const { chromium } = require('playwright');
const { createServer } = require('../server.js');
const D = require('../server/db');
/* Tests must not depend on the content the organisation puts in server/forms.json: they use an empty one (no spec surveys, no ended_as) unless a test supplies its own. */
const EMPTY_FORMS = (() => {
  const f = require('path').join(require('os').tmpdir(), 'resolve-empty-forms-' + process.pid + '.json');
  require('fs').writeFileSync(f, JSON.stringify({ endofcall: [], threeweek: [], ended_as: [] }));
  return f;
})();
function pngBuffer() {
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
  ]);
}

let passed = 0,
  failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  ✔ ' + name);
  } catch (e) {
    failed++;
    console.log(
      '  ✘ ' +
        name +
        '\n      ' +
        String((e && e.message) || e)
          .split('\n')
          .slice(0, 3)
          .join('\n      ')
    );
  }
}

(async () => {
  const sentMail = [];
  const server = createServer({
    dbPath: ':memory:',
    quiet: true,
    formsFile: EMPTY_FORMS,
    mailer: {
      send: async m => {
        sentMail.push(m);
      },
    },
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  server.db
    .prepare(
      "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('pm1','pm@example.org',?,'admin','live','Administrator',?)"
    )
    .run(D.hashPassword('administrator pass'), Date.now());
  const browser = await chromium.launch();
  const problems = [];
  const watch = p => {
    p.on('pageerror', e => problems.push('pageerror: ' + e.message));
    p.on('console', m => {
      if (m.type() === 'error') problems.push('console: ' + m.text());
    });
  };
  const newPage = async (w = 1100, h = 900) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    watch(p);
    return p;
  };

  let ticketUrl = '';
  const v = await newPage();
  await v.goto(base);
  await v.waitForSelector('h1');

  await test('live mode starts: no demo bar, no demo notes, nothing on the visitor pages calls anyone fake, fictional or a sample', async () => {
    assert.equal(await v.locator('#demobar').isVisible(), false);
    await v.goto(base + '#book');
    await v.click('[data-act=door][data-d=browse]');
    assert.ok((await v.locator('.profile').count()) >= 12);
    const all = (await v.locator('body').innerText()) + (await v.title());
    assert.ok(
      !/fictional|fake data|fake name|sample entr|prototype|\bsample\b/i.test(all),
      'visitor-facing text mentions sample/fake data: ' +
        (all.match(/.{20}(fictional|fake|sample|prototype).{20}/i) || [''])[0]
    );
  });

  await test('intake: the optional concern question only reorders people; nobody is hidden; skipping changes nothing', async () => {
    const m = await newPage();
    await m.goto(base + '#book');
    await m.click('[data-act=door][data-d=narrow]');
    await m.selectOption('#q1', 'en');
    await m.selectOption('#q2', 'eu');
    await m.check('input[name=q3][value=np]');
    await m.waitForSelector('text=Two optional questions');
    await m.click('[data-act=match]');
    await m.waitForSelector('.profile');
    const plain = await m.locator('.profile h3').allInnerTexts();
    assert.equal(await m.locator('.chip.ok:has-text("Has experience")').count(), 0);
    await m.click('[data-act=backToQ]');
    await m.check('input[name=q4][value="4"]');
    await m.check('input[name=q5][value=yes]'); // Financial and legal
    await m.click('[data-act=match]');
    await m.waitForSelector('text=Suggested for');
    const ranked = await m.locator('.profile h3').allInnerTexts();
    assert.deepEqual([...ranked].sort(), [...plain].sort(), 'same people, nobody hidden');
    assert.ok(
      (await m.locator('.chip.ok:has-text("Has experience with")').count()) >= 1,
      'a matching person is flagged'
    );
    assert.ok(/Kaviraja/.test(ranked[0]), 'the person with that experience comes first: ' + ranked[0]);
    assert.ok((await m.locator('text=Experience with').count()) >= 1, 'experience areas show on profiles');
    // answers are counted separately and never reach a booking row
    await m.evaluate(() => liveFlush());
    await m.waitForTimeout(300);
    const ks = server.db
      .prepare('SELECT k FROM counters')
      .all()
      .map(r => r.k);
    assert.ok(ks.includes('q_cat_4') && ks.includes('q_first_yes') && ks.includes('q_lang_en'));
    assert.equal(
      Object.keys(server.db.prepare('SELECT * FROM contacts LIMIT 1').get() || { m: 1 }).filter(k =>
        /cat|concern|first/.test(k)
      ).length,
      0
    );
  });

  await test('"Choose someone for me": the best fit with the soonest time is suggested, explained, and the visitor can still see everyone', async () => {
    const m = await newPage();
    await m.goto(base + '#book');
    await m.click('[data-act=door][data-d=narrow]');
    await m.selectOption('#q1', 'en');
    await m.selectOption('#q2', 'eu');
    await m.check('input[name=q3][value=np]');
    await m.check('input[name=q4][value="4"]');
    await m.click('[data-act=assign]');
    await m.waitForSelector('text=Suggested for you');
    assert.ok(
      (await m.locator('text=Do you know HG Kaviraja').count()) > 0,
      'the person with the named experience is chosen'
    );
    assert.ok((await m.locator('text=Financial and legal').count()) > 0, 'the reason is given');
    assert.equal(await m.evaluate(() => S.flow.matchNet), 0, 'still matched on the device, no request');
    await m.click('[data-act=seeFit]');
    await m.waitForSelector('.profile');
    assert.ok((await m.locator('.profile').count()) >= 5, 'everyone who fits is still available');
    // no named concern: the person with the earliest free time among those who fit
    await m.click('[data-act=backToQ]');
    await m.check('input[name=q4][value=""]');
    await m.click('[data-act=assign]');
    await m.waitForSelector('text=Suggested for you');
    const ok = await m.evaluate(() => {
      const f = S.flow,
        fit = OMBUDS.filter(o => o.langs.includes('en') && !o.exR.includes('eu'));
      const best = fit.map(o => [o, slotsFor(o)[0] || Infinity]).sort((a, b) => a[1] - b[1])[0][0];
      return best.id === f.ombudsId;
    });
    assert.ok(ok, 'the soonest-free fit is the one suggested');
    await m.click('[data-act=conn][data-a=none]');
    await m.waitForSelector('.slot'); // and the flow carries on as normal
  });

  await test('a visitor books a conversation and gets a real ticket with a video link', async () => {
    await v.click('[data-act=choose] >> nth=0');
    await v.click('[data-act=conn][data-a=none]');
    await v.click('.slot >> nth=0');
    await v.check('input[name=tr][value=no]');
    await v.click('[data-act=book]');
    await v.waitForURL(/#ticket\//);
    await v.waitForSelector('text=You are booked.');
    ticketUrl = v.url();
    const link = await v.locator('#meetlink').innerText();
    assert.match(link, /^https:\/\//);
    assert.ok(
      !(await v.locator('main').innerText()).includes('IP address'),
      'the ticket must not claim anything about IP addresses that the web server log contradicts'
    );
    assert.ok((await v.locator('text=contact-1').count()) > 0);
    assert.equal(await v.locator('input[name*=email], input[name*=phone], input[type=tel]').count(), 0);
  });

  await test('the ticket survives a reload and a brand-new browser; a wrong link says so', async () => {
    await v.reload();
    await v.waitForSelector('text=You are booked.');
    const o = await newPage();
    await o.goto(ticketUrl);
    await o.waitForSelector('text=You are booked.');
    const w = await newPage();
    await w.goto(base + '#ticket/' + '0'.repeat(32));
    await w.waitForSelector('text=We cannot find this ticket.');
  });

  await test('reschedule moves the booking in one step without losing it', async () => {
    await v.click('[data-act=reschedTicket]');
    await v.waitForSelector('text=Choose a new time');
    await v.click('.slot >> nth=2');
    await v.waitForSelector('text=moved to the new time');
    assert.ok((await v.locator('text=You are booked.').count()) > 0);
  });

  await test('cancelling releases the time', async () => {
    await v.click('[data-act=askCancel]');
    await v.click('[data-act=cancelTicket]');
    await v.waitForSelector('text=This booking was cancelled.');
    assert.equal(server.db.prepare("SELECT COUNT(*) n FROM contacts WHERE state='booked'").get().n, 0);
  });

  const toConfirm = async (p, root) => {
    await p.goto(root + '#book');
    await p.click('[data-act=door][data-d=browse]');
    await p.click('[data-act=choose] >> nth=0');
    await p.click('[data-act=conn][data-a=none]');
    await p.click('.slot >> nth=0');
    await p.waitForSelector('text=Check and confirm');
  };

  await test('optional email: the card is offered, a bad address is refused, a good one is masked on the ticket, emailed, and removable', async () => {
    const e = await newPage();
    await toConfirm(e, base);
    assert.ok((await e.locator('text=Want it by email too?').count()) > 0);
    assert.ok(
      (await e.locator('#d-cplain').count()) === 0 &&
        (await e.locator('input[data-model="flow.d.cplain"]').isChecked()),
      'plain subject line is on by default'
    );
    await e.check('input[name=tr][value=no]');
    await e.fill('#d-cemail', 'not-an-address');
    await e.click('[data-act=book]');
    await e.waitForSelector('text=does not look like an email');
    assert.equal(
      server.db.prepare("SELECT COUNT(*) n FROM contacts WHERE state='booked'").get().n,
      0,
      'nothing was booked'
    );
    await e.fill('#d-cname', 'Hari');
    await e.fill('#d-cemail', 'hari@example.org');
    await e.click('[data-act=book]');
    await e.waitForURL(/#ticket\//);
    await e.waitForSelector('text=You are booked.');
    assert.ok((await e.locator('text=h***@example.org').count()) > 0, 'masked address shown');
    assert.ok((await e.locator('text=Remove my email address').count()) > 0);
    for (let i = 0; i < 20 && !sentMail.length; i++) await e.waitForTimeout(100);
    assert.equal(sentMail.length, 1);
    assert.equal(sentMail[0].subject, 'Your appointment');
    assert.equal(sentMail[0].to, 'hari@example.org');
    assert.ok(sentMail[0].text.includes('/#ticket/'));
    await e.click('[data-act=removeEmail]');
    await e.waitForSelector('text=email address has been removed');
    assert.equal(await e.locator('text=Remove my email address').count(), 0);
    assert.equal(server.db.prepare('SELECT COUNT(*) n FROM contact_details').get().n, 0);
    assert.ok((await e.locator('text=You are booked.').count()) > 0, 'the booking itself is untouched');
  });

  await test('copy follows the specification: wording matches the mode, and How it works explains mediation and arbitration', async () => {
    const c = await newPage();
    await c.goto(base + '#home');
    assert.ok(
      (await c.locator('text=If you would rather we never knew who you were.').count()) > 0,
      'spec anonymity wording when optional email is on'
    );
    assert.ok((await c.locator('text=Any name will do.').count()) > 0);
    await c.goto(base + '#how');
    await c.waitForSelector('text=If a conversation is not enough');
    for (const t of [
      'Mediation',
      'Arbitration',
      'Something else entirely',
      'It suits almost nothing else.',
      'You agree in advance to accept what they decide.',
    ])
      assert.ok((await c.locator('text=' + t).count()) > 0, t);
    assert.ok(
      (await c.locator('text=and any email we send').count()) > 0,
      'the language FAQ mentions emails when they exist'
    );
    await c.goto(base + '#privacy');
    await c.waitForSelector('text=Web server log');
    assert.ok(
      (await c.locator('main').innerText()).includes('your IP address'),
      'the privacy page is honest that the web server keeps a standard access log'
    );
  });

  await test("the morning-after link (#again/<person>) lands on that person's times and carries nothing", async () => {
    const a = await newPage();
    await a.goto(base + '#again/o1');
    await a.waitForSelector('text=Choose a time with');
    assert.equal(await a.evaluate(() => location.hash), '#book');
    assert.ok((await a.locator('.slot').count()) > 0);
    const b = await newPage();
    await b.goto(base + '#again/nobody');
    await b.waitForSelector('text=not taking new bookings');
  });

  await test('with email switched off the card is not offered at all, and the wording stays true', async () => {
    const s2 = createServer({ dbPath: ':memory:', quiet: true });
    await new Promise(r => s2.listen(0, '127.0.0.1', r));
    const b2 = 'http://127.0.0.1:' + s2.address().port + '/',
      n = await newPage();
    await toConfirm(n, b2);
    assert.equal(await n.locator('#d-cemail').count(), 0);
    assert.ok((await n.locator('text=Nothing to type').count()) > 0);
    await n.goto(b2 + '#privacy');
    assert.ok(!/encrypted/i.test(await n.locator('main').innerText()));
    await n.goto(b2 + '#home');
    assert.ok((await n.locator('text=We never ask who you are.').count()) > 0, 'no-email wording when email is off');
    s2.close();
  });

  await test('the survey and the concern form work and refuse contact details', async () => {
    await v.goto(base + '#survey');
    await v.click('input[name=sv-q1][value=Yes]');
    await v.fill('#svc', 'email me at a@b.com');
    await v.click('[data-act=subSurvey]');
    await v.waitForSelector('text=looks like it contains an email');
    await v.fill('#svc', 'Thank you');
    await v.click('[data-act=subSurvey]');
    await v.waitForSelector('text=Thank you.');
    assert.equal(server.db.prepare('SELECT COUNT(*) n FROM survey').get().n, 1);
  });

  /* ---------- onboarding, end to end ---------- */
  const admin = await newPage();
  let inviteLink = '';
  await test('the Administrator signs in and creates an invitation', async () => {
    await admin.goto(base + '#signin');
    await admin.fill('#si-email', 'pm@example.org');
    await admin.fill('#si-pw', 'administrator pass');
    await admin.click('button[type=submit]');
    await admin.waitForURL(/#admin/);
    await admin.goto(base + '#admin');
    await admin.waitForSelector('text=Ombuds onboarding');
    const tabNames = (await admin.locator('[role=tab]').allInnerTexts()).map(t => t.replace(/\s*\(\d+\)$/, ''));
    assert.deepEqual(
      tabNames,
      ['The panel', 'Review', 'Interest', 'Invite', 'Coverage', 'Reports', 'Access', 'Activity', 'Options'],
      'tab order'
    );
    assert.equal(await admin.getAttribute('#adt-panel', 'aria-selected'), 'true', 'the admin page opens on The panel');
    await admin.click('#adt-invite');
    await admin.fill('#iv-n', 'Gopāla Dāsa');
    await admin.fill('#iv-e', 'gopal@example.org');
    await admin.check('input[name=send]');
    await admin.click('button[type=submit]');
    await admin.waitForSelector('#ivlink');
    inviteLink = await admin.inputValue('#ivlink');
    assert.match(inviteLink, /#join\/[\w-]{20,}/);
    await admin.waitForSelector('text=Emailed to gopal@example.org');
    const im = sentMail.find(m => m.subject === 'Your ISKCON Resolve ombuds profile');
    assert.ok(
      im && im.to === 'gopal@example.org' && im.text.includes(inviteLink.split('#')[1]),
      'the invitation was emailed with the same private link'
    );
  });

  await test('Serve as Ombuds: the whole journey is shown, anyone can offer to serve, and the Administrator invites from the list', async () => {
    const v = await newPage();
    await v.goto(base + '#serve');
    await v.waitForSelector('.journey');
    assert.equal(await v.locator('.journey > li').count(), 7);
    assert.ok(
      /Review and approval/.test(await v.locator('.journey').innerText()) &&
        /Your onboarding sitting/.test(await v.locator('.journey').innerText())
    );
    assert.ok(
      !/stand-in|not in the specification/i.test(await v.locator('main').innerText()),
      'no placeholder wording'
    );
    // the form refuses an incomplete offer, then accepts a complete one
    await v.click('[data-act=sendInterest]');
    await v.waitForSelector('text=Please give your name');
    await v.fill('#int-n', 'Sītā Devī');
    await v.fill('#int-e', 'sita@example.org');
    await v.click('[data-act=sendInterest]');
    await v.waitForSelector('text=Please choose at least one language');
    await v.check('input[data-act=intLang][value=en]');
    await v.check('input[data-act=intLang][value=hi]');
    await v.selectOption('#int-l', 'inN');
    await v.fill('#int-t', 'Ten years of mediation.');
    await v.click('[data-act=sendInterest]');
    await v.waitForSelector('text=Please tick the box');
    await v.check('[data-act=intConsent]');
    await v.click('[data-act=sendInterest]');
    await v.waitForSelector('text=Your message has reached the Administrator');
    // the Administrator sees it and invites from it
    await admin.goto(base + '#admin');
    await admin.waitForSelector('text=Ombuds onboarding');
    await admin.click('#adt-interest');
    await admin.waitForSelector('text=Sītā Devī');
    assert.ok(/Hindi/.test(await admin.locator('[role=tabpanel]').innerText()));
    await admin.click('[data-act=adInviteFrom]');
    await admin.waitForSelector('#iv-n');
    assert.equal(await admin.inputValue('#iv-n'), 'Sītā Devī');
    assert.equal(await admin.inputValue('#iv-e'), 'sita@example.org');
    await admin.click('button[type=submit]');
    await admin.waitForSelector('#ivlink');
    await admin.click('#adt-interest');
    await admin.waitForSelector('text=Nobody has offered to serve at the moment');
    // phone width: the journey and the form fit, with no sideways scrolling
    const ph = await newPage(390, 800);
    await ph.goto(base + '#serve');
    await ph.waitForSelector('.journey');
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  });

  await test('hostile text in names, biographies and offers is shown as plain text on every screen and never becomes markup', async () => {
    const evil = '<img src=x onerror="window.__pwned=1"><b>bold</b><script>window.__pwned=2</script>';
    const old = server.db.prepare("SELECT name, bio, city, temple, seva FROM staff WHERE id='o12'").get();
    server.db
      .prepare("UPDATE staff SET name=?, bio=?, city=?, temple=?, seva=? WHERE id='o12'")
      .run('Mal ' + evil, 'Bio ' + evil, 'City ' + evil, 'Temple ' + evil, 'Seva ' + evil);
    server.db
      .prepare('INSERT INTO interest(id,created,name,email,langs,loc,note) VALUES(?,?,?,?,?,?,?)')
      .run('ievil', Date.now(), evil, 'evil@example.org', '["en"]', 'inN', evil);
    const inspect = async (pg, label) => {
      const r = await pg.evaluate(() => ({
        img: document.querySelectorAll('img[src="x"]').length,
        bold: [...document.querySelectorAll('#app b')].filter(e => e.textContent === 'bold').length,
        script: [...document.querySelectorAll('#app script')].length,
        pwned: window.__pwned,
        lit: document.body.innerText.includes('<img src=x'),
      }));
      assert.equal(r.img + r.bold + r.script, 0, label + ': nothing was turned into page elements');
      assert.equal(r.pwned, undefined, label + ': nothing ran');
      return r;
    };
    try {
      const v = await newPage();
      await v.goto(base + '#book');
      await v.click('[data-act=door][data-d=browse]');
      await v.waitForSelector('.profile');
      await inspect(v, 'visitor panel');
      await admin.goto(base + '#admin');
      await admin.waitForSelector('text=Ombuds onboarding');
      await admin.click('#adt-panel');
      await admin.waitForSelector('text=Mal ');
      assert.ok((await inspect(admin, 'admin panel')).lit, 'the text itself is visible, as text');
      await admin.click('#adt-interest');
      await admin.waitForSelector('text=evil@example.org');
      assert.ok((await inspect(admin, 'admin interest list')).lit, 'the offer is visible, as text');
    } finally {
      server.db
        .prepare("UPDATE staff SET name=?, bio=?, city=?, temple=?, seva=? WHERE id='o12'")
        .run(old.name, old.bio, old.city, old.temple, old.seva);
      server.db.prepare("DELETE FROM interest WHERE id='ievil'").run();
    }
  });

  await test('Activity tab: the Administrator sees what administrators did, and nothing about visitors', async () => {
    await admin.goto(base + '#admin');
    await admin.waitForSelector('text=Ombuds onboarding');
    await admin.click('#adt-audit');
    await admin.waitForSelector('[role=tabpanel] table.kept');
    const txt = await admin.locator('[role=tabpanel]').innerText();
    assert.ok(/Signed in/.test(txt) && /Invited/.test(txt) && /Opened the panel/.test(txt));
    assert.ok(!/anonymous-user|contact-\d/.test(txt), 'no visitor identifiers');
  });

  await test('Change password is a dialog opened from the header after sign-in: never on the page itself, for administrators or anyone else', async () => {
    server.db
      .prepare(
        "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('pm7','pm7@example.org',?,'admin','live','Administrator Seven',?)"
      )
      .run(D.hashPassword('administrator seven pass'), Date.now());
    const a7 = await newPage();
    await a7.goto(base + '#signin');
    await a7.fill('#si-email', 'pm7@example.org');
    await a7.fill('#si-pw', 'administrator seven pass');
    await a7.click('button[type=submit]');
    await a7.waitForURL(/#admin/);
    await a7.waitForSelector('text=Ombuds onboarding');
    assert.equal(await a7.locator('#pw-cur').count(), 0, 'no password form on the admin page');
    for (const tab of ['review', 'interest', 'panel', 'invite', 'options']) {
      await a7.click('#adt-' + tab);
      assert.equal(await a7.locator('#pw-cur').count(), 0, 'not on the ' + tab + ' tab');
    }
    assert.equal(
      await a7.evaluate(() => location.hash),
      '#admin',
      'administrators stay on the admin page; #me sends them back to it'
    );
    await a7.goto(base + '#me');
    await a7.waitForURL(/#admin/);
    await a7.click('[data-act=openPw]');
    await a7.waitForSelector('#pw-cur');
    await a7.fill('#pw-cur', 'not the password');
    await a7.fill('#pw-new', 'a brand new passphrase');
    await a7.click('[role=dialog] button[type=submit]');
    await a7.waitForSelector('text=not right');
    await a7.fill('#pw-cur', 'administrator seven pass');
    await a7.fill('#pw-new', 'short');
    await a7.click('[role=dialog] button[type=submit]');
    await a7.waitForSelector('text=at least 10 characters');
    await a7.fill('#pw-cur', 'administrator seven pass');
    await a7.fill('#pw-new', 'a brand new passphrase');
    await a7.click('[role=dialog] button[type=submit]');
    await a7.waitForSelector('text=Password changed');
    await a7.click('[role=dialog] [data-act=closeModal]');
    assert.equal(await a7.locator('#pw-cur').count(), 0, 'closed again');
    const r = await a7.evaluate(
      async () =>
        (
          await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.7.7.7' },
            body: JSON.stringify({ email: 'pm7@example.org', password: 'a brand new passphrase' }),
          })
        ).status
    );
    assert.equal(r, 200, 'the new password works');
    // an ombuds sees no Account tab either, and has the same header button
    server.db
      .prepare(
        "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('ob7','ob7@example.org',?,'ombuds','live','Seven Ombuds',?)"
      )
      .run(D.hashPassword('seven ombuds password'), Date.now());
    const o = await newPage();
    await o.goto(base + '#signin');
    await o.fill('#si-email', 'ob7@example.org');
    await o.fill('#si-pw', 'seven ombuds password');
    await o.click('button[type=submit]');
    await o.waitForSelector('text=Welcome, Seven');
    assert.equal(await o.locator('#tab-acct').count(), 0, 'no Account tab');
    assert.equal(await o.locator('[data-act=openPw]').count(), 1);
  });

  await test('Options tab: the survey and mentor switches are listed; choices not built yet are shown but disabled', async () => {
    await admin.goto(base + '#admin');
    await admin.waitForSelector('text=Ombuds onboarding');
    await admin.click('#adt-options');
    await admin.waitForSelector('text=Survey after the conversation');
    assert.ok(await admin.locator('input[name=opt-survey_variant][value=ten]').isChecked());
    assert.ok(await admin.locator('input[name=opt-survey_variant][value=spec]').isDisabled());
    assert.ok(await admin.locator('input[name=opt-mentor_tiers][value=off]').isChecked());
    assert.ok(
      !(await admin.locator('input[name=opt-mentor_tiers][value=on]').isDisabled()),
      'the mentor and trainee tiers can be switched on'
    );
    assert.equal(
      await admin.locator('text=Not available yet').count(),
      1,
      'only the spec surveys wait (no questions in this test server)'
    );
    await admin.click('input[name=opt-survey_variant][value=ten]');
    await admin.waitForSelector('text=Saved. The change is live.');
  });

  await test('Reports tab: capacity, funnel and annual report render; the annual report publishes nothing below five', async () => {
    await admin.goto(base + '#admin');
    await admin.waitForSelector('text=Ombuds onboarding');
    await admin.click('#adt-reports');
    await admin.waitForSelector('text=Each person against their own limit');
    assert.ok((await admin.locator('text=conversations recorded this month').count()) > 0);
    await admin.click('[data-act=rpTab][data-w=funnel]');
    await admin.waitForSelector('text=Arrival to booking');
    await admin.click('[data-act=rpTab][data-w=annual]');
    await admin.waitForSelector('text=Nothing to publish for');
    assert.ok((await admin.locator('text=Nothing below five cases is published').count()) > 0);
  });

  const o = await newPage(390, 800);
  await test('the invited ombuds completes the wizard on a phone-sized screen and submits', async () => {
    await o.goto(inviteLink);
    await o.waitForSelector('text=Welcome, Gopāla');
    await o.setInputFiles('#photo-jn', { name: 'me.png', mimeType: 'image/png', buffer: pngBuffer() });
    await o.waitForSelector('text=Choose a different photograph');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=legal name is needed'); // incomplete: friendly message, not a crash
    await o.fill('#f-jn-legal', 'Gopal Menon');
    await o.check('input[data-f=g][value=m]');
    await o.selectOption('#f-jn-reg', 'inS');
    await o.selectOption('#f-jn-tz', 'UTC+5:30');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=could I help someone who is crying');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=fluent or native');
    await o.selectOption('#l-jn-ta', 'native');
    await o.selectOption('#l-jn-en', 'fluent');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=What you bring');
    await o.click('[data-k=skills][data-v="Active listening"]');
    await o.click('[data-k=expCats][data-v="1"]');
    await o.selectOption('#f-jn-yrs', '10–20');
    await o.selectOption('#f-jn-oyrs', '2–5');
    await o.selectOption('#f-jn-seva', 'Educator');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=Limits and introduction');
    await o.fill('#f-jn-bio', 'I taught for twenty years and now mostly listen. I will not hurry you.');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=Your usual week');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=open at least one window');
    await o.check('[data-act=avToggle][data-key="t:1"]');
    await o.check('[data-act=avToggle][data-key="t:3"]');
    await o.click('[data-act=jnNext]');
    await o.waitForSelector('text=Create your account');
    assert.ok((await o.locator('text=Held for the Administrator only').count()) > 0);
    await o.click('[data-act=jnSubmit]');
    await o.waitForSelector('text=Password');
    await o.waitForSelector('text=tick all three acknowledgements'); // password and acknowledgements missing -> messages
    await o.check('input[data-ack="0"]');
    await o.check('input[data-ack="1"]');
    await o.check('input[data-ack="2"]');
    await o.fill('#jn-pw', 'a long enough password');
    await o.click('[data-act=jnSubmit]');
    await o.waitForSelector('text=Waiting for approval');
    assert.equal(
      await o.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'no sideways scroll at 390px'
    );
  });

  await test('the visitor panel does not show them yet; the Administrator sees the review with the legal name', async () => {
    const before = await (await fetch(base + 'api/panel')).json();
    assert.ok(!before.ombuds.some(x => x.name === 'HG Gopāla Dāsa'));
    await admin.goto(base + '#admin');
    await admin.reload();
    await admin.waitForSelector('text=Ombuds onboarding');
    await admin.click('#adt-review'); // the panel opens first; submissions are on the Review tab
    await admin.waitForSelector('text=New ombuds, first submission');
    assert.ok((await admin.locator('text=Gopal Menon').count()) > 0);
    assert.ok(
      (await admin.locator('text=Photograph').count()) > 0 &&
        (await admin.locator('text=acknowledgements signed').count()) > 0,
      'the review shows the photograph and the signed acknowledgements'
    );
    await admin.click('[data-act=adApprove]');
    await admin.waitForSelector('text=It is live now.');
    const after = await (await fetch(base + 'api/panel')).json();
    const g = after.ombuds.find(x => x.name === 'HG Gopāla Dāsa');
    assert.ok(g && g.slots.length > 0);
    assert.ok(!JSON.stringify(g).includes('Menon'));
    assert.ok(g.photo > 0, 'the photograph reaches visitors once approved');
    assert.equal((await fetch(base + 'api/photo?id=' + g.id)).status, 200);
  });

  await test('the ombuds edits their profile (waits for approval) and schedule (applies at once), including one particular date', async () => {
    await o.goto(base + '#me');
    await o.waitForSelector('text=Welcome, HG Gopāla');
    await o.click('#tab-prof');
    await o.waitForSelector('text=Preview: what a visitor reads');
    await o.setInputFiles('#photo-pf', { name: 'new.png', mimeType: 'image/png', buffer: pngBuffer() });
    await o.waitForSelector('text=Photograph saved. Waiting for the Administrator');
    await o.fill('#f-pf-bio', 'A newer introduction, long enough to pass, and written in my own words.');
    await o.click('[data-act=pfSave]');
    await o.waitForSelector('text=Waiting for the Administrator').catch(async e => {
      throw new Error(
        e.message.split('\n')[0] +
          ' | bar: ' +
          (await o.locator('#pf-bar').innerText()) +
          ' | callout: ' +
          (await o.locator('.callout.bad').allInnerTexts()).join(' / ')
      );
    });
    await o.click('#tab-sched');
    await o.waitForSelector('text=Coming weeks').catch(async e => {
      const r = await o.evaluate(async () => {
        try {
          const x = await fetch('/api/me/availability', { credentials: 'same-origin' });
          return x.status + ' ' + (await x.text()).slice(0, 200);
        } catch (e) {
          return 'fetch threw ' + e.message;
        }
      });
      const r2 = await o.evaluate(async () => {
        try {
          const j = await api('/me/availability');
          const v = { tpl: deepCopy(j.tpl || {}), ovr: deepCopy(j.ovr || {}) };
          return 'manual ok ' + typeof deepCopy + ' LV.av=' + JSON.stringify(LV.av);
        } catch (e) {
          return 'manual threw: ' + e.message + ' | ' + typeof deepCopy;
        }
      });
      throw new Error('availability API says: ' + r + ' || ' + r2);
    });
    await o.click('[data-act=dayOff] >> nth=0');
    await o.waitForSelector('text=Day off');
    await o.click('[data-act=avSave]');
    await o.waitForSelector('text=Saved.');
    const row = server.db.prepare("SELECT ovr FROM staff WHERE email='gopal@example.org'").get();
    assert.ok(Object.keys(JSON.parse(row.ovr)).length === 1);
    const pub = await (await fetch(base + 'api/panel')).json();
    assert.ok(
      pub.ombuds.find(x => x.name === 'HG Gopāla Dāsa').bio.startsWith('I taught'),
      'visitors still see the approved text'
    );
  });

  await test('workspace banners: sign the acknowledgements, and confirm the exclusions for the year', async () => {
    server.db
      .prepare("UPDATE staff SET acks_at=NULL, excl_declared=? WHERE email='gopal@example.org'")
      .run(Date.now() - 400 * 86400e3);
    await o.goto(base + '#me');
    await o.reload();
    await o.waitForSelector('text=Please sign the three acknowledgements');
    await o.click('[data-act=wsSign]');
    await o.waitForSelector('text=tick all three');
    for (const i of [0, 1, 2]) await o.check(`input[data-ack="${i}"][data-ackcx="ws"]`);
    await o.click('[data-act=wsSign]');
    await o.waitForSelector('text=Please sign the three acknowledgements', { state: 'detached' });
    await o.waitForSelector('text=Time for your yearly confirmation');
    assert.ok((await o.locator('text=You speak with anyone').count()) > 0, 'the current exclusions are listed');
    await o.click('[data-act=wsDeclare]');
    await o.waitForSelector('text=Time for your yearly confirmation', { state: 'detached' });
    assert.ok(
      server.db.prepare("SELECT acks_at, excl_declared FROM staff WHERE email='gopal@example.org'").get().acks_at > 0
    );
  });

  await test('the new ombuds can be booked by a visitor, and sees the booking as numbers only', async () => {
    const g = (await (await fetch(base + 'api/panel')).json()).ombuds.find(x => x.name === 'HG Gopāla Dāsa');
    const b = await (
      await fetch(base + 'api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ombudsId: g.id,
          slot: g.slots[0],
          lang: 'en',
          region: 'inS',
          trainee: 'no',
          joining: 'me',
          connection: 'none',
          door: 'browse',
        }),
      })
    ).json();
    assert.ok(b.token);
    await o.click('#tab-conv');
    await o.reload();
    await o.waitForSelector('text=anonymous-user-');
    const txt = await o.locator('main').innerText();
    assert.ok(!/@|\+\d{6}/.test(txt));
  });

  await test('Records tab: report a conversation, link a returning visitor, close the matter with fixed choices only', async () => {
    const g = (await (await fetch(base + 'api/panel')).json()).ombuds.find(x => x.name === 'HG Gopāla Dāsa');
    const b2 = await (
      await fetch(base + 'api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.1.1.1' },
        body: JSON.stringify({
          ombudsId: g.id,
          slot: g.slots[1],
          lang: 'en',
          region: 'inS',
          trainee: 'no',
          joining: 'me',
          connection: 'none',
          door: 'narrow',
        }),
      })
    ).json();
    assert.ok(b2.token);
    const ms = server.db
      .prepare("SELECT m FROM contacts WHERE state='booked' AND ombuds_id=? ORDER BY m")
      .all(g.id)
      .map(r => r.m);
    ms.forEach((m, i) =>
      server.db.prepare('UPDATE contacts SET slot=? WHERE m=?').run(Date.now() - (3 + i) * 3600e3, m)
    ); // they have both happened
    await o.goto(base + '#me');
    await o.reload();
    await o.waitForSelector('text=Welcome, HG Gopāla');
    await o.click('#tab-rec');
    await o.waitForSelector('text=To record');
    assert.ok((await o.locator('[data-act=recOpen]').count()) >= 2, 'both conversations are waiting');
    assert.equal(await o.locator('input[type=text], textarea').count(), 0, 'no text box anywhere on the Records tab');
    await o.click('[data-act=recOpen] >> nth=0');
    await o.click('[data-act=recSave]');
    await o.waitForSelector('text=Please answer every question');
    await o.check('input[name="rf-took_place"][value="yes"]');
    for (const [k, v] of [
      ['duration_band', 'full 60'],
      ['terms_stated_early', 'yes'],
      ['options_set_out', 'yes'],
      ['camera_state', 'both on'],
      ['topic_mismatch', 'no'],
      ['gave_direct_contact', 'no'],
      ['wellbeing_flag', 'fine'],
    ])
      await o.check(`input[name="rf-${k}"][value="${v}"]`);
    await o.check('input[data-rfm=pointed_toward][value="time to think"]');
    await o.click('[data-act=recSave]');
    await o.waitForSelector('text=Recorded as conversation 1');
    await o.selectOption('select[data-link]', { index: 1 });
    await o.waitForSelector('text=Linked:');
    await o.click('[data-act=recOpen]');
    await o.check('input[name="rf-took_place"][value="no-show"]');
    await o.click('[data-act=recSave]');
    await o.waitForSelector('text=Recorded as conversation 2');
    await o.click('[data-act=recClose]');
    await o.click('[data-act=recDoClose]');
    await o.waitForSelector('text=Please choose at least one issue');
    await o.click('summary:has-text("1. Leadership and governance")');
    await o.check('input[data-cf=issues][value="0.1"]');
    await o.check('input[data-cf=handled][value="Coaching"]');
    await o.click('[data-act=recDoClose]');
    await o.waitForSelector('text=roughly how many hours');
    await o.selectOption('#cf-h', '2');
    await o.click('[data-act=recDoClose]');
    await o.waitForSelector('text=private notes have been destroyed');
    await o.check('input[data-cf=notes]');
    await o.click('[data-act=recDoClose]');
    await o.waitForSelector('text=is closed');
    const row = server.db.prepare('SELECT * FROM cases').get();
    assert.equal(row.conversations_held, 2);
    assert.equal(row.region_reporting, 'India');
    assert.equal(row.hours_spent, 2);
    assert.equal(row.risk_level, 'low');
    assert.ok(!JSON.stringify(row).match(/Gopal|Menon|@/), 'the case identifies nobody');
  });

  await test('annual report with data: figures of five or more are shown, smaller ones are marked "fewer than five", and the limits are stated', async () => {
    const year = new Date().getUTCFullYear(),
      now = Date.now();
    const ins = server.db.prepare(
      `INSERT INTO cases(case_number,ombuds_id,date_opened,date_closed,case_days,region_operational,region_reporting,language,heard_from,door,connection_answer,trainee_consent,camera_off,visitors_joining,visitors_count,visitor_category,issues,risk_level,conversations_held,hours_spent,handled_as,ended_as,impacts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    );
    for (let i = 0; i < 7; i++)
      ins.run(
        `${year}-Z${i}`,
        'o1',
        now,
        now,
        10,
        'inW',
        'India',
        'en',
        'A friend',
        'narrow',
        'none',
        'no',
        0,
        'me',
        1,
        'Congregation',
        JSON.stringify(['0.1']),
        i < 2 ? 'high' : 'low',
        1,
        1,
        JSON.stringify(['Coaching']),
        null,
        '[]'
      );
    await admin.goto(base + '#admin');
    await admin.waitForSelector('text=Ombuds onboarding');
    await admin.click('#adt-reports');
    await admin.click('[data-act=rpTab][data-w=annual]');
    await admin.waitForSelector('text=By issue category');
    await admin.waitForSelector('text=What this report can never say');
    const row = admin.locator('tr', { hasText: 'Leadership and governance' });
    assert.ok((await row.innerText()).includes('8'), 'the category with eight cases shows its number'); // 7 here plus the one matter closed in the Records test
    assert.ok((await admin.locator('text=fewer than five').count()) > 0, 'small figures are marked, not shown');
    assert.ok((await admin.locator('text=The limit of this report').count()) > 0);
    assert.ok(!(await admin.locator('main').innerText()).includes('ombuds_id'));
  });

  await test('the specification surveys: end-of-call and three-week pages come from the forms file, with the right wording and comment rules', async () => {
    const fs = require('fs'),
      os = require('os'),
      path = require('path'),
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forms-')),
      file = path.join(dir, 'forms.json');
    fs.writeFileSync(
      file,
      JSON.stringify({
        endofcall: [
          { k: 'e1', t: 'How did the conversation feel?', o: ['Calm', 'Tense'] },
          { k: 'e2', t: 'Did you feel heard?', o: ['Yes', 'Partly', 'No'] },
        ],
        threeweek: [{ k: 't1', t: 'Three weeks on, did it help?', o: ['Yes', 'A little', 'No'] }],
      })
    );
    const sx = createServer({ dbPath: ':memory:', quiet: true, formsFile: file });
    await new Promise(r => sx.listen(0, '127.0.0.1', r));
    sx.api.settings.set('survey_variant', 'spec');
    const bx = 'http://127.0.0.1:' + sx.address().port + '/',
      sp = await newPage();
    try {
      await sp.goto(bx + '#survey');
      await sp.waitForSelector('h1:has-text("How did it go?")');
      assert.ok((await sp.locator('text=How did the conversation feel?').count()) > 0);
      assert.equal(await sp.locator('textarea').count(), 0, 'no comment box after the call');
      await sp.check('input[name=sv-e1][value=Calm]');
      await sp.waitForSelector('text=1 of 2 answered');
      await sp.click('[data-act=subSurvey]');
      await sp.waitForSelector('h1:has-text("Thank you")');
      const row = sx.db.prepare("SELECT * FROM survey WHERE kind='endofcall'").get();
      assert.deepEqual(JSON.parse(row.a), { e1: 'Calm' });
      await sp.goto(bx + '#survey3');
      await sp.waitForSelector('h1:has-text("Three weeks on")');
      assert.ok((await sp.locator('textarea').count()) === 1, 'one optional comment at the end');
      await sp.check('input[name=sv-t1][value="A little"]');
      await sp.fill('#svc', 'It helped me think.');
      await sp.click('[data-act=subSurvey]');
      await sp.waitForSelector('h1:has-text("Thank you")');
      assert.equal(
        sx.db.prepare("SELECT comment FROM survey WHERE kind='threeweek'").get().comment,
        'It helped me think.'
      );
    } finally {
      sx.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  await test('tiers: access review, mentor and trainee end to end, a mentor who sees counts only, promotion, and the offboarding checklist', async () => {
    const sx = createServer({ dbPath: ':memory:', quiet: true, formsFile: EMPTY_FORMS });
    await new Promise(r => sx.listen(0, '127.0.0.1', r));
    sx.api.settings.set('mentor_tiers', 'on');
    sx.db
      .prepare(
        "INSERT INTO staff(id,email,pass,role,status,name,created) VALUES('pm9','pm9@example.org',?,'admin','live','Administrator',?)"
      )
      .run(D.hashPassword('administrator pass'), Date.now());
    sx.db
      .prepare("UPDATE staff SET email='o1@example.org', pass=? WHERE id='o1'")
      .run(D.hashPassword('mentor pass phrase'));
    const bx = 'http://127.0.0.1:' + sx.address().port + '/',
      pa = await newPage();
    pa.on('dialog', d => d.accept());
    const signIn = async (pg, email, pw) => {
      await pg.goto(bx + '#signin');
      await pg.fill('#si-email', email);
      await pg.fill('#si-pw', pw);
      await pg.click('button[type=submit]');
      await pg.waitForURL(/#(me|admin)/);
      await pg.locator('text=Welcome').or(pg.locator('text=Ombuds onboarding')).first().waitFor();
    };
    try {
      await signIn(pa, 'pm9@example.org', 'administrator pass');
      await pa.goto(bx + '#admin');
      await pa.waitForSelector('text=Ombuds onboarding');
      // who can see what, and the quarterly review
      await pa.click('#adt-access');
      await pa.waitForSelector('text=Who can see what');
      assert.ok(
        (await pa.locator('td:has-text("Mentor")').count()) > 0 &&
          (await pa.locator('td:has-text("Trainee")').count()) > 0,
        'all five tiers are described when the tiers are on'
      );
      for (const i of await pa.locator('input[data-review]').evaluateAll(els => els.map((_, i) => i)))
        await pa.check(`input[data-review="${i}"]`);
      await pa.click('[data-act=acSave]');
      await pa.waitForSelector('text=Recorded: every item confirmed');
      await pa.waitForSelector('text=Earlier reviews');
      // make a mentor, invite a trainee
      await pa.click('#adt-panel');
      await pa.waitForSelector('th:has-text("Tier")');
      await pa.click('[data-act=adMentorFlag][data-id=o1]');
      await pa.waitForSelector('text=They are now a mentor');
      await pa.click('#adt-invite');
      await pa.check('input[name=role][value=trainee]');
      await pa.fill('#iv-n', 'Tara Test');
      await pa.fill('#iv-e', 'tara@example.org');
      await pa.click('button[type=submit]');
      await pa.waitForSelector('#ivlink');
      const link = await pa.inputValue('#ivlink'),
        tok = link.split('#join/')[1];
      // the trainee's wizard has no availability step
      const w = await newPage();
      await w.goto(link);
      await w.waitForSelector('text=Welcome, Tara');
      assert.equal(await w.locator('.stepsbar li').count(), 5);
      assert.ok(!(await w.locator('.stepsbar').innerText()).includes('When you are free'));
      const form = {
        name: 'Tara Test',
        legal: 'Tara Tester',
        g: 'f',
        speaks: 'anyone',
        reg: 'inS',
        city: '',
        temple: '',
        tz: 'UTC+5:30',
        lvl: { en: 'fluent' },
        skills: ['Active listening'],
        domains: [],
        yrs: '<5',
        oyrs: 'none',
        expCats: [],
        seva: 'Educator',
        shown: { seva: false, temple: false, city: false },
        exR: [],
        exT: [],
        bio: 'I am new to this work and I am here to learn from people who are not.',
      };
      const sub = await fetch(bx + 'api/join/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: tok,
          form,
          avail: { tpl: {}, ovr: {}, limit: 3 },
          password: 'a trainee passphrase',
          acks: [true, true, true],
        }),
      });
      assert.equal(sub.status, 200);
      // approval needs a mentor
      await pa.goto(bx + '#admin');
      await pa.reload();
      await pa.waitForSelector('text=Ombuds onboarding');
      await pa.click('#adt-review');
      await pa.waitForSelector('text=Tara Test');
      await pa.waitForSelector('select[data-tier=mentor]');
      await pa.click('[data-act=adApprove]');
      await pa.waitForTimeout(600);
      assert.equal(
        sx.db.prepare("SELECT status FROM staff WHERE email='tara@example.org'").get().status,
        'pending',
        'not approved without a mentor'
      );
      await pa.selectOption('select[data-tier=mentor]', 'o1');
      await pa.waitForSelector('text=Mentor assigned');
      await pa.waitForSelector('[data-act=adApprove]');
      await pa.click('[data-act=adApprove]');
      await pa.waitForSelector('text=It is live now');
      // the trainee's workspace: training, no bookings or records
      const tp = await newPage();
      await signIn(tp, 'tara@example.org', 'a trainee passphrase');
      assert.ok(
        (await tp.locator('#tab-train').count()) === 1 &&
          (await tp.locator('#tab-rec').count()) === 0 &&
          (await tp.locator('#tab-conv').count()) === 0,
        'a trainee has no Conversations or Records'
      );
      assert.ok((await tp.locator('text=HG Mahādeva Dāsa').count()) > 0, 'the trainee sees who their mentor is');
      // the mentor sees counts and flags only
      const tid = sx.db.prepare("SELECT id FROM staff WHERE email='tara@example.org'").get().id,
        wk = new Date().setUTCHours(0, 0, 0, 0);
      const ic = sx.db.prepare(
        "INSERT INTO conversations(case_number,seq,ombuds_id,week,took_place,mentor_consulted,wellbeing_flag) VALUES('2026-8001',?,?,?,'yes',?,?)"
      );
      ic.run(1, tid, wk, null, 'fine');
      ic.run(2, tid, wk, null, 'heavy');
      ic.run(3, tid, wk, 'not yet', 'fine');
      const mp = await newPage();
      await signIn(mp, 'o1@example.org', 'mentor pass phrase');
      await mp.click('#tab-ment');
      await mp.waitForSelector('text=Your mentees');
      const row = mp.locator('tr', { hasText: 'Tara Test' });
      await row.waitFor();
      const txt = (await row.innerText()).replace(/\s+/g, ' ');
      assert.ok(
        /3\s+3\s+1\s+1/.test(txt),
        'counts: conversations, this month, reached a third, mentor not yet consulted: ' + txt
      );
      assert.ok(/1 heavy/.test(txt));
      assert.ok(!/2026-8001/.test(await mp.locator('main').innerText()), 'no case number anywhere in the mentor view');
      // promotion
      await pa.click('#adt-panel');
      await pa.waitForSelector('[data-act=adPromote]');
      await pa.click('[data-act=adPromote]');
      await pa.waitForSelector('text=Promoted to ombuds');
      assert.equal(sx.db.prepare('SELECT role FROM staff WHERE id=?').get(tid).role, 'ombuds');
      // offboarding: a checklist that is enforced
      await pa.click('[data-act=adOffboard][data-id=o12]');
      await pa.waitForSelector('#offcard');
      await pa.click('[data-act=adOffDo]');
      await pa.waitForSelector('text=confirm every step');
      await pa.check('input[data-off=notes]');
      await pa.check('input[data-off=restated]');
      await pa.click('[data-act=adOffDo]');
      await pa.waitForSelector('text=has been offboarded');
      assert.equal(sx.db.prepare("SELECT status FROM staff WHERE id='o12'").get().status, 'closed');
    } finally {
      sx.close();
    }
  });

  await test('sign out, wrong password message, and the sign-in page offers no Google button until it is configured', async () => {
    const s = await newPage();
    await s.goto(base + '#signin');
    await s.fill('#si-email', 'pm@example.org');
    await s.fill('#si-pw', 'wrong wrong wrong');
    await s.click('button[type=submit]');
    await s.waitForSelector('text=do not match');
    assert.equal(await s.locator('text=Continue with Google').count(), 0);
  });

  await test('no console errors, page errors or CSP violations in the whole session', async () => {
    const real = problems.filter(p => !/status of (400|401|403|404|409)/.test(p)); // expected HTTP errors from the negative tests show up as resource errors
    assert.deepEqual(real, []);
  });

  if (problems.length) console.log('PROBLEMS:', JSON.stringify(problems.slice(0, 6)));
  await browser.close();
  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
