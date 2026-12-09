'use strict';
/* What an ombuds provides about themselves (docs/ISKCON-Resolve-ombuds-onboarding.pdf, section 2).
   Everything is chosen from controlled lists except the names, the city/temple and the introduction, so profiles stay comparable. */
const PERSON_RX = /^[\p{L}\p{M}'’.\- ]{2,80}$/u;
const LIMITS = [2, 3, 4, 6];
const VISIBLE_KEYS = [
  'name',
  'legal',
  'g',
  'speaks',
  'reg',
  'city',
  'temple',
  'tz',
  'lvl',
  'skills',
  'domains',
  'yrs',
  'oyrs',
  'expCats',
  'seva',
  'shown',
  'exR',
  'exT',
  'bio',
];

/* Returns { value } or { problems: {field: message} }. Nothing is thrown, so a half-finished form can be saved as a draft (partial=true). */
function cleanDetails(d, ref, partial = false) {
  const p = {},
    v = {},
    o = d && typeof d === 'object' ? d : {};
  const str = (k, max) => (typeof o[k] === 'string' ? o[k].trim().slice(0, max) : '');
  const inList = (x, list) => list.includes(x);
  const need = (k, msg) => {
    if (!partial) p[k] = msg;
  };

  v.name = str('name', 80);
  if (!v.name) need('name', 'Please tell us the name visitors will know you by.');
  else if (!PERSON_RX.test(v.name)) p.name = 'Please use letters only for your name.';
  v.legal = str('legal', 120);
  if (!v.legal) need('legal', 'Your legal name is needed so the Administrator can verify you. Visitors never see it.');
  else if (!PERSON_RX.test(v.legal)) p.legal = 'Please use letters only for your legal name.';
  v.g = o.g;
  if (!['m', 'f'].includes(v.g)) {
    need('g', 'Please choose man or woman.');
    v.g = '';
  }
  v.speaks = o.speaks === 'women' ? 'women' : 'anyone';
  v.reg = o.reg;
  if (!ref.REGIONS.some(r => r.id === v.reg)) {
    need('reg', 'Please choose the region you are in.');
    v.reg = '';
  }
  v.city = str('city', 80);
  v.temple = str('temple', 100);
  const tz = ref.TZS.find(t => t.k === o.tz);
  if (!tz) {
    need('tz', 'Please choose your time zone.');
    v.tz = '';
  } else v.tz = tz.k;

  const lvl = {},
    langs = [];
  if (o.lvl && typeof o.lvl === 'object')
    for (const [k, l] of Object.entries(o.lvl))
      if (ref.LANGS[k] && ['working', 'fluent', 'native'].includes(l)) lvl[k] = l;
  Object.entries(lvl).forEach(([k, l]) => {
    if (l === 'fluent' || l === 'native') langs.push(k);
  });
  v.lvl = lvl;
  v.langs = langs;
  if (!langs.length)
    need(
      'lvl',
      'Please say at least one language you are fluent or native in. Working knowledge alone is not used for matching.'
    );

  const many = (k, list, max, msg) => {
    const a = Array.isArray(o[k]) ? [...new Set(o[k].filter(x => inList(x, list)))] : [];
    if (a.length > max) p[k] = `Please choose at most ${max}.`;
    v[k] = a.slice(0, max);
    if (msg && !a.length) need(k, msg);
  };
  many('skills', ref.SKILLS, 8, 'Please choose at least one skill.');
  many('domains', ref.DOMAINS, 3);
  v.yrs = inList(o.yrs, ref.YRS) ? o.yrs : '';
  if (!v.yrs) need('yrs', 'Please say how many years you have been a practising devotee.');
  v.oyrs = inList(o.oyrs, ref.OYRS) ? o.oyrs : '';
  if (!v.oyrs) need('oyrs', 'Please say how long you have helped people through disputes (“none” is fine).');
  const cats = Array.isArray(o.expCats)
    ? [...new Set(o.expCats.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < ref.CATS.length))]
    : [];
  v.expCats = cats;
  v.seva = inList(o.seva, ref.SEVAS) ? o.seva : '';
  if (!v.seva) need('seva', 'Please choose your current role or seva.');
  const sh = o.shown && typeof o.shown === 'object' ? o.shown : {};
  v.shown = { seva: !!sh.seva, temple: !!sh.temple, city: !!sh.city };
  many(
    'exR',
    ref.REGIONS.map(r => r.id),
    13
  );
  many(
    'exT',
    ref.ISSUES.map(i => i.sub),
    40
  );
  v.bio = str('bio', 500);
  if (v.bio.length < 40) need('bio', 'Please write an introduction of at least 40 characters, in your own words.');
  return Object.keys(p).length ? { problems: p, value: v } : { value: v };
}

/* Everyone on the panel is addressed as "HG" (His or Her Grace). The prefix is added when a name is saved, so it cannot be forgotten. */
const withHG = n => (/^HG\s/i.test(String(n || '')) ? String(n).trim() : ('HG ' + String(n || '').trim()).trim());

/* The profile as stored: a flat object matching the staff table. */
function applyColumns(v, ref) {
  const tz = ref.TZS.find(t => t.k === v.tz);
  return {
    name: v.name ? withHG(v.name) : v.name,
    legal: v.legal,
    g: v.g,
    speaks: v.speaks,
    reg: v.reg,
    city: v.city,
    temple: v.temple,
    tz: tz ? tz.label : v.tz,
    utc_off: tz ? tz.off : 0,
    lvl: JSON.stringify(v.lvl),
    langs: JSON.stringify(v.langs),
    skills: JSON.stringify(v.skills),
    domains: JSON.stringify(v.domains),
    yrs: v.yrs,
    oyrs: v.oyrs,
    exp_cats: JSON.stringify(v.expCats),
    seva: v.seva,
    shown: JSON.stringify(v.shown),
    exr: JSON.stringify(v.exR),
    ext: JSON.stringify(v.exT),
    bio: v.bio,
  };
}
/* The editable form shape, from a stored ombuds. */
function formOf(o, ref) {
  const tz = ref.TZS.find(t => t.label === o.tz || t.off === o.off);
  return {
    name: o.name || '',
    legal: o.legalName || '',
    g: o.g || '',
    speaks: o.speaks || 'anyone',
    reg: o.reg || '',
    city: o.city || '',
    temple: o.temple || '',
    tz: tz ? tz.k : '',
    lvl: o.lvl && Object.keys(o.lvl).length ? o.lvl : Object.fromEntries((o.langs || []).map(l => [l, 'fluent'])),
    skills: o.skills || [],
    domains: o.domains || [],
    yrs: o.yrs || '',
    oyrs: o.oyrs || '',
    expCats: o.expCats || [],
    seva: o.seva || '',
    shown: o.show || {},
    exR: o.exR || [],
    exT: o.exT || [],
    bio: o.bio || '',
  };
}
/* The fields that differ, for the Administrator's review. */
function diff(a, b) {
  const out = [];
  VISIBLE_KEYS.forEach(k => {
    const norm = x => (k === 'name' && x ? withHG(x) : x); // "Gopāla" and "HG Gopāla" are the same name
    if (JSON.stringify(norm(a[k]) ?? null) !== JSON.stringify(norm(b[k]) ?? null)) out.push(k);
  });
  return out;
}

module.exports = { cleanDetails, applyColumns, formOf, diff, LIMITS, VISIBLE_KEYS, withHG };
