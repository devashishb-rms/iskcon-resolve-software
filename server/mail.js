'use strict';
/* Sending email without any dependency: a small SMTP client over implicit TLS (port 465).
   Works with Gmail (use an app password), Amazon SES SMTP, or any provider.
   Set in /etc/iskcon-resolve.env:  SMTP_HOST  SMTP_PORT(465)  SMTP_USER  SMTP_PASS  MAIL_FROM("ISKCON Resolve <you@example.org>")
   Without them the mailer is off, and the site does not offer the email option at all, so nobody is promised an email we cannot send. */
const tls = require('tls');
const crypto = require('crypto');

const configured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

function smtpConfig() {
  return {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 465,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
  };
}
const safeHeader = s =>
  String(s)
    .replace(/[\r\n]+/g, ' ')
    .trim();
const encWord = s => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=');
const addrOf = s => {
  const m = /<([^>]+)>/.exec(s);
  return (m ? m[1] : s).trim();
};

function buildMessage({ from, to, subject, text }) {
  const b64 = Buffer.from(text, 'utf8')
    .toString('base64')
    .replace(/(.{76})/g, '$1\r\n');
  const host = addrOf(from).split('@')[1] || 'localhost';
  return [
    `From: ${safeHeader(from)}`,
    `To: ${safeHeader(to)}`,
    `Subject: ${encWord(safeHeader(subject))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${host}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    'Auto-Submitted: auto-generated',
    '',
    b64,
    '',
  ].join('\r\n');
}

function smtpSend(cfg, mail) {
  return new Promise((resolve, reject) => {
    const sock = tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host });
    sock.setEncoding('utf8');
    sock.setTimeout(20000, () => done(new Error('SMTP timeout')));
    let buf = '',
      waiting = null,
      finished = false;
    const done = err => {
      if (finished) return;
      finished = true;
      try {
        sock.destroy();
      } catch (e) {}
      err ? reject(err) : resolve();
    };
    sock.on('error', done);
    sock.on('data', d => {
      buf += d;
      let m;
      while ((m = /^(\d{3})([ -])(.*)\r?\n/m.exec(buf)) && buf.indexOf(m[0]) === 0) {
        buf = buf.slice(m[0].length);
        if (m[2] === ' ' && waiting) {
          const w = waiting;
          waiting = null;
          w({ code: +m[1], line: m[3] });
        }
      }
    });
    const expect = ok =>
      new Promise((res, rej) => {
        waiting = r => (ok.includes(r.code) ? res(r) : rej(new Error('SMTP ' + r.code + ' ' + r.line)));
      });
    const cmd = async (line, ok) => {
      const p = expect(ok);
      if (line != null) sock.write(line + '\r\n');
      return p;
    };
    sock.once('secureConnect', async () => {
      try {
        const banner = expect([220]);
        await banner;
        await cmd('EHLO resolve.local', [250]);
        await cmd('AUTH PLAIN ' + Buffer.from('\0' + cfg.user + '\0' + cfg.pass).toString('base64'), [235]);
        await cmd('MAIL FROM:<' + addrOf(cfg.from) + '>', [250]);
        await cmd('RCPT TO:<' + addrOf(mail.to) + '>', [250, 251]);
        await cmd('DATA', [354]);
        await cmd(buildMessage({ from: cfg.from, ...mail }) + '\r\n.', [250]);
        await cmd('QUIT', [221]).catch(() => {});
        done();
      } catch (e) {
        done(e);
      }
    });
  });
}

/* The mailer the app uses: { send({to,subject,text}) } or null when email is not set up. Tests inject their own. */
function createMailer(injected) {
  if (injected) return injected;
  if (!configured()) return null;
  const cfg = smtpConfig();
  return { send: mail => smtpSend(cfg, mail), from: cfg.from };
}

module.exports = { createMailer, configured, buildMessage };
