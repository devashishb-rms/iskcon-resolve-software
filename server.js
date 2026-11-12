#!/usr/bin/env node
'use strict';
/* ISKCON Resolve server.
   - createServer()                 static files only, no API (the original prototype; used by the demo tests)
   - createServer({ dbPath })       static files + JSON API on SQLite (the working version)
   Usage:  DB_PATH=./data/resolve.db node server.js     (PORT=8080 HOST=0.0.0.0 by default) */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};
const csp = connect =>
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${connect}; frame-ancestors 'none'; base-uri 'self'; form-action 'none'`;
const headersFor = live => ({
  'Content-Security-Policy': csp(live ? "'self'" : "'none'"),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});
const LIVE_META = '<meta name="resolve-live" content="1">';
const zlib = require('zlib');
const { newId, line } = require('./server/log');
const gzCache = new Map(); // compressed copy of each text file, rebuilt when the file changes
/* Live mode only: the page's separate scripts are combined into one file, served at /app.js?v=<hash>, and marked cacheable for a year
   (the hash changes whenever any file changes). That turns about 14 requests into 3 on a first visit and none for the scripts on a repeat visit.
   No build step: it is computed from the files as they are, and plain static mode is untouched. */
const crypto = require('crypto');
let bundleCache = null;
function liveBundle() {
  const indexFile = path.join(ROOT, 'index.html'),
    srcs = [];
  const html = fs.readFileSync(indexFile, 'utf8');
  const DEMO_ONLY = new Set(['js/staff.js', 'js/ombuds.js']); // the "Behind the scenes" console and the phone demo: not used when the service is live
  html.replace(/<script src="(js\/[\w.-]+\.js)"><\/script>/g, (m, s) => {
    if (!DEMO_ONLY.has(s)) srcs.push(s);
    return m;
  });
  const stamps = [indexFile, ...srcs.map(s => path.join(ROOT, s)), path.join(ROOT, 'css', 'styles.css')]
    .map(f => fs.statSync(f).mtimeMs)
    .join(',');
  if (bundleCache && bundleCache.stamps === stamps) return bundleCache;
  const js = Buffer.from(srcs.map(s => fs.readFileSync(path.join(ROOT, s), 'utf8')).join('\n;\n'));
  const jsHash = crypto.createHash('sha1').update(js).digest('hex').slice(0, 10);
  const css = fs.readFileSync(path.join(ROOT, 'css', 'styles.css')),
    cssHash = crypto.createHash('sha1').update(css).digest('hex').slice(0, 10);
  let first = true;
  const page = html
    .replace(/<script src="js\/[\w.-]+\.js"><\/script>\n?/g, () => {
      if (!first) return '';
      first = false;
      return `<script src="app.js?v=${jsHash}"></script>\n`;
    })
    .replace(
      '<link rel="stylesheet" href="css/styles.css">',
      `<link rel="stylesheet" href="css/styles.css?v=${cssHash}">`
    )
    .replace('<head>', '<head>' + LIVE_META)
    // the live page never contains the demo's own furniture, so nothing of it can flash before the scripts run
    .replace('<div id="demobar">', '<div id="demobar" hidden style="display:none">')
    .replace(/<span class="tag">[^<]*<\/span>/, '')
    .replace(/<button class="reset"[^>]*>[^<]*<\/button>/, '')
    .replace('<button id="inspbtn"', '<button id="inspbtn" hidden style="display:none"')
    .replace('<aside id="insp" hidden', '<aside id="insp" hidden style="display:none"')
    .replace(/<title>[^<]*<\/title>/, '<title>ISKCON Resolve</title>')
    .replace(
      /<meta name="description" content="[^"]*">/,
      '<meta name="description" content="Free, confidential conversations by video with a trained, neutral ombuds, in several languages.">'
    )
    .replace(
      /<noscript>[\s\S]*?<\/noscript>/,
      '<noscript><p style="padding:2rem;font:18px system-ui">ISKCON Resolve needs JavaScript to run in this browser.</p></noscript>'
    );
  return (bundleCache = { stamps, js, page: Buffer.from(page), jsHash });
}
const compressible = type => /^(text\/|application\/(javascript|json)|image\/svg)/.test(type);

function createServer(opts = {}) {
  const live = !!opts.dbPath;
  const HEADERS = headersFor(live);
  let api = null,
    db = null;
  if (live) {
    const D = require('./server/db');
    db = D.open(opts.dbPath);
    const seeded = D.seedSamples(db);
    if (seeded && !opts.quiet)
      console.log(`First run: added ${seeded} sample ombuds (no logins). Pause them as real ombuds join.`);
    api = require('./server/api').createApi(db, opts);
    api.purge();
  }

  const server = http.createServer(async (req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch (e) {
      res.writeHead(400);
      return res.end('Bad request');
    }

    if (live && pathname.startsWith('/api/')) {
      const rid = newId(),
        t0 = Date.now();
      res.setHeader('X-Request-Id', rid);
      if (!opts.quiet)
        res.on('finish', () =>
          line('req', { rid, m: req.method, p: pathname, s: res.statusCode, ms: Date.now() - t0 })
        );
      const secure = (req.headers['x-forwarded-proto'] || '') === 'https' || !!req.socket.encrypted;
      const trustProxy =
        req.socket.remoteAddress === '127.0.0.1' ||
        req.socket.remoteAddress === '::1' ||
        req.socket.remoteAddress === '::ffff:127.0.0.1';
      const ip =
        (trustProxy &&
          String(req.headers['x-forwarded-for'] || '')
            .split(',')[0]
            .trim()) ||
        req.socket.remoteAddress ||
        '?';
      const cookies = [];
      const ctx = { ip, secure, setCookie: c => cookies.push(c) };
      const base = { ...HEADERS, 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };
      try {
        const out = await api.handle(req, res, ctx);
        if (out && out.__binary) {
          const bn = out.__binary;
          res.writeHead(200, {
            ...HEADERS,
            'Content-Type': bn.mime,
            'Content-Length': bn.data.length,
            'Cache-Control': bn.cache || 'private, no-store',
            ...(cookies.length ? { 'Set-Cookie': cookies } : {}),
          });
          return res.end(bn.data);
        }
        if (out && out.__redirect) {
          res.writeHead(302, {
            ...HEADERS,
            'Cache-Control': 'no-store',
            Location: out.__redirect,
            ...(cookies.length ? { 'Set-Cookie': cookies } : {}),
          });
          return res.end();
        }
        res.writeHead(200, cookies.length ? { ...base, 'Set-Cookie': cookies } : base);
        return res.end(JSON.stringify(out));
      } catch (e) {
        const status = e.status || 500;
        if (status === 500) console.error('[api]', req.method, pathname, (e && e.stack) || e);
        res.writeHead(status, base);
        return res.end(
          JSON.stringify({
            error: status === 500 ? 'Something went wrong on our side. Please try again.' : e.message,
            code: e.code || undefined,
            problems: e.problems || undefined,
          })
        );
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end('Method not allowed');
    }
    let rel = pathname;
    if (live && rel === '/app.js') {
      const b = liveBundle(),
        enc = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      let body = b.js,
        h = {};
      if (enc) {
        let g = gzCache.get('app:' + b.jsHash);
        if (!g) {
          g = zlib.gzipSync(b.js, { level: 9 });
          gzCache.set('app:' + b.jsHash, g);
        }
        body = g;
        h = { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' };
      }
      res.writeHead(200, {
        'Content-Type': TYPES['.js'],
        'Content-Length': body.length,
        'Cache-Control': 'public, max-age=31536000, immutable',
        ...h,
        ...HEADERS,
      });
      return req.method === 'HEAD' ? res.end() : res.end(body);
    }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...HEADERS });
        return res.end('Not found');
      }
      const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
      const wantsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && compressible(type) && st.size > 600;
      const send = (buf, gzKey) => {
        let body = buf,
          enc = {};
        if (wantsGzip) {
          let g = gzKey && gzCache.get(gzKey);
          if (!g) {
            g = zlib.gzipSync(buf, { level: 9 });
            if (gzKey) gzCache.set(gzKey, g);
          }
          body = g;
          enc = { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' };
        }
        res.writeHead(200, {
          'Content-Type': type,
          'Content-Length': body.length,
          'Cache-Control': /[?&]v=/.test(req.url) ? 'public, max-age=31536000, immutable' : 'no-cache',
          ...enc,
          ...HEADERS,
        });
        return req.method === 'HEAD' ? res.end() : res.end(body);
      };
      if (live && path.basename(file) === 'index.html') {
        // tell the page it is being served with an API behind it
        // the public settings ride along in the page itself, so the first screen needs no extra round trip
        const b = liveBundle(),
          cfg = JSON.stringify(api.publicConfig());
        return send(
          Buffer.from(b.page.toString('utf8').replace('<head>', `<head><meta name="resolve-config" content='${cfg}'>`)),
          null
        );
      }
      if (wantsGzip) return send(fs.readFileSync(file), file + ':' + st.mtimeMs);
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': 'no-cache', ...HEADERS });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  });

  if (live) {
    /* nightly privacy job + a daily consistent backup (VACUUM INTO) kept for 14 days */
    const dbDir = path.dirname(path.resolve(opts.dbPath));
    const backup = () => {
      if (opts.dbPath === ':memory:') return;
      try {
        const dir = path.join(dbDir, 'backups');
        fs.mkdirSync(dir, { recursive: true });
        const f = path.join(dir, 'resolve-' + new Date().toISOString().slice(0, 10) + '.db');
        if (!fs.existsSync(f)) db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
        fs.readdirSync(dir)
          .filter(n => /^resolve-.*\.db$/.test(n))
          .sort()
          .slice(0, -14)
          .forEach(n => fs.unlinkSync(path.join(dir, n)));
      } catch (e) {
        console.error('[backup]', e.message);
      }
    };
    if (api.mailEnabled) {
      const mt = setInterval(() => api.runMail().catch(e => console.error('[mail]', e.message)), 60e3);
      mt.unref();
      server.on('close', () => clearInterval(mt));
    }
    const tick = () => {
      try {
        const n = api.purge();
        if (n && !opts.quiet) console.log(`[purge] generalised ${n} contact(s)`);
      } catch (e) {
        console.error('[purge]', e.message);
      }
      backup();
    };
    const t = setInterval(tick, 6 * 3600e3);
    t.unref();
    setTimeout(backup, 5000).unref();
    server.on('close', () => {
      clearInterval(t);
      try {
        db.close();
      } catch (e) {}
    });
    server.db = db;
    server.api = api;
    server.api = api;
  }
  return server;
}

module.exports = { createServer };

if (require.main === module) {
  const port = Number(process.env.PORT) || 8080;
  const host = process.env.HOST || '0.0.0.0';
  const dbPath = process.env.DB_PATH || (process.env.STATIC_ONLY ? '' : path.join(__dirname, 'data', 'resolve.db'));
  createServer(dbPath ? { dbPath } : {}).listen(port, host, () => {
    console.log(
      `ISKCON Resolve running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/  (${dbPath ? 'database ' + dbPath : 'static only, no database'})`
    );
  });
}
