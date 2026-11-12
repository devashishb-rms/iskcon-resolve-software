'use strict';
/* Constants, the HttpError class and request-body reading shared by every part of the API. */

const PII_RX = /[\w.+-]+@[\w-]+\.[\w.-]+|(?:\+?\d[\d\s().-]{7,}\d)/;

const COUNTER_RX =
  /^(door_(browse|narrow)|s_[a-z]+|conv_(browse|narrow)|conn_[a-z]+|q_(lang|reg|gen|cat|first)_[a-zA-Z0-9]+|site_[a-z]{2}|path_E[1-7]|unmet_[0-4])$/;

const SESSION_MS = 7 * 24 * 3600e3;
const ADMIN_IDLE_MS = 12 * 3600e3; // the Project Manager and Director are signed out after 12 hours without use

const SEND_BACK_REASONS = [
  'Please shorten your introduction',
  'Please add more about your background',
  'We could not verify your legal name',
  'Please check your languages and levels',
  'Please check your time zone and region',
  'Something else: the Project Manager will be in touch',
];

const INVITE_DAYS = 14;

const CONCERN_CATS = [
  'The ombuds seemed distracted or unprepared',
  'I did not feel respected',
  'I was worried about confidentiality',
  'Something about the booking process',
  'Other',
];

class HttpError extends Error {
  constructor(status, msg, code) {
    super(msg);
    this.status = status;
    this.code = code;
  }
}

const bad = (m, code) => new HttpError(400, m, code);

function readJson(req, max = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0;
    const chunks = [];
    req.on('data', c => {
      n += c.length;
      if (n > max) {
        reject(new HttpError(413, 'Too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (e) {
        reject(bad('That was not valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

module.exports = {
  PII_RX,
  COUNTER_RX,
  SESSION_MS,
  ADMIN_IDLE_MS,
  SEND_BACK_REASONS,
  INVITE_DAYS,
  CONCERN_CATS,
  HttpError,
  bad,
  readJson,
};
