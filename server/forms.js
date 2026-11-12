'use strict';
/* Reads server/forms.json (or FORMS_FILE): the survey questions and the "how it ended" choices that the specification names but does not list.
   Validated strictly, so a typo in the file shows up as a clear message, never as a broken page. Re-read whenever the file changes. */
const fs = require('fs');
const path = require('path');

const KEY_RX = /^[a-z][a-z0-9]{0,9}$/;
function validate(j) {
  const problems = [];
  const survey = (name, list) => {
    if (!Array.isArray(list)) {
      problems.push(`${name} must be a list`);
      return [];
    }
    const seen = new Set(),
      out = [];
    list.forEach((q, i) => {
      const at = `${name} #${i + 1}`;
      if (!q || typeof q !== 'object') return problems.push(`${at}: not a question`);
      if (!KEY_RX.test(String(q.k || '')))
        problems.push(`${at}: "k" must be a short id starting with a letter, like e1`);
      else if (seen.has(q.k)) problems.push(`${at}: the id ${q.k} is used twice`);
      else seen.add(q.k);
      if (typeof q.t !== 'string' || q.t.trim().length < 3) problems.push(`${at}: "t" (the question text) is missing`);
      if (!Array.isArray(q.o) || q.o.length < 2 || q.o.some(x => typeof x !== 'string' || !x.trim() || x.length > 120))
        problems.push(`${at}: "o" needs at least two choices, each a short piece of text`);
      else if (new Set(q.o).size !== q.o.length) problems.push(`${at}: a choice is repeated`);
      out.push({ k: String(q.k), t: String(q.t || ''), o: Array.isArray(q.o) ? q.o.map(String) : [] });
    });
    return out;
  };
  const endofcall = survey('endofcall', j.endofcall || []),
    threeweek = survey('threeweek', j.threeweek || []);
  let ended = [];
  if (!Array.isArray(j.ended_as || [])) problems.push('ended_as must be a list');
  else {
    const seen = new Set();
    (j.ended_as || []).forEach((e, i) => {
      if (!e || typeof e.v !== 'string' || !/^[a-z0-9 _-]{1,40}$/i.test(e.v) || typeof e.l !== 'string' || !e.l.trim())
        return problems.push(`ended_as #${i + 1}: needs "v" (a short id) and "l" (the label)`);
      if (seen.has(e.v)) return problems.push(`ended_as #${i + 1}: the id ${e.v} is used twice`);
      seen.add(e.v);
      ended.push([e.v, e.l.trim()]);
    });
    if (ended.length && ended.length !== 5)
      problems.push(`ended_as has ${ended.length} entries; the specification says five`);
  }
  return { endofcall, threeweek, ended, problems };
}

function makeForms(file) {
  const f = file || process.env.FORMS_FILE || path.join(__dirname, 'forms.json');
  let cache = null;
  return function load() {
    let st;
    try {
      st = fs.statSync(f);
    } catch (e) {
      return {
        endofcall: [],
        threeweek: [],
        ended: [],
        problems: ['forms file not found: ' + f],
        specReady: false,
        file: f,
      };
    }
    if (cache && cache.mtime === st.mtimeMs) return cache.v;
    let v;
    try {
      v = validate(JSON.parse(fs.readFileSync(f, 'utf8')));
    } catch (e) {
      v = { endofcall: [], threeweek: [], ended: [], problems: ['forms file is not valid JSON: ' + e.message] };
    }
    if (v.problems.length) {
      v.endofcall = [];
      v.threeweek = [];
      v.ended = [];
      console.error('[forms] ignoring ' + f + ': ' + v.problems.join('; '));
    } // a half-valid file switches nothing on
    v.specReady = v.endofcall.length > 0 && v.threeweek.length > 0;
    v.file = f;
    cache = { mtime: st.mtimeMs, v };
    return v;
  };
}
module.exports = { makeForms, validate };
