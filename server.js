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
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};
const csp = connect => `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${connect}; frame-ancestors 'none'; base-uri 'self'; form-action 'none'`;
const headersFor = live => ({
  'Content-Security-Policy': csp(live ? "'self'" : "'none'"),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
});
const LIVE_META = '<meta name="resolve-live" content="1">';

function createServer(opts = {}) {
  const live = !!opts.dbPath;
  const HEADERS = headersFor(live);
  let api = null, db = null;
  if (live) {
    const D = require('./server/db');
    db = D.open(opts.dbPath);
    const seeded = D.seedSamples(db);
    if (seeded && !opts.quiet) console.log(`First run: added ${seeded} sample ombuds (no logins). Pause them as real ombuds join.`);
    api = require('./server/api').createApi(db, opts);
    api.purge();
  }

  const server = http.createServer(async (req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end('Bad request'); }

    if (live && pathname.startsWith('/api/')) {
      const secure = (req.headers['x-forwarded-proto'] || '') === 'https' || !!req.socket.encrypted;
      const trustProxy = req.socket.remoteAddress === '127.0.0.1' || req.socket.remoteAddress === '::1' || req.socket.remoteAddress === '::ffff:127.0.0.1';
      const ip = (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
      const cookies = [];
      const ctx = { ip, secure, setCookie: c => cookies.push(c) };
      const base = { ...HEADERS, 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };
      try {
        const out = await api.handle(req, res, ctx);
        if (out && out.__binary) { const bn = out.__binary; res.writeHead(200, { ...HEADERS, 'Content-Type': bn.mime, 'Content-Length': bn.data.length, 'Cache-Control': bn.cache || 'private, no-store', ...(cookies.length ? { 'Set-Cookie': cookies } : {}) }); return res.end(bn.data); }
        if (out && out.__redirect) { res.writeHead(302, { ...HEADERS, 'Cache-Control': 'no-store', Location: out.__redirect, ...(cookies.length ? { 'Set-Cookie': cookies } : {}) }); return res.end(); }
        res.writeHead(200, cookies.length ? { ...base, 'Set-Cookie': cookies } : base);
        return res.end(JSON.stringify(out));
      } catch (e) {
        const status = e.status || 500;
        if (status === 500) console.error('[api]', req.method, pathname, e && e.stack || e);
        res.writeHead(status, base);
        return res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong on our side. Please try again.' : e.message, code: e.code || undefined, problems: e.problems || undefined }));
      }
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end('Method not allowed');
    }
    let rel = pathname;
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...HEADERS }); return res.end('Not found'); }
      const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
      if (live && path.basename(file) === 'index.html') {
        // tell the page it is being served with an API behind it
        const html = fs.readFileSync(file, 'utf8').replace('<head>', '<head>' + LIVE_META), buf = Buffer.from(html);
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': buf.length, 'Cache-Control': 'no-cache', ...HEADERS });
        return req.method === 'HEAD' ? res.end() : res.end(buf);
      }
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
        const dir = path.join(dbDir, 'backups'); fs.mkdirSync(dir, { recursive: true });
        const f = path.join(dir, 'resolve-' + new Date().toISOString().slice(0, 10) + '.db');
        if (!fs.existsSync(f)) db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
        fs.readdirSync(dir).filter(n => /^resolve-.*\.db$/.test(n)).sort().slice(0, -14).forEach(n => fs.unlinkSync(path.join(dir, n)));
      } catch (e) { console.error('[backup]', e.message); }
    };
    if (api.mailEnabled) { const mt = setInterval(() => api.runMail().catch(e => console.error('[mail]', e.message)), 60e3); mt.unref(); server.on('close', () => clearInterval(mt)); }
    const tick = () => { try { const n = api.purge(); if (n && !opts.quiet) console.log(`[purge] generalised ${n} contact(s)`); } catch (e) { console.error('[purge]', e.message); } backup(); };
    const t = setInterval(tick, 6 * 3600e3); t.unref(); setTimeout(backup, 5000).unref();
    server.on('close', () => { clearInterval(t); try { db.close(); } catch (e) { } });
    server.db = db; server.api = api; server.api = api;
  }
  return server;
}

module.exports = { createServer };

if (require.main === module) {
  const port = Number(process.env.PORT) || 8080;
  const host = process.env.HOST || '0.0.0.0';
  const dbPath = process.env.DB_PATH || (process.env.STATIC_ONLY ? '' : path.join(__dirname, 'data', 'resolve.db'));
  createServer(dbPath ? { dbPath } : {}).listen(port, host, () => {
    console.log(`ISKCON Resolve running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/  (${dbPath ? 'database ' + dbPath : 'static only, no database'})`);
  });
}
