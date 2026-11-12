#!/usr/bin/env node
'use strict';
/* Page-load measurement under throttled network and CPU, the way the specification's test 3 describes it
   ("loads in under two seconds on an old Android over 3G"). Real devices vary: treat this as a guide, not a certificate.
   The local server has no TLS, so each result is shown with the extra round trips a real HTTPS connection adds.
   Run: node tests/perf.js */
const { chromium } = require('playwright');
const { createServer } = require('../server.js');

const PROFILES = [
  { name: 'Good 3G / slow 4G (1.6 Mbps, 150 ms)', down: 1.6e6 / 8, up: 750e3 / 8, rtt: 150, cpu: 4 },
  { name: 'DevTools "Fast 3G" (1.6 Mbps, 562 ms)', down: 1.6e6 / 8, up: 750e3 / 8, rtt: 562.5, cpu: 4 },
  { name: 'Wi-Fi / fast 4G (no throttle)', down: -1, up: -1, rtt: 0, cpu: 1 },
];
(async () => {
  const server = createServer({ dbPath: ':memory:', quiet: true });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch();
  for (const p of PROFILES) {
    const runs = [];
    for (let i = 0; i < 3; i++) {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 800 },
        userAgent: 'Mozilla/5.0 (Linux; Android 9; Mobile) AppleWebKit/537.36 Chrome/110 Mobile Safari/537.36',
      });
      const page = await ctx.newPage(),
        cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: p.rtt,
        downloadThroughput: p.down,
        uploadThroughput: p.up,
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
      let bytes = 0,
        reqs = 0;
      cdp.on('Network.loadingFinished', e => {
        bytes += e.encodedDataLength;
        reqs++;
      });
      const t0 = Date.now();
      await page.goto(base + '#home', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1');
      const shown = Date.now() - t0;
      await page.waitForLoadState('load');
      const loaded = Date.now() - t0;
      runs.push({ shown, loaded, bytes, reqs });
      await ctx.close();
    }
    const med = k => runs.map(r => r[k]).sort((a, b) => a - b)[1];
    const tls = Math.round(2 * p.rtt);
    console.log(
      `${p.name}\n   first content ${med('shown')} ms (≈ ${med('shown') + tls} ms with HTTPS handshake) · fully loaded ${med('loaded')} ms · ${(med('bytes') / 1024).toFixed(0)} KB over the wire in ${med('reqs')} requests`
    );
  }
  await browser.close();
  server.close();
})().catch(e => {
  console.error(e);
  process.exit(2);
});
