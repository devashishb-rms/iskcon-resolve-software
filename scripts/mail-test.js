#!/usr/bin/env node
'use strict';
/* Send one test email with the SMTP settings in the environment, to check they work.
   On the server:  sudo -u resolve env $(sudo cat /etc/iskcon-resolve.env | xargs) /opt/node22/bin/node scripts/mail-test.js you@example.org
   (or simply: set the SMTP_* variables in your shell and run  node scripts/mail-test.js you@example.org) */
const { createMailer } = require('../server/mail');
const to = process.argv[2];
if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
  console.error('Usage: node scripts/mail-test.js <your email address>');
  process.exit(1);
}
const m = createMailer();
if (!m) {
  console.error('Email is not set up: SMTP_HOST, SMTP_USER and SMTP_PASS are missing.');
  process.exit(1);
}
m.send({
  to,
  subject: 'ISKCON Resolve: test email',
  text: 'If you can read this, the booking emails will work.\n\nNo action needed.\n',
})
  .then(() => console.log('Sent to ' + to + '. Check the inbox (and spam).'))
  .catch(e => {
    console.error('Failed: ' + e.message);
    process.exit(1);
  });
