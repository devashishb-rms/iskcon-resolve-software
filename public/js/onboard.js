/* ===== Live mode: ombuds onboarding, the profile and schedule pages, and the Project Manager's admin panel =====
   Follows docs/ISKCON-Resolve-ombuds-onboarding.pdf. The invited person fills in their details (a draft is kept on the server,
   keyed by the private link), then creates an account with a password or Google, then waits for approval.
   The same form is the profile page afterwards, and the same week editor is the schedule page. */

const FLD = {
  name: 'Name (diksha)',
  legal: 'Legal name',
  g: 'Man or woman',
  speaks: 'Speaks with',
  reg: 'Region',
  city: 'City',
  temple: 'Temple or community',
  tz: 'Time zone',
  lvl: 'Languages',
  skills: 'Skills',
  domains: 'Professional background',
  yrs: 'Years as a devotee',
  oyrs: 'Years helping with disputes',
  expCats: 'Experience resolving',
  seva: 'Role or seva',
  shown: 'Shown to visitors',
  exR: 'Will not take matters from',
  exT: 'Will not take matters about',
  bio: 'Introduction',
  avail: 'Usual week',
  password: 'Password',
  photo: 'Photograph',
  acks: 'Acknowledgements',
};
const STEP_FIELDS = [
  ['name', 'legal', 'g', 'speaks', 'reg', 'city', 'temple', 'tz'],
  ['lvl'],
  ['skills', 'domains', 'yrs', 'oyrs', 'expCats', 'seva', 'shown'],
  ['exR', 'exT', 'bio'],
  ['avail'],
  ['password', 'acks'],
];
const STEP_NAMES = [
  'Who you are',
  'Languages',
  'What you bring',
  'Limits and introduction',
  'When you are free',
  'Create your account',
];
const LV2 = { jn: null, pf: null, ad: null };
const fmtVal = (k, v) => {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '—';
  if (k === 'g') return v === 'm' ? 'Man' : 'Woman';
  if (k === 'reg') return REG[v] ? REG[v].label : v;
  if (k === 'tz') return (TZS.find(t => t.k === v) || { label: v }).label;
  if (k === 'lvl')
    return (
      Object.entries(v)
        .filter(([, l]) => l)
        .map(([c, l]) => `${LANGS[c]} (${l})`)
        .join(', ') || '—'
    );
  if (k === 'expCats') return v.map(i => (CATS[i] ? CATS[i][0] : i)).join('; ');
  if (k === 'exR') return v.map(r => (REG[r] ? REG[r].label : r)).join('; ');
  if (k === 'shown') {
    const a = Object.entries(v)
      .filter(([, x]) => x)
      .map(([n]) => n);
    return a.length ? a.join(', ') : 'nothing extra';
  }
  if (Array.isArray(v)) return v.join('; ');
  return String(v);
};
const formModel = cx => (cx === 'jn' ? LV2.jn && LV2.jn.form : LV2.pf && LV2.pf.form);
const probsOf = cx => (cx === 'jn' ? (LV2.jn && LV2.jn.problems) || {} : (LV2.pf && LV2.pf.problems) || {});
const errOf = (P, k) => (P[k] ? `<span class="err" role="alert" id="e-${k}">${esc(P[k])}</span>` : '');
const chip = (cx, k, v, label, on) =>
  `<button type="button" class="chipbtn" aria-pressed="${on}" data-act="fChip" data-cx="${cx}" data-k="${k}" data-v="${esc(v)}">${esc(label)}</button>`;

