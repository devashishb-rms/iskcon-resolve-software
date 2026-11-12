#!/usr/bin/env node
'use strict';
/* Check server/forms.json before deploying it:  npm run check-forms [path] */
const fs = require('fs');
const path = require('path');
const { validate } = require('../server/forms');
const file = process.argv[2] || process.env.FORMS_FILE || path.join(__dirname, '..', 'server', 'forms.json');
let j;
try {
  j = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error('Cannot read ' + file + ': ' + e.message);
  process.exit(1);
}
const v = validate(j);
console.log(
  `${file}\n  end-of-call survey: ${v.endofcall.length} questions (the spec says 4)\n  three-week survey:  ${v.threeweek.length} questions (the spec says 15, plus an optional comment)\n  ended_as:           ${v.ended.length} choices (the spec says 5)`
);
if (v.problems.length) {
  console.log('\nProblems:');
  v.problems.forEach(p => console.log('  - ' + p));
  process.exit(1);
}
const ready = v.endofcall.length && v.threeweek.length;
console.log(
  ready
    ? '\nThe spec surveys can be switched on in Admin > Options.'
    : '\nThe spec surveys stay unavailable until both lists have questions.'
);
console.log(
  v.ended.length
    ? 'The closing form will ask how the matter ended.'
    : 'The closing form will not ask how the matter ended until ended_as has its five choices.'
);
