'use strict';
/* The JSON API. createApi(db, opts) builds the shared kit, then lets each route group register itself. */
const { createKit } = require('./kit');
const { HttpError } = require('./shared');
const GROUPS = [
  './routes/visitor',
  './routes/account',
  './routes/join',
  './routes/profile',
  './routes/records',
  './routes/admin',
  './routes/tiers',
];

function createApi(db, opts = {}) {
  const kit = createKit(db, opts);
  GROUPS.forEach(g => require(g)(kit));
  const { handle, purge, count, runMail, mailer, settings, publicConfig } = kit;
  return { handle, purge, HttpError, count, runMail, mailEnabled: !!mailer, settings, publicConfig };
}

module.exports = { createApi, HttpError };