/* ---------- the shared details form, in sections ---------- */
function section(cx, i) {
  const F = formModel(cx),
    P = probsOf(cx),
    inp = (k, label, extra = '') =>
      `<div class="field"><label for="f-${cx}-${k}">${label}</label><input type="text" id="f-${cx}-${k}" data-f="${k}" data-cx="${cx}" value="${esc(F[k] || '')}" ${extra} ${P[k] ? `aria-invalid="true" aria-describedby="e-${k}"` : ''}>${errOf(P, k)}</div>`;
  if (i === 0)
    return `<fieldset class="fs"><legend class="h3">Who you are</legend>
    ${photoCard(cx)}
    ${inp('name', 'Your name as devotees know you (diksha name)', 'autocomplete="off" maxlength="80"')}<p class="small muted" style="margin-top:-.4rem">Shown to visitors.</p>
    ${inp('legal', 'Your legal name', 'autocomplete="off" maxlength="120"')}<p class="small muted" style="margin-top:-.4rem">Held for verification only. Only the Project Manager can see it. Visitors never do.</p>
    <fieldset class="fs"><legend class="legend">Man or woman</legend><div class="choices">${[
      ['m', 'Man'],
      ['f', 'Woman'],
    ]
      .map(
        ([v, l]) =>
          `<label class="choice"><input type="radio" name="g-${cx}" data-f="g" data-cx="${cx}" value="${v}" ${F.g === v ? 'checked' : ''}><span>${l}</span></label>`
      )
      .join('')}</div>${errOf(P, 'g')}</fieldset>
    <fieldset class="fs"><legend class="legend">You speak with</legend><div class="choices">${[
      ['anyone', 'Anyone'],
      ['women', 'Women only'],
    ]
      .map(
        ([v, l]) =>
          `<label class="choice"><input type="radio" name="sp-${cx}" data-f="speaks" data-cx="${cx}" value="${v}" ${F.speaks === v ? 'checked' : ''}><span>${l}</span></label>`
      )
      .join('')}</div></fieldset>
    <div class="fieldrow"><div class="field"><label for="f-${cx}-reg">Region</label><select id="f-${cx}-reg" data-f="reg" data-cx="${cx}"><option value="">Choose…</option>${REGIONS.map(r => `<option value="${r.id}" ${F.reg === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}</select>${errOf(P, 'reg')}</div>
    <div class="field"><label for="f-${cx}-tz">Time zone</label><select id="f-${cx}-tz" data-f="tz" data-cx="${cx}"><option value="">Choose…</option>${TZS.map(t => `<option value="${t.k}" ${F.tz === t.k ? 'selected' : ''}>${t.label}</option>`).join('')}</select>${errOf(P, 'tz')}</div></div>
    <div class="fieldrow">${inp('city', 'City <span class="muted">(optional)</span>', 'maxlength="80"')}${inp('temple', 'Temple or community <span class="muted">(optional)</span>', 'maxlength="100"')}</div></fieldset>`;
  if (i === 1)
    return `<fieldset class="fs"><legend class="h3">Languages</legend><p class="muted">For each language, say how well you speak it. The question to ask yourself: <i>could I help someone who is crying in this language?</i> Only fluent and native count for matching. Working knowledge counts for nothing.</p>${errOf(P, 'lvl')}
    <div class="langgrid">${Object.entries(LANGS)
      .map(
        ([c, n]) =>
          `<label for="l-${cx}-${c}">${n}</label><select id="l-${cx}-${c}" data-f="lvl" data-lang="${c}" data-cx="${cx}">${LVL.map(([v, l]) => `<option value="${v}" ${(F.lvl[c] || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`
      )
      .join('')}</div></fieldset>`;
  if (i === 2)
    return `<fieldset class="fs"><legend class="h3">What you bring</legend>
    <div class="field"><span class="legend" id="sk-l">Skills <span class="muted">(up to 8)</span></span><div class="chips" role="group" aria-labelledby="sk-l">${SKILLS.map(s => chip(cx, 'skills', s, s, F.skills.includes(s))).join('')}</div>${errOf(P, 'skills')}</div>
    <div class="field"><span class="legend" id="dm-l">Professional background <span class="muted">(up to 3)</span></span><div class="chips" role="group" aria-labelledby="dm-l">${DOMAINS.map(s => chip(cx, 'domains', s, s, F.domains.includes(s))).join('')}</div></div>
    <div class="fieldrow"><div class="field"><label for="f-${cx}-yrs">Years as a practising devotee</label><select id="f-${cx}-yrs" data-f="yrs" data-cx="${cx}"><option value="">Choose…</option>${YRS.map(y => `<option ${F.yrs === y ? 'selected' : ''}>${y}</option>`).join('')}</select>${errOf(P, 'yrs')}</div>
     <div class="field"><label for="f-${cx}-oyrs">Years helping people through disputes</label><select id="f-${cx}-oyrs" data-f="oyrs" data-cx="${cx}"><option value="">Choose…</option>${OYRS.map(y => `<option ${F.oyrs === y ? 'selected' : ''}>${y}</option>`).join('')}</select>${errOf(P, 'oyrs')}</div></div>
    <div class="field"><span class="legend" id="ec-l">Experience resolving issues and conflicts <span class="muted">(choose any that apply)</span></span><div class="chips" role="group" aria-labelledby="ec-l">${CATS.map((c, i) => chip(cx, 'expCats', i, c[0], F.expCats.includes(i))).join('')}</div><span class="small muted">Used to show visitors who has experience in the kinds of concern they describe. It never reveals anything about a conversation.</span></div>
    <div class="field"><label for="f-${cx}-seva">Your current role or seva</label><select id="f-${cx}-seva" data-f="seva" data-cx="${cx}"><option value="">Choose…</option>${SEVAS.map(y => `<option ${F.seva === y ? 'selected' : ''}>${y}</option>`).join('')}</select>${errOf(P, 'seva')}</div>
    <fieldset class="fs"><legend class="legend">Show visitors my…</legend><p class="small muted">Hidden unless you choose to show it.</p><div class="choices">${[
      ['seva', 'role or seva'],
      ['temple', 'temple or community'],
      ['city', 'city'],
    ]
      .map(
        ([k, l]) =>
          `<label class="choice"><input type="checkbox" data-f="shown" data-k="${k}" data-cx="${cx}" ${F.shown[k] ? 'checked' : ''}><span>${l}</span></label>`
      )
      .join('')}</div></fieldset></fieldset>`;
  if (i === 3)
    return `<fieldset class="fs"><legend class="h3">Limits and introduction</legend>
    <div class="field"><span class="legend" id="xr-l">Regions you will not take matters from</span><p class="small muted">Visitors from these regions will not see your profile. Use this where you could not stay impartial.</p><div class="chips" role="group" aria-labelledby="xr-l">${REGIONS.map(r => chip(cx, 'exR', r.id, r.label, F.exR.includes(r.id))).join('')}</div></div>
    <div class="field"><span class="legend" id="xt-l">Subjects you will not take on</span><p class="small muted">Shown on your profile as a notice. They are not used to filter, because that would mean asking what the matter is about.</p><div class="chips" role="group" aria-labelledby="xt-l">${TOPIC_EXCL.map(x => chip(cx, 'exT', x, x, F.exT.includes(x))).join('')}</div></div>
    <div class="field"><label for="f-${cx}-bio">Introduction, in your own words <span class="muted">(40 to 500 characters)</span></label><textarea id="f-${cx}-bio" rows="5" maxlength="500" data-f="bio" data-cx="${cx}" ${P.bio ? `aria-invalid="true" aria-describedby="e-bio"` : ''} style="font:inherit;padding:.65rem;border:1.5px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);width:100%">${esc(F.bio)}</textarea><span class="small muted"><span id="bio-n-${cx}">${F.bio.length}</span> of 500. Shown to visitors exactly as written and never machine-translated.</span>${errOf(P, 'bio')}</div></fieldset>`;
  return '';
}
const tzOff = F => {
  const t = TZS.find(x => x.k === F.tz);
  return t ? t.off : 0;
};

/* ---------- inputs: update the model as people type, without redrawing (so focus stays put) ---------- */
document.addEventListener('input', e => {
  const t = e.target;
  if (!LIVE || !t.dataset || !t.dataset.f) return;
  onField(t);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (!LIVE || !t.dataset || !t.dataset.f) return;
  onField(t);
});
function onField(t) {
  const cx = t.dataset.cx,
    F = formModel(cx);
  if (!F) return;
  const k = t.dataset.f;
  if (k === 'lvl') {
    F.lvl[t.dataset.lang] = t.value;
    if (!t.value) delete F.lvl[t.dataset.lang];
  } else if (k === 'shown') F.shown[t.dataset.k] = t.checked;
  else F[k] = t.value;
  if (k === 'bio') {
    const n = document.getElementById('bio-n-' + cx);
    if (n) n.textContent = t.value.length;
  }
  if (cx === 'pf') ((LV2.pf.dirty = true), (LV2.pf.msg = ''));
  if (cx === 'jn') LV2.jn.dirty = true;
  if (k === 'tz' && cx === 'jn' && LV2.jn.avail) LV2.jn.avail.off = tzOff(F);
  if (cx === 'pf') paintPfBar();
} // only the save bar is redrawn, so the field keeps focus
ACT.fChip = a => {
  const cx = a.dataset.cx,
    F = formModel(cx),
    k = a.dataset.k;
  let v = a.dataset.v;
  if (k === 'expCats') v = +v;
  const arr = F[k],
    i = arr.indexOf(v);
  const max = { skills: 8, domains: 3 }[k];
  if (i >= 0) arr.splice(i, 1);
  else {
    if (max && arr.length >= max) return;
    arr.push(v);
  }
  a.setAttribute('aria-pressed', i < 0);
  if (cx === 'pf') {
    LV2.pf.dirty = true;
    LV2.pf.msg = '';
    paintPfBar();
  }
};
/* Redraw the save bar only when its content really changed. Replacing it on every blur would swallow a click on Save (mouse-down on the old button, mouse-up on the new one). */
function paintPfBar() {
  const b = document.getElementById('pf-bar');
  if (!b) return;
  const h = pfBar(),
    t = document.createElement('div');
  t.innerHTML = h;
  if (t.firstElementChild.outerHTML !== b.outerHTML) b.replaceWith(t.firstElementChild);
}

/* ---------- the week editor, shared by the wizard and the schedule page ---------- */
const avOf = cx => (cx === 'jn' ? LV2.jn.avail : LV.av);
const winsOf = (av, key, create) => {
  const [t, k] = key.split(':'),
    m = t === 't' ? av.tpl : av.ovr;
  if (create && !m[k]) m[k] = [];
  return m[k];
};
function avErrors(av) {
  const e = {};
  const chk = (label, ws) => {
    const s = ws.slice().sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < s.length; i++) {
      if (s[i][1] <= s[i][0]) {
        e[label] = 'A window must end after it starts.';
        return;
      }
      if (s[i][1] - s[i][0] < SLOT) {
        e[label] = 'Each window must be at least 60 minutes long.';
        return;
      }
      if (i && s[i][0] < s[i - 1][1]) {
        e[label] = 'Windows overlap.';
        return;
      }
    }
  };
  Object.entries(av.tpl).forEach(([d, ws]) => chk('t:' + d, ws));
  Object.entries(av.ovr).forEach(([d, ws]) => chk('o:' + d, ws));
  return e;
}
const startsText = ws => {
  const s = startsOf(ws);
  return s.length ? `${s.length} conversation${s.length === 1 ? '' : 's'} can start at ${s.map(hm).join(' · ')}` : '';
};
function winRows(cx, key, ws, label, errs) {
  return (
    ws
      .map(
        (w, i) =>
          `<div class="row" style="margin-top:.5rem"><label class="small" for="av-${cx}-${key}-${i}-s">From</label><input type="time" step="300" id="av-${cx}-${key}-${i}-s" data-av="0" data-cx="${cx}" data-key="${key}" data-i="${i}" value="${hm(w[0])}"><label class="small" for="av-${cx}-${key}-${i}-e">to</label><input type="time" step="300" id="av-${cx}-${key}-${i}-e" data-av="1" data-cx="${cx}" data-key="${key}" data-i="${i}" value="${hm(w[1])}"><button type="button" class="btn sm quiet" data-act="avDel" data-cx="${cx}" data-key="${key}" data-i="${i}" aria-label="Remove this window on ${esc(label)}">Remove</button></div>`
      )
      .join('') +
    (errs[key]
      ? `<div class="err" role="alert" style="margin-top:.4rem">${esc(errs[key])}</div>`
      : ws.length
        ? `<p class="small muted" style="margin-top:.4rem">${esc(startsText(ws))}</p>`
        : '')
  );
}
function weekEditor(cx, av) {
  const errs = avErrors(av);
  return `<div class="stack">${WEEK_ORDER.map(d => {
    const key = 't:' + d,
      ws = av.tpl[d] || [],
      on = ws.length > 0;
    return `<div class="card ${on ? '' : 'flat'}" style="padding:.8rem 1rem"><div class="row between"><label class="choice" style="margin:0"><input type="checkbox" data-act="avToggle" data-cx="${cx}" data-key="${key}" ${on ? 'checked' : ''}><span><b>${DOW[d]}</b></span></label>${on ? `<button type="button" class="btn sm quiet" data-act="avAdd" data-cx="${cx}" data-key="${key}">+ Add another window</button>` : '<span class="small muted">Not available</span>'}</div>${winRows(cx, key, ws, DOW[d], errs)}</div>`;
  }).join('')}</div>`;
}
/* Coming weeks: change one particular date without touching the usual week. */
function mondayOf(av, addWeeks) {
  const b = new Date(Date.now() + av.off * 60000),
    day = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7) + 7 * addWeeks);
  return day;
}
function comingWeeks(cx, av) {
  const errs = avErrors(av),
    W = (LV2.weekN && LV2.weekN[cx]) || 0,
    mon = mondayOf(av, W),
    today = new Date(Date.now() + av.off * 60000).toISOString().slice(0, 10),
    days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon);
    d.setUTCDate(d.getUTCDate() + i);
    days.push(d);
  }
  const wkLabel = `${days[0].toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} – ${days[6].toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
  const rows = days
    .map(d => {
      const k = d.toISOString().slice(0, 10),
        past = k < today,
        dow = d.getUTCDay(),
        over = av.ovr[k],
        ws = over !== undefined ? over : av.tpl[dow] || [],
        key = 'o:' + k,
        label = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
      if (past)
        return `<div class="card flat" style="padding:.6rem 1rem"><b class="muted">${esc(label)}</b> <span class="small muted">· past</span></div>`;
      const state = over === undefined ? 'usual' : over.length ? 'changed' : 'off';
      return `<div class="card ${state === 'usual' ? '' : 'changedday'}" style="padding:.7rem 1rem"><div class="row between"><div><b>${esc(label)}</b> <span class="chip ${state === 'usual' ? '' : state === 'off' ? 'warn' : 'brand'}">${state === 'usual' ? (ws.length ? 'Usual hours' : 'Not available') : state === 'off' ? 'Day off' : 'Changed from usual'}</span></div>
     <div class="row" style="gap:.4rem">${state === 'usual' ? `<button type="button" class="btn sm" data-act="dayChange" data-cx="${cx}" data-k="${k}">Change hours</button><button type="button" class="btn sm quiet" data-act="dayOff" data-cx="${cx}" data-k="${k}">Day off</button>` : `<button type="button" class="btn sm quiet" data-act="dayUsual" data-cx="${cx}" data-k="${k}">Back to my usual</button>${state === 'off' ? `<button type="button" class="btn sm" data-act="dayChange" data-cx="${cx}" data-k="${k}">Open some hours</button>` : `<button type="button" class="btn sm quiet" data-act="avAdd" data-cx="${cx}" data-key="${key}">+ Window</button>`}`}</div></div>
     ${state === 'usual' ? (ws.length ? `<p class="small muted" style="margin-top:.3rem">${esc(startsText(ws))}</p>` : '') : winRows(cx, key, ws, label, errs)}</div>`;
    })
    .join('');
  return `<div class="stack"><div class="row between"><div class="row"><button type="button" class="btn sm" data-act="wkMove" data-cx="${cx}" data-d="-1" ${W <= 0 ? 'disabled' : ''} aria-label="Earlier weeks">← Earlier</button><b>${wkLabel}</b><button type="button" class="btn sm" data-act="wkMove" data-cx="${cx}" data-d="1" ${W >= 4 ? 'disabled' : ''} aria-label="Later weeks">Later →</button></div><button type="button" class="btn sm" data-act="weekAway" data-cx="${cx}">Mark this whole week away</button></div>${rows}</div>`;
}
const dirtyAv = cx => {
  if (cx === 'jn') {
    LV2.jn.dirty = true;
  } else {
    LV.avDirty = true;
    LV.avMsg = '';
    LV.avErr = '';
  }
};
ACT.wkMove = a => {
  const cx = a.dataset.cx;
  LV2.weekN = LV2.weekN || {};
  LV2.weekN[cx] = Math.max(0, Math.min(4, (LV2.weekN[cx] || 0) + +a.dataset.d));
  render();
};
ACT.avToggle = a => {
  const av = avOf(a.dataset.cx),
    d = a.dataset.key.slice(2);
  if (a.checked) av.tpl[d] = [[1080, 1260]];
  else delete av.tpl[d];
  dirtyAv(a.dataset.cx);
  render();
};
ACT.avAdd = a => {
  const av = avOf(a.dataset.cx),
    ws = winsOf(av, a.dataset.key, true),
    last = ws.length ? ws[ws.length - 1][1] + CYCLE - SLOT : 1080,
    s = Math.min(last, 1440 - SLOT);
  ws.push([s, Math.min(1440, s + SLOT)]);
  dirtyAv(a.dataset.cx);
  render();
};
ACT.avDel = a => {
  const av = avOf(a.dataset.cx),
    [t, k] = a.dataset.key.split(':'),
    m = t === 't' ? av.tpl : av.ovr;
  m[k].splice(+a.dataset.i, 1);
  if (t === 't' && !m[k].length) delete m[k];
  dirtyAv(a.dataset.cx);
  render();
};
ACT.dayChange = a => {
  const av = avOf(a.dataset.cx),
    k = a.dataset.k,
    dow = new Date(k + 'T00:00:00Z').getUTCDay(),
    base = av.tpl[dow] && av.tpl[dow].length ? deepCopy(av.tpl[dow]) : [[1080, 1260]];
  av.ovr[k] = base;
  dirtyAv(a.dataset.cx);
  render();
};
ACT.dayOff = a => {
  avOf(a.dataset.cx).ovr[a.dataset.k] = [];
  dirtyAv(a.dataset.cx);
  render();
};
ACT.dayUsual = a => {
  delete avOf(a.dataset.cx).ovr[a.dataset.k];
  dirtyAv(a.dataset.cx);
  render();
};
ACT.weekAway = a => {
  const cx = a.dataset.cx,
    av = avOf(cx),
    mon = mondayOf(av, (LV2.weekN && LV2.weekN[cx]) || 0),
    today = new Date(Date.now() + av.off * 60000).toISOString().slice(0, 10);
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon);
    d.setUTCDate(d.getUTCDate() + i);
    const k = d.toISOString().slice(0, 10);
    if (k >= today) av.ovr[k] = [];
  }
  dirtyAv(cx);
  render();
};
document.addEventListener('change', e => {
  const t = e.target.closest && e.target.closest('[data-av]');
  if (!t || !LIVE) return;
  const cx = t.dataset.cx,
    av = avOf(cx);
  if (!av) return;
  const ws = winsOf(av, t.dataset.key),
    m = unhm(t.value);
  if (m != null && ws && ws[+t.dataset.i]) {
    ws[+t.dataset.i][+t.dataset.av] = m;
    dirtyAv(cx);
    LV.focusId = t.id;
    render();
  }
});

/* ============ the invitation wizard: #join/<token> ============ */
function joinView(tk) {
  let J = LV2.jn;
  if (!J || J.token !== tk) {
    J = LV2.jn = {
      steps: [0, 1, 2, 3, 4, 5],
      role: 'ombuds',
      token: tk,
      state: 'loading',
      step: 0,
      form: null,
      avail: null,
      problems: {},
      err: '',
      busy: false,
      dirty: false,
      saved: '',
      acks: [false, false, false],
      photoUrl: '',
      hasPhoto: false,
    };
    loadJoin(tk);
  }
  if (J.state === 'loading') return loadingBlock('Opening your invitation');
  if (J.state === 'gone')
    return `<div class="stack-lg" style="max-width:600px"><h1>This invitation link is no longer valid.</h1><p>It may have expired, or it has already been used. Ask the Project Manager to send you a new one.</p><div class="row"><a class="btn" href="#signin">I already have an account</a></div></div>`;
  if (J.state === 'done')
    return `<div class="stack-lg" style="max-width:640px"><h1>Thank you. You are all set.</h1><div class="callout ok"><b class="t">Waiting for approval</b>The Project Manager will review what you wrote. Nothing is shown to visitors until they approve it, and you will see the result here. Your availability is already saved.</div><div class="row"><a class="btn primary" href="#me">Go to my workspace</a></div></div>`;
  const s = J.step,
    qerr = LV.qs && LV.qs.get('e');
  const bar = `<ol class="stepsbar" aria-label="Progress">${J.steps.map((st, i) => `<li class="${st === s ? 'on' : st < s ? 'done' : ''}" ${st === s ? 'aria-current="step"' : ''}><span class="stepn">${i + 1}</span><span class="stepl">${STEP_NAMES[st]}</span></li>`).join('')}</ol>`;
  const body =
    s < 4
      ? section('jn', s)
      : s === 4
        ? `<fieldset class="fs"><legend class="h3">When you are free</legend><p class="muted">Open a window of time on the days you are free, in your own time. Each window is cut into one-hour conversations with a 20-minute gap. Visitors can book from 48 hours to 5 weeks ahead. You can change all of this at any time on your Schedule page.</p><div class="field" style="max-width:260px"><label for="jn-lim">Most conversations a month</label><select id="jn-lim" data-act="jnLimit">${[2, 3, 4, 6].map(n => `<option value="${n}" ${J.avail.limit === n ? 'selected' : ''}>${n}${n === 3 ? ' (usual)' : ''}</option>`).join('')}</select></div>
     <h3>Your usual week</h3>${J.problems.avail ? errOf(J.problems, 'avail') : ''}${weekEditor('jn', J.avail)}
     <details class="card flat" style="margin-top:1rem"><summary><b>Different hours for a particular date or week?</b> <span class="muted small">(optional)</span></summary><div style="margin-top:.8rem">${comingWeeks('jn', J.avail)}</div></details></fieldset>`
        : joinFinal(J);
  const last = s === 5;
  return `<div class="stack-lg joinw" style="max-width:780px"><div><h1>${s === 0 ? `Welcome, ${esc((J.name || '').split(' ')[0])}` : STEP_NAMES[s]}</h1><p class="muted">${s === 0 ? 'Tell us about yourself. It takes about ten minutes and works on a phone. Your answers are saved as you go, so you can close this page and come back to the same link.' : `Step ${J.steps.indexOf(s) + 1} of ${J.steps.length}`}</p></div>
   ${J.sentBack ? `<div class="callout warn" role="status"><b class="t">Sent back</b>${esc(J.sentBack)}. Your answers are kept; change what you need and send again.</div>` : ''}
   ${qerr ? `<div class="callout bad" role="alert">${esc(qerr)}</div>` : ''}${bar}
   <form data-live-form="none" novalidate>${body}</form>
   ${J.err ? `<div class="callout bad" role="alert">${esc(J.err)}</div>` : ''}
   <div class="row between stickybar"><button type="button" class="btn quiet" data-act="jnBack" ${s === 0 || J.busy ? 'disabled' : ''}>Back</button><span class="small muted" role="status">${J.saved}</span>${last ? '' : `<button type="button" class="btn primary" data-act="jnNext" ${J.busy ? 'disabled' : ''}>${J.busy ? 'Saving…' : 'Save and continue'}</button>`}</div></div>`;
}
function joinFinal(J) {
  const F = J.form,
    P = J.problems,
    pv = previewOmbuds(F, tzOff(F), J.photoUrl);
  return `<fieldset class="fs"><legend class="h3">Create your account</legend><p class="muted">This is what visitors will read once the Project Manager approves it. Your legal name is not shown.</p>${profileCard(pv, false)}
   <div class="card flat small"><b>Held for the Project Manager only:</b> legal name ${esc(F.legal || '—')}. <b>Your sign-in email:</b> ${esc(J.email)}.</div>
   ${
     Object.keys(P).length
       ? `<div class="callout bad" role="alert"><b class="t">A few answers still need attention</b><ul style="margin:.3rem 0 0 1.1rem">${Object.keys(
           P
         )
           .map(
             k =>
               `<li><button type="button" class="linkbtn" data-act="jnGoto" data-k="${k}">${esc(FLD[k] || k)}</button>: ${esc(P[k])}</li>`
           )
           .join('')}</ul></div>`
       : ''
   }
   <fieldset class="fs card"><legend class="h3" style="padding:0 .3rem">Three acknowledgements</legend><p class="small muted">Please read each one and tick it. These are the promises that make the service safe to use.</p>${ACKS.map((t, i) => `<label class="choice" style="align-items:flex-start"><input type="checkbox" data-ack="${i}" data-ackcx="jn" ${J.acks[i] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}${errOf(P, 'acks')}</fieldset>
   <h3>How would you like to sign in?</h3><div class="grid g2">
    <div class="card stack"><b>With a password</b><div class="field"><label for="jn-pw">Choose a password</label><input id="jn-pw" type="password" autocomplete="new-password" minlength="10" data-jpw="1" aria-describedby="jn-pwh"><span id="jn-pwh" class="small muted">At least 10 characters. A few ordinary words strung together is strong and easy to remember.</span>${errOf(P, 'password')}</div><label class="choice"><input type="checkbox" data-showpw="jn-pw"><span>Show password</span></label>
     <button type="button" class="btn primary" data-act="jnSubmit" ${J.busy ? 'disabled aria-busy="true"' : ''}>${J.busy ? 'Sending…' : 'Create my account and send for approval'}</button></div>
    <div class="card stack"><b>With Google</b><p class="small muted">Use the Google account for ${esc(J.email)}. No password to remember.</p>${J.google ? `<button type="button" class="btn" data-act="jnGoogle" ${J.busy ? 'disabled' : ''}>Continue with Google</button>` : '<p class="small muted">Google sign-in is not switched on yet. Please use a password.</p>'}</div></div></fieldset>`;
}
function previewOmbuds(F, off, photoUrl) {
  const t = TZS.find(x => x.k === F.tz);
  return {
    id: 'preview',
    previewPhoto: photoUrl || '',
    name: F.name || 'Your name',
    g: F.g || 'm',
    reg: F.reg,
    off,
    tz: t ? t.label : '',
    langs: Object.entries(F.lvl || {})
      .filter(([, l]) => l === 'fluent' || l === 'native')
      .map(([c]) => c),
    bio: F.bio || 'Your introduction appears here.',
    col: '#0e5a66',
    skills: F.skills,
    domains: F.domains,
    yrs: F.yrs,
    oyrs: F.oyrs,
    show: F.shown,
    exR: F.exR,
    exT: F.exT,
    speaks: F.speaks,
    seva: F.seva,
    temple: F.temple,
    city: F.city,
    slots: [],
    expCats: F.expCats,
  };
}
async function loadJoin(tk) {
  const J = LV2.jn;
  try {
    const j = await api('/join/get', { token: tk });
    J.role = j.role || 'ombuds';
    J.steps = J.role === 'trainee' ? [0, 1, 2, 3, 5] : [0, 1, 2, 3, 4, 5];
    J.name = j.name;
    J.email = j.email;
    J.sentBack = j.sentBack;
    J.google = j.google;
    J.hasPhoto = !!j.hasPhoto;
    J.acks = j.acks ? [true, true, true] : [false, false, false];
    J.form = normForm(j.form);
    J.avail = Object.assign({ tpl: {}, ovr: {}, limit: 3 }, j.avail);
    J.avail.off = tzOff(J.form);
    J.state = 'ready';
  } catch (e) {
    J.state = 'gone';
  }
  if (route().startsWith('join/')) render();
}
const normForm = f =>
  Object.assign(
    {
      name: '',
      legal: '',
      g: '',
      speaks: 'anyone',
      reg: '',
      city: '',
      temple: '',
      tz: '',
      lvl: {},
      skills: [],
      domains: [],
      yrs: '',
      oyrs: '',
      expCats: [],
      seva: '',
      shown: { seva: false, temple: false, city: false },
      exR: [],
      exT: [],
      bio: '',
    },
    f || {}
  );
const jnPayload = J => ({
  token: J.token,
  form: J.form,
  avail: { tpl: J.avail.tpl, ovr: J.avail.ovr, limit: J.avail.limit },
  acks: J.acks.every(Boolean),
});
async function jnSave(J) {
  try {
    await api('/join/save', jnPayload(J));
    J.saved = 'Saved';
    J.dirty = false;
  } catch (e) {
    J.saved = '';
    J.err = e.status === 404 ? 'This invitation link is no longer valid.' : e.message;
  }
}
/* light, friendly checks per step before moving on (the server re-checks everything at the end) */
function stepProblems(F, step, avail) {
  const p = {},
    need = (k, m) => {
      p[k] = m;
    };
  if (step === 0) {
    if (!F.name.trim()) need('name', 'Please tell us the name visitors will know you by.');
    if (!F.legal.trim())
      need('legal', 'Your legal name is needed so the Project Manager can verify you. Visitors never see it.');
    if (!F.g) need('g', 'Please choose man or woman.');
    if (!F.reg) need('reg', 'Please choose the region you are in.');
    if (!F.tz) need('tz', 'Please choose your time zone.');
  }
  if (step === 1 && !Object.values(F.lvl).some(l => l === 'fluent' || l === 'native'))
    need(
      'lvl',
      'Please say at least one language you are fluent or native in. Working knowledge alone is not used for matching.'
    );
  if (step === 2) {
    if (!F.skills.length) need('skills', 'Please choose at least one skill.');
    if (!F.yrs) need('yrs', 'Please say how many years you have been a practising devotee.');
    if (!F.oyrs) need('oyrs', 'Please say how long you have helped people through disputes (“none” is fine).');
    if (!F.seva) need('seva', 'Please choose your current role or seva.');
  }
  if (step === 3 && (F.bio || '').trim().length < 40)
    need('bio', 'Please write an introduction of at least 40 characters, in your own words.');
  if (step === 4) {
    if (!Object.values(avail.tpl).some(w => w.length))
      need('avail', 'Please open at least one window of time in your usual week.');
    else if (Object.keys(avErrors(avail)).length) need('avail', 'Please fix the windows marked in red.');
  }
  return p;
}
ACT.jnNext = async () => {
  const J = LV2.jn;
  J.err = '';
  J.problems = stepProblems(J.form, J.step, J.avail);
  if (Object.keys(J.problems).length) {
    render();
    const f = document.querySelector('[aria-invalid="true"],.err');
    if (f) f.scrollIntoView({ block: 'center' });
    return;
  }
  J.busy = true;
  render();
  await jnSave(J);
  J.busy = false;
  if (!J.err) {
    J.step = J.steps[J.steps.indexOf(J.step) + 1] ?? 5;
    window.scrollTo(0, 0);
  }
  render();
};
ACT.jnBack = () => {
  const J = LV2.jn;
  J.problems = {};
  J.err = '';
  J.step = J.steps[Math.max(0, J.steps.indexOf(J.step) - 1)];
  window.scrollTo(0, 0);
  render();
};
ACT.jnLimit = a => {
  LV2.jn.avail.limit = +a.value;
};
document.addEventListener('change', e => {
  const t = e.target;
  if (LIVE && t.dataset && t.dataset.act === 'jnLimit') ACT.jnLimit(t);
});
ACT.jnGoto = a => {
  const J = LV2.jn,
    k = a.dataset.k;
  J.step = Math.max(
    0,
    STEP_FIELDS.findIndex(f => f.includes(k))
  );
  window.scrollTo(0, 0);
  render();
};
function allProblems(J) {
  let p = {};
  [0, 1, 2, 3, 4].filter(i => J.steps.includes(i)).forEach(i => Object.assign(p, stepProblems(J.form, i, J.avail)));
  return p;
}
ACT.jnSubmit = async () => {
  const J = LV2.jn,
    pw = (document.getElementById('jn-pw') || {}).value || '';
  J.err = '';
  const lp = allProblems(J);
  if ((pw || '').length < 10) lp.password = 'Please choose a password of at least 10 characters.';
  if (!J.acks.every(Boolean)) lp.acks = 'Please read and tick all three acknowledgements.';
  J.problems = lp;
  if (Object.keys(lp).length) {
    render();
    return;
  }
  J.busy = true;
  render();
  try {
    await api('/join/submit', Object.assign(jnPayload(J), { password: pw, acks: J.acks }));
    J.state = 'done';
    LV.me = undefined;
    await loadMe();
    J.busy = false;
    render();
    window.scrollTo(0, 0);
  } catch (e) {
    J.busy = false;
    if (e.status === 422 && e.problems) ((J.problems = e.problems), (J.err = ''));
    else J.err = e.message;
    render();
  }
};
ACT.jnGoogle = async () => {
  const J = LV2.jn;
  J.busy = true;
  render();
  await jnSave(J);
  if (J.err) {
    J.busy = false;
    render();
    return;
  }
  location.href = '/api/auth/google/start?invite=' + encodeURIComponent(J.token);
};

/* ============ profile page ============ */
async function loadProfile() {
  try {
    const j = await api('/me/profile');
    LV2.pf = {
      photo: j.photo || {},
      form: normForm(j.form),
      live: j.live,
      status: j.status,
      pending: j.pending,
      changed: j.changed,
      sentBack: j.sentBack,
      limit: j.limit,
      problems: {},
      busy: false,
      dirty: false,
      msg: '',
      err: '',
    };
  } catch (e) {
    LV2.pf = null;
  }
}
function statusBanner(u) {
  const s = u.status;
  if (s === 'live' && !u.hasPending) return '';
  if (s === 'live' && u.hasPending)
    return `<div class="callout warn" role="status"><b class="t">Changes waiting for approval</b>Visitors still see your approved profile. Your changes go live once the Project Manager approves them. Your availability and monthly limit already apply.</div>`;
  if (s === 'pending')
    return `<div class="callout warn" role="status"><b class="t">Waiting for approval</b>The Project Manager is reviewing your details. You will be live as soon as they approve. Your availability is already saved.</div>`;
  if (s === 'invited' || u.sentBack)
    return `<div class="callout warn" role="status"><b class="t">Sent back</b>${esc(u.sentBack || 'Please review your details.')}. Your answers are kept; change what you need on the Profile tab and send again.</div>`;
  if (s === 'paused')
    return `<div class="callout" role="status"><b class="t">On a break</b>You are not shown to visitors. Existing bookings are unchanged. The Project Manager can resume you.</div>`;
  return '';
}
function pfBar() {
  const p = LV2.pf;
  return `<div class="stickybar row" id="pf-bar" role="region" aria-label="Save changes">${p.msg ? `<span class="chip ok" role="status">${esc(p.msg)}</span>` : p.dirty ? '<span class="chip warn">Unsaved changes</span>' : '<span class="small muted">All changes saved.</span>'}${p.err ? `<span class="err" role="alert">${esc(p.err)}</span>` : ''}<button type="button" class="btn primary" data-act="pfSave" ${!p.dirty || p.busy ? 'disabled' : ''}>${p.busy ? 'Saving…' : 'Save changes'}</button></div>`;
}
function profileTab() {
  const p = LV2.pf;
  if (!p)
    return `<div class="callout bad" role="alert">We could not load your profile. <button class="btn sm" data-act="pfReload">Try again</button></div>`;
  const live = p.status === 'live',
    pv = previewOmbuds(
      p.form,
      tzOff(p.form),
      p.photoUrl ||
        (p.photo && (p.photo.cur || p.photo.pending)
          ? '/api/me/photo?which=' + (p.photo.pending ? 'new' : 'cur') + '&v=' + p.photo.v
          : '')
    ),
    P = p.problems;
  return `<div class="stack-lg"><p class="muted">${live ? 'Changes to anything a visitor reads, or that affects matching, are checked by the Project Manager before they show. Your monthly limit applies at once.' : 'Your details are saved here.'}</p>
   ${
     Object.keys(P).length
       ? `<div class="callout bad" role="alert"><b class="t">A few answers need attention</b><ul style="margin:.3rem 0 0 1.1rem">${Object.keys(
           P
         )
           .map(k => `<li>${esc(FLD[k] || k)}: ${esc(P[k])}</li>`)
           .join('')}</ul></div>`
       : ''
   }
   <form data-live-form="none" novalidate class="stack-lg">${[0, 1, 2, 3].map(i => section('pf', i)).join('')}
   ${LV.me && LV.me.role === 'trainee' ? '' : `<fieldset class="fs"><legend class="h3">Monthly limit</legend><div class="field" style="max-width:260px"><label for="pf-lim">Most conversations a month</label><select id="pf-lim" data-act="pfLimit">${[2, 3, 4, 6].map(n => `<option value="${n}" ${p.limit === n ? 'selected' : ''}>${n}${n === 3 ? ' (usual)' : ''}</option>`).join('')}</select></div><p class="small muted">Applies at once. About four hours a month at three conversations, with preparation.</p></fieldset>`}</form>
   <section class="stack"><h2>Preview: what a visitor reads</h2>${profileCard(pv, false)}</section>${pfBar()}</div>`;
}
ACT.pfLimit = a => {
  LV2.pf.limit = +a.value;
  LV2.pf.dirty = true;
  LV2.pf.msg = '';
  paintPfBar();
};
document.addEventListener('change', e => {
  const t = e.target;
  if (LIVE && t.dataset && t.dataset.act === 'pfLimit') ACT.pfLimit(t);
});
ACT.pfReload = async () => {
  await loadProfile();
  render();
};
ACT.pfSave = async () => {
  const p = LV2.pf;
  p.busy = true;
  p.err = '';
  p.problems = {};
  paintPfBar();
  try {
    const j = await api('/me/profile', { form: p.form, limit: p.limit }, 'PUT');
    p.dirty = false;
    p.msg =
      j.status === 'live'
        ? j.pending
          ? 'Saved. Waiting for the Project Manager to approve what visitors will read.'
          : 'Saved. Nothing visible changed.'
        : 'Saved.';
    const u = await api('/me');
    LV.me = u.user;
    await loadProfile();
    if (LV2.pf) LV2.pf.msg = p.msg;
  } catch (e) {
    p.busy = false;
    if (e.status === 422 && e.problems) {
      p.problems = e.problems;
      p.err = 'Please check the answers marked below.';
    } else p.err = e.message;
  }
  if (LV2.pf) LV2.pf.busy = false;
  render();
};

/* ============ schedule page ============ */
function scheduleTab() {
  const av = LV.av;
  if (!av)
    return `<div class="callout bad" role="alert">We could not load your schedule. <button class="btn sm" data-act="lvReloadAv">Try again</button></div>`;
  const bad = Object.keys(avErrors(av)).length;
  return `<div class="stack-lg"><section class="stack"><h2>Your usual week</h2>
   <p class="muted">Open a window of time on the days you are free, in your own time (${esc(av.tz || '')}). Each window is cut into one-hour conversations with a 20-minute gap. Visitors can book from 48 hours to 5 weeks ahead. Times already booked stay yours.</p>${weekEditor('me', av)}</section>
   <section class="stack"><h2>Coming weeks</h2><p class="muted">Different hours for a particular date or week? Change just that day, mark a day off, or mark a whole week away. Your usual week stays as it is.</p>${comingWeeks('me', av)}</section>
   <section class="stack"><h2>Monthly limit</h2><div class="field" style="max-width:260px"><label for="sc-lim">Most conversations a month</label><select id="sc-lim" data-act="scLimit">${[2, 3, 4, 6].map(n => `<option value="${n}" ${av.limit === n ? 'selected' : ''}>${n}${n === 3 ? ' (usual)' : ''}</option>`).join('')}</select></div></section>
   <div class="stickybar row" role="region" aria-label="Save changes">${LV.avMsg ? `<span class="chip ok" role="status">${esc(LV.avMsg)}</span>` : LV.avDirty ? '<span class="chip warn">Unsaved changes</span>' : '<span class="small muted">All changes saved. Schedule changes apply at once.</span>'}${LV.avErr ? `<span class="err" role="alert">${esc(LV.avErr)}</span>` : ''}<button type="button" class="btn primary" data-act="avSave" ${!LV.avDirty || bad || LV.avBusy ? 'disabled' : ''}>${LV.avBusy ? 'Saving…' : 'Save my schedule'}</button></div>
   ${av.next && av.next.length ? `<p class="small muted">Next open times visitors can see: ${av.next.map(s => esc(fmtU(s, av.off, 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))).join(' · ')}</p>` : ''}</div>`;
}
ACT.scLimit = a => {
  LV.av.limit = +a.value;
  LV.avDirty = true;
  LV.avMsg = '';
  render();
};
document.addEventListener('change', e => {
  const t = e.target;
  if (LIVE && t.dataset && t.dataset.act === 'scLimit') ACT.scLimit(t);
});
ACT.lvReloadAv = async () => {
  await loadAvail();
  render();
};
ACT.avSave = async () => {
  LV.avBusy = true;
  LV.avErr = '';
  render();
  try {
    const j = await api('/me/availability', { tpl: LV.av.tpl, ovr: LV.av.ovr, limit: LV.av.limit }, 'PUT');
    LV.av.tpl = deepCopy(j.tpl);
    LV.av.ovr = deepCopy(j.ovr);
    LV.av.limit = j.limit || LV.av.limit;
    LV.av.next = j.nextSlots || [];
    LV.avDirty = false;
    LV.avMsg = j.slotCount
      ? `Saved. Visitors can see ${j.slotCount} open time${j.slotCount === 1 ? '' : 's'} with you.`
      : 'Saved. You have no open times right now, so visitors cannot book you.';
  } catch (e) {
    LV.avErr = e.message;
  }
  LV.avBusy = false;
  render();
};

/* ============ the Project Manager's admin panel: #admin ============ */
function adminGate() {
  if (LV.me === undefined) {
    loadMe();
    return staffShell(loadingBlock('Opening the admin panel'));
  }
  if (LV.me === false) {
    setTimeout(() => go('signin'), 0);
    return '';
  }
  if (!['pm', 'director'].includes(LV.me.role))
    return staffShell(
      `<div class="stack-lg" style="max-width:600px"><h1>This page is for the Project Manager.</h1><div class="row"><a class="btn primary" href="#me">Back to my workspace</a></div></div>`
    );
  if (!LV2.ad) {
    LV2.ad = {
      tab: 'review',
      list: null,
      cov: null,
      inv: { name: '', email: '', err: '', busy: false, link: null },
      reason: {},
      msg: '',
      busy: {},
    };
    loadAdmin();
  }
  return staffShell(adminView());
}
async function loadAdmin() {
  const A = LV2.ad;
  try {
    const j = await api('/admin/ombuds');
    A.interest = (await api('/admin/interest')).interest;
    A.list = j.ombuds;
    A.reasons = j.reasons;
    A.google = j.google;
    A.mail = j.mail;
    A.cov = await api('/admin/coverage');
    A.settings = (await api('/admin/settings')).settings;
  } catch (e) {
    A.loadErr = e.message;
  }
  if (route() === 'admin') render();
}
const stChip = s =>
  ({
    live: ['ok', 'Live'],
    pending: ['warn', 'Waiting for approval'],
    invited: ['brand', 'Invited'],
    paused: ['', 'On a break'],
    closed: ['', 'Closed'],
  })[s] || ['', s];
function adminView() {
  const A = LV2.ad;
  if (!A.list && !A.loadErr) return loadingBlock('Loading');
  if (A.loadErr)
    return `<div class="callout bad" role="alert">${esc(A.loadErr)} <button class="btn sm" data-act="adReload">Try again</button></div>`;
  const L = A.list,
    n = s => L.filter(o => o.status === s && !o.sample).length,
    waiting = L.filter(o => o.review);
  const ni = (A.interest || []).length,
    tabs = [
      ['review', `Review${waiting.length ? ` (${waiting.length})` : ''}`],
      ['interest', `Interest${ni ? ` (${ni})` : ''}`],
      ['audit', 'Activity'],
      ['panel', 'The panel'],
      ['cover', 'Coverage'],
      ['reports', 'Reports'],
      ['access', 'Access'],
      ['invite', 'Invite'],
      ['options', 'Options'],
    ];
  return `<div class="stack-lg"><div><h1>Ombuds onboarding</h1><p class="muted">Invite a new ombuds, review what people send in, and see what the panel covers. People fill in their own details; you approve what visitors will read.</p></div>
   <div class="row"><span class="chip ok">${L.filter(o => o.status === 'live').length} live</span><span class="chip brand">${n('invited')} invited</span><span class="chip warn">${waiting.length} waiting for approval</span><span class="chip">${n('paused')} on a break</span></div>
   ${A.msg ? `<div class="callout ok" role="status">${esc(A.msg)}</div>` : ''}
   <div class="tabs" role="tablist" aria-label="Admin">${tabs.map(([k, t]) => `<button role="tab" id="adt-${k}" aria-selected="${A.tab === k}" class="${A.tab === k ? 'on' : ''}" data-act="adTab" data-t="${k}">${t}</button>`).join('')}</div>
   <div role="tabpanel">${A.tab === 'review' ? adReview(waiting) : A.tab === 'interest' ? adInterest() : A.tab === 'audit' ? adAudit() : A.tab === 'panel' ? adPanel(L) : A.tab === 'cover' ? adCover() : A.tab === 'options' ? adOptions() : A.tab === 'reports' ? adReports() : A.tab === 'access' ? adAccess() : adInvite()}</div></div>`;
}
ACT.adTab = a => {
  LV2.ad.tab = a.dataset.t;
  LV2.ad.msg = '';
  LV.focusId = 'adt-' + a.dataset.t;
  render();
  if (['interest', 'review', 'panel'].includes(a.dataset.t)) loadAdmin();
  if (a.dataset.t === 'audit') loadAudit();
}; // new offers and submissions arrive while the panel is open
ACT.adReload = async () => {
  LV2.ad.loadErr = '';
  await loadAdmin();
};
async function adDo(path, body, msg) {
  const A = LV2.ad;
  A.busy[body.id || 'x'] = true;
  render();
  try {
    await api(path, body);
    A.msg = msg;
  } catch (e) {
    A.msg = '';
    A.err = e.message;
    alert(e.message);
  }
  A.busy[body.id || 'x'] = false;
  await loadAdmin();
}
function adReview(waiting) {
  const A = LV2.ad;
  if (!waiting.length)
    return `<div class="card flat"><b>Nothing is waiting for approval.</b><p class="small muted" style="margin-top:.3rem">When someone submits their details, or changes what visitors read, it appears here.</p></div>`;
  return `<div class="stack-lg">${waiting
    .map(o => {
      const r = o.review,
        first = !r.current;
      return `<article class="card stack"><div class="row between"><div><h2 style="font-size:1.35rem">${esc(o.name || o.invitedName)}</h2><span class="small muted">${first ? 'New ombuds, first submission' : 'Changes to a live profile'} · ${esc(o.email)} · acknowledgements ${o.acksAt ? 'signed ' + esc(fmtDay(o.acksAt)) : '<b>not signed</b>'}${first && !o.hasPhoto ? ' · <b>no photograph</b>' : ''}</span></div><span class="chip warn">${first ? 'New' : r.changed.length + ' change' + (r.changed.length === 1 ? '' : 's')}</span></div>
    <div class="scroll"><table class="kept"><thead><tr><th>Field</th><th>Now</th><th>Proposed</th></tr></thead><tbody>${r.changed.map(k => (k === 'photo' ? photoReviewRow(o, first) : `<tr><td><b>${esc(FLD[k] || k)}</b></td><td class="n">${first ? '—' : esc(fmtVal(k, r.current[k]))}</td><td class="y">${esc(fmtVal(k, r.proposed[k]))}${k === 'legal' ? ' <span class="chip warn">admin only</span>' : ''}</td></tr>`)).join('')}</tbody></table></div>
    ${mentorPick(o)}<div class="row"><button class="btn primary" data-act="adApprove" data-id="${o.id}" ${A.busy[o.id] ? 'disabled' : ''}>Approve${first ? ' and go live' : ''}</button>
     <span class="row" style="gap:.4rem"><label class="sr" for="rs-${o.id}">Reason for sending back</label><select id="rs-${o.id}" data-act="adReason" data-id="${o.id}"><option value="">Or send back, because…</option>${A.reasons.map(x => `<option ${A.reason[o.id] === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select><button class="btn" data-act="adSendBack" data-id="${o.id}" ${A.reason[o.id] && !A.busy[o.id] ? '' : 'disabled'}>Send back</button></span></div></article>`;
    })
    .join('')}</div>`;
}
ACT.adReason = a => {
  LV2.ad.reason[a.dataset.id] = a.value;
  render();
};
document.addEventListener('change', e => {
  const t = e.target;
  if (LIVE && t.dataset && t.dataset.act === 'adReason') ACT.adReason(t);
});
ACT.adApprove = a => adDo('/admin/approve', { id: a.dataset.id }, 'Approved. It is live now.');
ACT.adSendBack = a =>
  adDo(
    '/admin/sendback',
    { id: a.dataset.id, reason: LV2.ad.reason[a.dataset.id] },
    'Sent back with your reason. Their answers are kept.'
  );
ACT.adPause = a =>
  adDo(
    '/admin/pause',
    { id: a.dataset.id },
    'Paused. They no longer appear to visitors; existing bookings are unchanged.'
  );
ACT.adResume = a => adDo('/admin/resume', { id: a.dataset.id }, 'Resumed.');
function adPanel(L) {
  return `<div class="stack"><p class="small muted">Legal names are visible on this page only. They appear nowhere on the visitor site, and mentors and other ombuds cannot see them.</p>
  <div class="card scroll"><table class="kept"><thead><tr><th>Name (diksha)</th><th>Legal name <span class="chip warn">Admin only</span></th><th>Status</th><th>Languages</th><th>Based in</th><th>Role</th>${tierHead()}<th>Times</th><th>Exclusions confirmed</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${L.map(
    o => {
      const [c, l] = stChip(o.status);
      return `<tr><td><b>${esc(o.name || o.invitedName || '—')}</b>${o.sample ? ' <span class="chip">Sample</span>' : ''}<br><span class="small muted">${esc(o.email || 'no login')}</span></td><td>${esc(o.legal || '—')}</td><td><span class="chip ${c}">${l}</span>${o.status === 'invited' && o.invitePending ? `<br><span class="small muted">${o.inviteExpired ? 'link expired' : 'link sent'}</span>` : ''}</td><td>${esc((o.langs || []).map(x => LANGS[x]).join(', ') || '—')}</td><td>${esc(REG[o.reg] ? REG[o.reg].label : '—')}<br><span class="small muted">${esc(o.tz || '')}</span></td><td>${esc(o.seva || '—')}${o.temple ? `<br><span class="small muted">${esc(o.temple)}</span>` : ''}</td>${tierCells(o)}<td>${o.status === 'live' ? `${o.slotCount} open${o.nextSlot ? `<br><span class="small muted">next ${esc(fmtL(o.nextSlot, 'en-GB', { day: 'numeric', month: 'short' }))}</span>` : ''}` : '—'}</td>
    <td>${o.status === 'live' || o.status === 'paused' ? (o.exclDeclared ? esc(fmtDay(o.exclDeclared)) : '<span class="chip warn">Not yet</span>') : '—'}</td>
    <td>${o.status === 'live' ? `<button class="btn sm" data-act="adPause" data-id="${o.id}">Pause</button>` : o.status === 'paused' ? `<button class="btn sm" data-act="adResume" data-id="${o.id}">Resume</button>` : o.status === 'invited' ? `<button class="btn sm" data-act="adReinvite" data-id="${o.id}">New link</button>` : ''}${tierActions(o)}</td></tr>`;
    }
  ).join('')}</tbody></table></div>${LV4.off ? offboardCard() : ''}</div>`;
}
function adCover() {
  const C = LV2.ad.cov;
  if (!C) return '';
  const mx = o => Math.max(1, ...Object.values(o));
  const gaps = [
    ...C.gapRegions.map(x => x + ' (region)'),
    ...C.gapLangs.map(x => x + ' (language)'),
    ...C.gapCats.map(x => x + ' (experience)'),
  ];
  return `<div class="stack-lg"><p class="muted">Live ombuds only. A gap means some visitors will meet an empty list: a recruitment signal.</p>${gaps.length ? `<div class="callout warn"><b class="t">Nobody yet for</b>${esc(gaps.join(' · '))}</div>` : '<div class="callout ok">Every region, language and area of experience has someone.</div>'}
   <div class="grid g3"><div class="card"><h3>Languages (fluent or native)</h3>${Object.entries(LANGS)
     .map(([k, n]) => barRow(n, C.langs[k] || 0, mx(C.langs)))
     .join('')}</div>
    <div class="card"><h3>Where they are based</h3>${REGIONS.map(r => barRow(r.label, C.regs[r.id] || 0, mx(C.regs))).join('')}</div>
    <div class="card"><h3>Skills</h3>${SKILLS.map(s => barRow(s, C.skills[s] || 0, mx(C.skills))).join('')}</div></div>
   <div class="card"><h3>Experience resolving</h3>${CATS.map((c, i) => barRow(c[0], C.cats[i] || 0, mx(C.cats))).join('')}</div></div>`;
}
/* Organisation-wide options: each is a small group of radio cards. A choice that is not built yet is shown but cannot be selected. */
function adOptions() {
  const A = LV2.ad;
  if (!A.settings) return '';
  return `<div class="stack-lg" style="max-width:760px"><p class="muted">Switches for the whole service. Changes apply straight away to everyone. Nothing here can expose a conversation or identify a visitor.</p>
   ${A.settings
     .map(
       s => `<fieldset class="fs card"><legend class="h3" style="padding:0 .3rem">${esc(s.label)}</legend><p class="small muted">${esc(s.help)}</p>
    <div class="stack" role="radiogroup">${s.values.map(v => `<label class="choice" style="align-items:flex-start;${v.available ? '' : 'opacity:.6'}"><input type="radio" name="opt-${esc(s.key)}" value="${esc(v.value)}" data-act="adSet" data-key="${esc(s.key)}" ${s.value === v.value ? 'checked' : ''} ${v.available ? '' : 'disabled'}><span><b>${esc(v.label)}</b>${v.available ? '' : ' <span class="chip">Not available yet</span>'}${s.value === v.value ? ' <span class="chip ok">Current</span>' : ''}<br><span class="small muted">${esc(v.help)}</span></span></label>`).join('')}</div></fieldset>`
     )
     .join('')}
   <p class="small muted" role="status">${esc(A.optMsg || '')}</p></div>`;
}
ACT.adSet = async a => {
  const A = LV2.ad;
  try {
    const j = await api('/admin/settings', { key: a.dataset.key, value: a.value });
    A.settings = j.settings;
    A.optMsg = 'Saved. The change is live.';
  } catch (e) {
    A.optMsg = e.message;
  }
  render();
};
const AUDIT_LABELS = {
  sign_in: 'Signed in',
  view_panel: 'Opened the panel (legal names are visible there)',
  view_photo: 'Viewed a photograph',
  invite: 'Invited',
  reinvite: 'Sent an invitation again to',
  decline_offer: 'Declined an offer to serve',
  approve: 'Approved the profile of',
  send_back: 'Sent back the profile of',
  pause: 'Paused',
  resume: 'Resumed',
  change_setting: 'Changed the setting',
  set_mentor: 'Set the mentor of',
  mentor_flag: 'Marked a mentor flag for',
  promote: 'Promoted',
  offboard: 'Offboarded',
  access_review: 'Completed the quarterly access review',
};
async function loadAudit() {
  const A = LV2.ad;
  try {
    A.audit = (await api('/admin/audit')).entries;
  } catch (e) {
    A.msg = e.message;
  }
  render();
}
function adAudit() {
  const L = LV2.ad.audit;
  if (!L) return loadingBlock('Loading');
  return `<div class="stack" style="max-width:820px"><p class="muted">What the Project Manager and Director have done on this site: who, what, to whom, and when. It never contains anything a visitor said or booked, and entries are removed after 400 days.</p>
   ${
     L.length
       ? `<div class="card scroll"><table class="kept"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>${L.map(
           e =>
             `<tr><td class="small">${new Date(e.at).toLocaleString(loc(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(e.who || 'Someone')}</td><td>${esc(AUDIT_LABELS[e.action] || e.action)}${e.target_name ? ' <b>' + esc(e.target_name) + '</b>' : e.target ? ' <span class="muted">' + esc(e.target) + '</span>' : ''}</td></tr>`
         ).join('')}</tbody></table></div>`
       : '<div class="card"><p class="muted">Nothing recorded yet.</p></div>'
   }</div>`;
}

function adInterest() {
  const L = LV2.ad.interest || [],
    lang = k => LANGS[k] || k,
    rg = id => (REGIONS.find(r => r.id === id) || {}).label || '';
  return `<div class="stack" style="max-width:760px"><p class="muted">People who offered to serve through the form on the “Serve as Ombuds” page. Choose “Invite” to turn an offer into a private invitation. Their details are deleted once you invite or decline them, and in any case after 90 days.</p>
   ${
     L.length
       ? L.map(
           r => `<article class="card stack"><div class="row between"><div><h2 style="font-size:1.2rem">${esc(r.name)}</h2><span class="small muted">${esc(r.email)} · ${new Date(r.created).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })}</span></div><div class="row"><span class="chip brand">${r.langs.map(lang).map(esc).join(', ')}</span>${r.loc ? `<span class="chip">${esc(rg(r.loc))}</span>` : ''}</div></div>
    ${r.note ? `<p>${esc(r.note)}</p>` : '<p class="small muted">No note.</p>'}
    <div class="row"><button class="btn primary sm" data-act="adInviteFrom" data-id="${esc(r.id)}">Invite</button><a class="btn sm" href="mailto:${esc(r.email)}">Write to them</a><button class="btn sm quiet" data-act="adInterestRemove" data-id="${esc(r.id)}">Decline and delete</button></div></article>`
         ).join('')
       : '<div class="card"><p class="muted">Nobody has offered to serve at the moment.</p></div>'
   }</div>`;
}
ACT.adInviteFrom = a => {
  const A = LV2.ad,
    r = (A.interest || []).find(x => x.id === a.dataset.id);
  if (!r) return;
  A.inv = Object.assign(A.inv, { name: r.name, email: r.email, interestId: r.id, err: '', link: null });
  A.tab = 'invite';
  A.msg = '';
  render();
  window.scrollTo(0, 0);
};
ACT.adInterestRemove = async a => {
  if (!confirm('Delete this offer? It cannot be undone.')) return;
  const A = LV2.ad;
  try {
    await api('/admin/interest/remove', { id: a.dataset.id });
    A.interest = A.interest.filter(x => x.id !== a.dataset.id);
    A.msg = 'Deleted.';
  } catch (e) {
    A.msg = e.message;
  }
  render();
};
function adInvite() {
  const I = LV2.ad.inv;
  return `<div class="stack" style="max-width:640px"><div class="card stack"><h2 style="font-size:1.3rem">Invite a new ombuds</h2><p class="muted">Give a name and an email address. You get a private link to send them. They fill in everything else themselves. You never type their details for them.</p>
   <form data-live-form="invite" novalidate class="stack"><div class="fieldrow"><div class="field"><label for="iv-n">Their name (for the greeting)</label><input type="text" id="iv-n" name="name" value="${esc(I.name)}" autocomplete="off"></div><div class="field"><label for="iv-e">Their email address</label><input type="email" id="iv-e" name="email" value="${esc(I.email)}" autocomplete="off" autocapitalize="none"></div></div>
   ${roleChoice()}${LV2.ad.mail ? `<label class="choice"><input type="checkbox" name="send" ${I.send ? 'checked' : ''}><span>Also email the invitation to them</span></label>` : ''}
   ${I.err ? `<div class="callout bad" role="alert">${esc(I.err)}</div>` : ''}<div class="row"><button class="btn primary" type="submit" ${I.busy ? 'disabled' : ''}>${I.busy ? 'Creating…' : 'Create the invitation'}</button></div></form></div>
   ${I.link ? inviteResult(I) : ''}</div>`;
}
function inviteResult(I) {
  const body = `Dear ${I.name},\n\nPlease tell us about yourself and when you are free. It takes about ten minutes and works on a phone.\n\n${I.link}\n\nThe link is private to you. It works for ${I.days} days and only once you have finished.`;
  return `<div class="callout ok" role="status"><b class="t">Invitation ready for ${esc(I.sentName)}</b>${I.wantedSend ? (I.emailed ? `<b>Emailed to ${esc(I.sentEmail)}.</b> The link is also here if you need it.` : '<b>The email could not be sent.</b> Please send this private link yourself.') : LV2.ad && LV2.ad.mail ? 'Send this private link to them.' : 'Email is not set up yet, so send this private link yourself.'}
   <div class="row" style="margin-top:.7rem;flex-wrap:nowrap"><input id="ivlink" class="mono" readonly value="${esc(I.link)}" style="flex:1;min-width:0;padding:.55rem;border:1.5px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)" aria-label="Invitation link"><button type="button" class="btn sm primary" data-act="ivCopy">Copy</button></div><span id="ivmsg" class="small" role="status"></span>
   <div class="row" style="margin-top:.6rem"><a class="btn sm" href="mailto:${esc(I.sentEmail)}?subject=${encodeURIComponent('Your ISKCON Resolve ombuds profile')}&body=${encodeURIComponent(body)}">Open in my email app</a></div></div>`;
}
ACT.ivCopy = () => {
  const el = $('#ivlink'),
    m = $('#ivmsg');
  if (!el) return;
  el.select();
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(el.value);
      ok = true;
    } else ok = document.execCommand('copy');
  } catch (e) {}
  if (m) m.textContent = ok ? 'Copied.' : 'Select the link and copy it.';
};
ACT.adReinvite = async a => {
  const A = LV2.ad;
  try {
    const j = await api('/admin/reinvite', { id: a.dataset.id });
    const o = A.list.find(x => x.id === a.dataset.id) || {};
    A.inv = Object.assign(A.inv, {
      link: location.origin + '/#join/' + j.token,
      days: j.days,
      sentName: o.invitedName || o.name,
      sentEmail: o.email,
      name: '',
      email: '',
      err: '',
    });
    A.tab = 'invite';
    render();
  } catch (e) {
    alert(e.message);
  }
};
document.addEventListener('submit', async e => {
  const f = e.target.closest && e.target.closest('[data-live-form="invite"]');
  if (!f || !LIVE) return;
  e.preventDefault();
  const A = LV2.ad,
    I = A.inv,
    fd = Object.fromEntries(new FormData(f).entries());
  I.name = fd.name || '';
  I.email = fd.email || '';
  I.err = '';
  I.busy = true;
  render();
  try {
    const j = await api('/admin/invite', {
      name: I.name,
      email: I.email,
      send: fd.send === 'on',
      role: fd.role || 'ombuds',
      interestId: I.interestId || undefined,
    });
    I.interestId = null;
    Object.assign(I, {
      link: location.origin + '/#join/' + j.token,
      days: j.days,
      sentName: I.name,
      sentEmail: I.email,
      wantedSend: fd.send === 'on',
      emailed: !!j.emailed,
      name: '',
      email: '',
    });
    await loadAdmin();
  } catch (er) {
    I.err = er.message;
  }
  I.busy = false;
  render();
});

/* ============ photograph, acknowledgements and the yearly declaration (item 9) ============ */
const ACKS = [
  'I understand that my exclusions (who I speak with, the regions or bodies I will not take matters from, and the subjects I will not take on) are published on my profile.',
  'I will destroy all my private notes when a matter is finished, and I will confirm that on the closing form.',
  'From the third conversation with the same visitor, I will speak to my mentor.',
];
/* Shrink the picture in the browser (also removes any location data from it), then send it as a small JPEG. */
async function readPhoto(file) {
  if (!file) throw new Error('No file chosen.');
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Please choose a JPEG, PNG or WebP photograph.');
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch (e) {
    throw new Error('That picture could not be read. Please try a different one.');
  }
  const k = Math.min(1, 640 / Math.max(bmp.width, bmp.height)),
    c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.86);
  return { data: url.split(',')[1], url };
}
function photoState(cx) {
  if (cx === 'jn') {
    const J = LV2.jn;
    return { src: J.photoUrl, has: !!J.photoUrl || J.hasPhoto, pending: false, err: J.photoErr || '' };
  }
  const p = LV2.pf || {},
    ph = p.photo || {};
  return {
    src:
      p.photoUrl || (ph.cur || ph.pending ? '/api/me/photo?which=' + (ph.pending ? 'new' : 'cur') + '&v=' + ph.v : ''),
    has: !!(ph.cur || ph.pending || p.photoUrl),
    pending: !!ph.pending,
    err: p.photoErr || '',
  };
}
function photoCard(cx) {
  const s = photoState(cx),
    live = cx === 'pf' && LV2.pf && LV2.pf.status === 'live';
  return `<div class="card stack" style="gap:.7rem"><div class="row" style="flex-wrap:nowrap;gap:1rem">${s.src ? `<img class="avatar" style="width:96px;height:96px;object-fit:cover" src="${esc(s.src)}" alt="Your photograph" width="96" height="96">` : `<div class="avatar" style="width:96px;height:96px;background:var(--brand-soft);color:var(--brand)" aria-hidden="true">📷</div>`}
   <div><b>Your photograph</b><p class="small muted">A clear picture of your face, so visitors can see who they will speak with. It is resized in your browser and any location data is removed.${live ? ' A new photograph is shown to visitors once the Project Manager approves it.' : ''}</p></div></div>
   ${s.pending ? '<div class="callout warn small" role="status">Your new photograph is waiting for approval. Visitors still see the previous one.</div>' : ''}${s.has && cx === 'jn' && !s.src ? '<p class="small" role="status">A photograph is saved.</p>' : ''}
   <div class="row"><label class="btn sm" for="photo-${cx}" style="cursor:pointer">${s.has ? 'Choose a different photograph' : 'Choose a photograph'}</label><input class="sr" type="file" id="photo-${cx}" accept="image/jpeg,image/png,image/webp" data-photo="${cx}">${s.has ? `<button type="button" class="btn sm quiet" data-act="photoRemove" data-cx="${cx}">Remove</button>` : ''}</div>${s.err ? `<span class="err" role="alert">${esc(s.err)}</span>` : ''}</div>`;
}
document.addEventListener('change', async e => {
  const t = e.target;
  if (!LIVE || !t.dataset || !t.dataset.photo) return;
  const cx = t.dataset.photo,
    file = t.files && t.files[0];
  t.value = '';
  if (!file) return;
  const S2 = cx === 'jn' ? LV2.jn : LV2.pf;
  S2.photoErr = '';
  try {
    const ph = await readPhoto(file);
    if (cx === 'jn') {
      await api('/join/photo', { token: LV2.jn.token, data: ph.data });
      LV2.jn.photoUrl = ph.url;
      LV2.jn.hasPhoto = true;
    } else {
      const j = await api('/me/photo', { data: ph.data }),
        pj = await api('/me/profile'); // refresh only the photograph, so anything typed but not yet saved is kept
      LV2.pf.photo = pj.photo;
      LV2.pf.photoUrl = ph.url;
      LV2.pf.msg = j.pending ? 'Photograph saved. Waiting for the Project Manager to approve it.' : 'Photograph saved.';
    }
  } catch (er) {
    S2.photoErr = er.message;
  }
  LV.focusId = 'photo-' + cx;
  render();
});
ACT.photoRemove = async a => {
  const cx = a.dataset.cx;
  try {
    if (cx === 'jn') {
      LV2.jn.photoUrl = '';
      LV2.jn.hasPhoto = false;
      LV2.jn.photoErr = 'Photograph removed. Choose another any time, or continue without one.';
    } else {
      await api('/me/photo/remove', {});
      const pj = await api('/me/profile');
      LV2.pf.photo = pj.photo;
      LV2.pf.photoUrl = '';
      LV2.pf.msg = 'Photograph removed.';
    }
  } catch (e) {
    const S2 = cx === 'jn' ? LV2.jn : LV2.pf;
    if (S2) S2.photoErr = e.message;
  }
  render();
};
/* the acknowledgement boxes (wizard, and the banner for people who still need to sign) */
document.addEventListener('change', e => {
  const t = e.target;
  if (!LIVE || !t.dataset || t.dataset.ack === undefined) return;
  const i = +t.dataset.ack;
  if (t.dataset.ackcx === 'jn' && LV2.jn) LV2.jn.acks[i] = t.checked;
  else {
    LV2.wsAcks = LV2.wsAcks || [false, false, false];
    LV2.wsAcks[i] = t.checked;
  }
});
/* banners in the ombuds' workspace: sign the acknowledgements, and confirm the exclusions once a year */
function workBanners(u) {
  if (u.role !== 'ombuds') return '';
  let h = '';
  const W = LV2.wsAcks || [false, false, false];
  if (u.acksNeeded)
    h += `<div class="card stack" role="region" aria-label="Acknowledgements"><h2 style="font-size:1.2rem">Please sign the three acknowledgements</h2><p class="small muted">They are part of onboarding. Tick each one, then sign.</p>${ACKS.map((t, i) => `<label class="choice" style="align-items:flex-start"><input type="checkbox" data-ack="${i}" data-ackcx="ws" ${W[i] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}${LV2.wsAckErr ? `<span class="err" role="alert">${esc(LV2.wsAckErr)}</span>` : ''}<div class="row"><button type="button" class="btn primary" data-act="wsSign">Sign</button></div></div>`;
  if (u.exclDue && LV2.pf && LV2.pf.live) {
    const L = LV2.pf.live,
      ex = [
        L.speaks === 'women' ? 'You speak with women only' : 'You speak with anyone',
        L.exR.length
          ? 'You will not take matters from: ' + L.exR.map(r => (REG[r] ? REG[r].label : r)).join('; ')
          : 'No regions excluded',
        L.exT.length ? 'You will not take on: ' + L.exT.join('; ') : 'No subjects excluded',
      ];
    h += `<div class="callout warn" role="region" aria-label="Yearly confirmation of exclusions"><b class="t">${u.exclDeclared ? 'Time for your yearly confirmation' : 'Please confirm your exclusions'}</b>Your exclusions are published on your profile, so please check they are still right.<ul style="margin:.4rem 0 .6rem 1.1rem">${ex.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="row"><button type="button" class="btn primary" data-act="wsDeclare">They are current</button><button type="button" class="btn" data-act="lvTab" data-t="prof">Change them</button></div></div>`;
  }
  return h ? `<div class="stack">${h}</div>` : '';
}
ACT.wsSign = async () => {
  const W = LV2.wsAcks || [false, false, false];
  if (!W.every(Boolean)) {
    LV2.wsAckErr = 'Please tick all three acknowledgements.';
    render();
    return;
  }
  try {
    await api('/me/acks', { acks: W });
    LV2.wsAckErr = '';
    LV2.wsAcks = [false, false, false];
    const u = await api('/me');
    LV.me = u.user;
  } catch (e) {
    LV2.wsAckErr = e.message;
  }
  render();
};
ACT.wsDeclare = async () => {
  try {
    await api('/me/declare-exclusions', {});
    const u = await api('/me');
    LV.me = u.user;
  } catch (e) {
    alert(e.message);
  }
  render();
};
/* the photograph row in a review: the picture now, and the one proposed (admin only, never public until approved) */
function photoReviewRow(o, first) {
  const img = w =>
    `<img class="avatar" style="width:72px;height:72px" src="/api/admin/photo?id=${encodeURIComponent(o.id)}&which=${w}&v=${Date.now()}" alt="${w === 'new' ? 'Proposed' : 'Current'} photograph of ${esc(o.name || '')}" width="72" height="72">`;
  return `<tr><td><b>Photograph</b></td><td class="n">${first || !o.hasPhoto ? '—' : img('cur')}</td><td class="y">${img(o.photoPending ? 'new' : 'cur')}</td></tr>`;
}

/* small helpers the admin screens share (kept here so the live page does not need the demo console's script) */
const barRow = (label, v, max, cls = '', txt) =>
  `<div class="bar2"><span>${esc(label)}</span><div class="tr"><i class="${cls}" style="width:${Math.min(100, max ? (100 * v) / max : 0)}%"></i></div><span class="v">${txt ?? v}</span></div>`;
const fmtDay = ms => fmtL(ms, 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
