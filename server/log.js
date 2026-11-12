'use strict';
/* One JSON line per API request: time, request id, method, route, status, milliseconds. That is all it ever holds.
   Never an IP address, a query string, a body, a cookie, a token or a name: the booking system must not learn who anyone is, and neither may its logs.
   Read it with: journalctl -u iskcon-resolve -o cat | grep '"evt":"req"' */
const crypto = require('crypto');
const newId = () => crypto.randomBytes(6).toString('hex');
function line(evt, fields) {
  process.stdout.write(JSON.stringify({ t: new Date().toISOString(), evt, ...fields }) + '\n');
}
module.exports = { newId, line };
