'use strict';
/* Lint rules. The browser scripts in public/js share ONE global scope (classic scripts, no modules), so the globals they may use are
   read from the files themselves: every top-level function/const/let/var in public/js is a known global. That lets `no-undef` catch a
   script using a name that no file defines (the class of bug that broke the live bundle before). Duplicate definitions across files
   are caught by tests/scripts.test.js. */
const js = require('@eslint/js');
const globals = require('globals');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'public', 'js');
const espree = require('espree');
const shared = {};
for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
  const ast = espree.parse(fs.readFileSync(path.join(dir, f), 'utf8'), { ecmaVersion: 2023, sourceType: 'script' });
  for (const n of ast.body) {
    if (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') shared[n.id.name] = 'writable';
    if (n.type === 'VariableDeclaration')
      for (const d of n.declarations) {
        if (d.id.type === 'Identifier') shared[d.id.name] = 'writable';
        else if (d.id.type === 'ObjectPattern')
          d.id.properties.forEach(p => p.value && p.value.type === 'Identifier' && (shared[p.value.name] = 'writable'));
        else if (d.id.type === 'ArrayPattern')
          d.id.elements.forEach(e => e && e.type === 'Identifier' && (shared[e.name] = 'writable'));
      }
  }
}

const common = {
  'no-undef': 'error',
  'no-redeclare': 'error',
  'no-dupe-keys': 'error',
  'no-unreachable': 'error',
  'no-self-assign': 'error',
  'no-empty': ['warn', { allowEmptyCatch: true }],
  'no-prototype-builtins': 'off',
  'no-useless-escape': 'warn',
  'no-cond-assign': ['error', 'except-parens'],
  'no-inner-declarations': 'off',
};

module.exports = [
  { ignores: ['node_modules/**', 'data/**', 'docs/**', 'test-results/**', 'public/js/i18n.js'] },
  js.configs.recommended,
  {
    files: ['server.js', 'server/**/*.js', 'scripts/**/*.js'],
    languageOptions: { sourceType: 'commonjs', ecmaVersion: 2023, globals: { ...globals.node } },
    rules: { ...common, 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }] },
  },
  {
    files: ['tests/**/*.js', 'eslint.config.js'],
    // test code also contains callbacks that run inside the browser, where the page's globals exist
    languageOptions: {
      sourceType: 'commonjs',
      ecmaVersion: 2023,
      globals: { ...globals.node, ...globals.browser, ...shared },
    },
    rules: { ...common, 'no-unused-vars': 'off' },
  },
  {
    files: ['public/js/**/*.js'],
    languageOptions: { sourceType: 'script', ecmaVersion: 2023, globals: { ...globals.browser, ...shared } },
    rules: { ...common, 'no-unused-vars': 'off', 'no-redeclare': ['error', { builtinGlobals: false }] },
  },
];
