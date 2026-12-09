/* ===== Live mode: the same interface, backed by the server and SQLite =====
   Runs only when the page was served by the API (see boot.js). Everything here replaces a piece of the demo with a real call.
   The visitor still has no account: their only key is the ticket link, held in the address, never in a cookie. */
const LACT = {}; // live-mode versions of handlers the demo also has; installed at the bottom behind a LIVE check
const LV = {
  panelAt: 0,
  tk: {},
  me: undefined,
  mt: 'conv',
  bk: null,
  av: null,
  avDirty: false,
  avMsg: '',
  avErr: '',
  avBusy: false,
  msg: '',
  q: {},
  signin: { err: '', busy: false },
  pw: { err: '', ok: false, busy: false },
  lastRoute: null,
  focusId: null,
  loadErr: '',
};
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const unhm = s => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s || '');
  return m ? +m[1] * 60 + +m[2] : null;
};
const deepCopy = o => JSON.parse(JSON.stringify(o));

async function api(path, body, method) {
  const opts = {
    method: method || (body ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
  };
  if (body) opts.body = JSON.stringify(body);
  let r;
  try {
    r = await fetch('/api' + path, opts);
  } catch (e) {
    const er = new Error('We could not reach the server. Check your connection and try again.');
    er.status = 0;
    throw er;
  }
  let j = null;
  try {
    j = await r.json();
  } catch (e) {}
  if (!r.ok) {
    const er = new Error((j && j.error) || 'Something went wrong. Please try again.');
    er.status = r.status;
    er.code = j && j.code;
    throw er;
  }
  return j;
}

/* ---------- anonymous counters: collected in the browser and sent in small batches, never one per click ---------- */
function liveCount(k, n = 1) {
  LV.q[k] = (LV.q[k] || 0) + n;
}
function liveFlush() {
  if (!LIVE) return;
  const c = LV.q;
  if (!Object.keys(c).length) return;
  LV.q = {};
  try {
    fetch('/api/counters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ c }),
      keepalive: true,
    }).catch(() => {});
  } catch (e) {}
}
setInterval(liveFlush, 45000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') liveFlush();
  else if (LIVE && Date.now() - LV.panelAt > 120000) refreshPanel().then(() => render());
});
addEventListener('pagehide', liveFlush);

/* ---------- the panel ---------- */
async function loadPanel() {
  const j = await api('/panel');
  OMBUDS.length = 0;
  Object.keys(OM).forEach(k => delete OM[k]);
  j.ombuds.forEach(o => {
    OMBUDS.push(o);
    OM[o.id] = o;
  });
  const known = (S.rot || []).filter(id => OM[id]),
    fresh = OMBUDS.map(o => o.id).filter(id => !known.includes(id));
  S.rot = known.concat(fresh.sort(() => Math.random() - 0.5));
  if (S.flow && S.flow.list && S.flow.list.length) S.flow.list = S.flow.list.map(o => OM[o.id]).filter(Boolean);
  LV.panelAt = Date.now();
  LV.loadErr = '';
}
async function refreshPanel() {
  try {
    await loadPanel();
  } catch (e) {
    LV.loadErr = e.message;
  }
}

async function liveStart() {
  const app = $('#app');
  app.innerHTML = '<div class="wrap" style="padding:3rem 0"><p class="muted" role="status">Loading…</p></div>';
  /* One small request decides everything the first screen needs (and doubles as the "is the server there?" check). The panel, which only the
     booking pages need, is fetched in the same breath for those pages and in the background for all the others. */
  const needsPanel =
    !/^(home|how|think|serve|contact|urgent|privacy|terms|stories|signin|me|admin|survey|survey3|ticket\/|join\/)/.test(
      route()
    );
  let cf;
  try {
    const m = document.querySelector('meta[name="resolve-config"]');
    cf = m ? JSON.parse(m.content) : await api('/auth/config');
    LIVE = true;
  } catch (e) {
    LIVE = false;
    render();
    return;
  }
  LV.google = cf.google;
  LV.mail = cf.mail;
  LV.survey = cf.survey || 'ten';
  LV.surveys = cf.surveys || null;
  document.body.classList.add('live');
  try {
    S.device.surveyDone = JSON.parse(localStorage.getItem('rs_sv') || '{}');
  } catch (e) {}
  liveCount('s_arrive');
  const pnl = refreshPanel();
  if (needsPanel) await pnl;
  else
    pnl.then(() => {
      if (/^book/.test(route()) || LV.panelLate) render();
    });
  render();
}

/* ---------- drawing ---------- */
const _render = render;
const TITLES = {
  survey3: 'Three weeks on',
  admin: 'Onboarding (admin)',
  home: 'ISKCON Resolve',
  book: 'Book a conversation',
  how: 'How it works',
  think: 'Work out your options',
  serve: 'Serve as an ombuds',
  contact: 'Contact',
  urgent: 'Urgent help',
  privacy: 'Privacy, in plain words',
  'privacy-policy': 'Privacy Policy',
  terms: 'Terms of Service',
  stories: 'Stories',
  survey: 'Survey',
  signin: 'Ombuds sign in',
  me: 'Your workspace',
};
render = function () {
  if (!LIVE) return _render();
  const full = route(),
    r = full.split('?')[0],
    app = $('#app');
  if (!app) return;
  LV.qs = new URLSearchParams(full.split('?')[1] || '');
  if (r.startsWith('again/')) {
    againRoute(r.slice(6));
    return;
  }
  const staff = r === 'signin' || r === 'me' || r === 'admin' || r.startsWith('join/') || r.startsWith('staff');
  if (S.flow && ['conn', 'time', 'confirm'].includes(S.flow.step) && !OM[S.flow.ombudsId]) S.flow.step = 'pick';
  app.innerHTML = staff ? liveStaffView(r) : siteView(r);
  paintModal();
  fixHeadings();
  document.title =
    (isTicket(r) ? 'Your ticket' : TITLES[r] || 'ISKCON Resolve') + (r === 'home' ? '' : ' · ISKCON Resolve');
  if (LV.lastRoute !== r) {
    LV.lastRoute = r;
    const h = app.querySelector('h1');
    if (h) {
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    }
  } else if (LV.focusId) {
    const el = document.getElementById(LV.focusId);
    if (el) el.focus();
  }
  LV.focusId = null;
};
const loadingBlock = (what = 'Loading') =>
  `<div class="stack-lg" style="max-width:640px"><h1 class="sr">${what}</h1><p class="muted" role="status"><span class="spin" aria-hidden="true"></span> ${what}…</p></div>`;

/* The link in the morning-after email: straight to the times of the person you spoke with. Carries no booking reference, so it links to nothing. */
function againRoute(id) {
  const o = OM[id],
    f = freshFlow();
  f.q.lang = S.lang || 'en';
  f.q.gender = 'np';
  f.door = 'browse';
  f.connection = 'none';
  if (o) {
    f.ombudsId = o.id;
    f.list = [o];
    f.step = 'time';
    f.d.lang = o.langs.includes(f.q.lang) ? f.q.lang : o.langs[0];
  }
  S.flow = f;
  history.replaceState(null, '', location.pathname + location.search + '#book');
  render();
  if (!o) modal('<p>This person is not taking new bookings right now. Please choose someone else.</p>');
}

/* ---------- booking flow overrides ---------- */
LACT.backPick = () => {
  const f = S.flow;
  if (f.resched) {
    const tk = f.resched;
    S.flow = freshFlow();
    go('ticket/' + tk);
    return;
  }
  f.step = 'pick';
  render();
};
const _slot = ACT.slot; // the demo's own handler, still used for ordinary (non-reschedule) slot picks
LACT.slot = async a => {
  const f = S.flow;
  if (!f.resched) return _slot(a);
  const tk = f.resched;
  f.busy = true;
  try {
    const j = await api('/ticket/reschedule', { token: tk, slot: +a.dataset.s });
    LV.tk[tk] = {
      s: 'ok',
      d: j.ticket,
      notice: 'Your booking has been moved to the new time. Your video link is unchanged.',
    };
    S.flow = freshFlow();
    go('ticket/' + tk);
    window.scrollTo(0, 0);
  } catch (e) {
    f.busy = false;
    if (e.code === 'taken') {
      await refreshPanel();
      render();
      modal('<p><b>That time was just taken.</b> Please choose another.</p>');
    } else modal('<p>' + esc(e.message) + '</p>');
  }
};
LACT.book = async () => {
  const f = S.flow,
    d = f.d;
  if (f.busy) return;
  f.err = {};
  if (!d.trainee) {
    f.err.trainee = 'Please choose one. Either answer is fine.';
    render();
    return;
  }
  const o = OM[f.ombudsId];
  if (!o) {
    f.step = 'pick';
    render();
    return;
  }
  const lang = d.lang || (o.langs.includes(f.q.lang) ? f.q.lang : o.langs[0]),
    region = d.region !== '' ? d.region : f.q.region || '';
  const em = (d.cemail || '').trim();
  if (em && !/^[^\s@<>",;:\\]+@[^\s@<>",;:\\]+\.[^\s@<>",;:\\]{2,}$/.test(em)) {
    f.err.cemail = 'That does not look like an email address. Check it, or leave it blank.';
    render();
    const el = document.getElementById('d-cemail');
    if (el) el.focus();
    return;
  }
  f.busy = true;
  render();
  try {
    let tzn = 'UTC';
    try {
      tzn = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (e) {}
    const j = await api('/book', {
      ombudsId: o.id,
      slot: f.slot,
      lang,
      region,
      camOff: d.camOff,
      trainee: d.trainee,
      joining: d.joining,
      connection: f.connection || 'none',
      door: f.door,
      heard: d.heard,
      uiLang: S.lang,
      contact: em ? { name: (d.cname || '').trim(), email: em, plain: d.cplain !== false, tz: tzn } : undefined,
    });
    const lg = f.q.lang;
    S.flow = freshFlow();
    S.flow.q.lang = lg;
    LV.tk[j.token] = { s: 'ok', d: j.ticket, fresh: true };
    liveFlush();
    go('ticket/' + j.token);
    window.scrollTo(0, 0);
  } catch (e) {
    f.busy = false;
    if (e.code === 'taken' || e.code === 'gone') {
      await refreshPanel();
      f.err = {};
      f.step = OM[f.ombudsId] ? 'time' : 'pick';
      render();
      modal('<p><b>That time was just taken.</b> Please choose another.</p>');
    } else {
      f.err.book = e.message;
      render();
    }
  }
};

/* ---------- the ticket ---------- */
async function loadTicket(tk) {
  try {
    const j = await api('/ticket', { token: tk });
    LV.tk[tk] = { s: 'ok', d: j.ticket };
  } catch (e) {
    LV.tk[tk] = { s: e.status === 404 ? 'gone' : 'error', err: e.message };
  }
  if (route() === 'ticket/' + tk) render();
}
const surveyDone = tk => !!S.device.surveyDone[th(tk)];
const markSurvey = tk => {
  S.device.surveyDone[th(tk)] = true;
  try {
    localStorage.setItem('rs_sv', JSON.stringify(S.device.surveyDone));
  } catch (e) {}
};
const untilText = ms => {
  const m = Math.round(ms / 60000);
  if (m <= 0) return 'now';
  if (m < 60) return m + ' minutes';
  const h = Math.floor(m / 60);
  if (h < 48) return h + ' hour' + (h === 1 ? '' : 's') + (m % 60 && h < 6 ? ' ' + (m % 60) + ' min' : '');
  return Math.round(h / 24) + ' days';
};
function icsLive(d, tk) {
  const p = n => String(n).padStart(2, '0'),
    f = ms => {
      const x = new Date(ms);
      return (
        x.getUTCFullYear() +
        p(x.getUTCMonth() + 1) +
        p(x.getUTCDate()) +
        'T' +
        p(x.getUTCHours()) +
        p(x.getUTCMinutes()) +
        '00Z'
      );
    };
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ISKCON Resolve//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + d.id + '@resolve',
    'DTSTAMP:' + f(Date.now()),
    'DTSTART:' + f(d.slot),
    'DTEND:' + f(d.slot + SLOT * 60000),
    'SUMMARY:Conversation',
    'DESCRIPTION:Join: ' + d.meetUrl,
    'URL:' + d.meetUrl,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Conversation in 30 minutes',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
const livePTicket = function (tk) {
  const e = LV.tk[tk];
  if (!e) {
    LV.tk[tk] = { s: 'loading' };
    loadTicket(tk);
    return loadingBlock('Opening your ticket');
  }
  if (e.s === 'loading') return loadingBlock('Opening your ticket');
  if (e.s === 'error')
    return `<div class="stack-lg" style="max-width:640px"><h1>We could not open your ticket.</h1><div class="callout bad" role="alert">${esc(e.err)}</div><div class="row"><button class="btn primary" data-act="retryTicket" data-t="${esc(tk)}">Try again</button></div></div>`;
  if (e.s === 'gone')
    return `<div class="stack-lg" style="max-width:640px"><h1>We cannot find this ticket.</h1><p>It may have been cancelled or deleted, or the link may have been copied incompletely. Tickets are deleted 30 days after your last conversation, and we cannot recover one: we do not know who it belongs to.</p><div class="row"><a class="btn primary" href="#book">Book a conversation</a></div></div>`;
  const d = e.d,
    o = d.ombuds || { name: 'your ombuds', g: 'm', off: 0, tz: '' },
    first = o.name.split(' ')[0],
    he = o.g === 'm' ? 'he' : 'she';
  const notice = e.notice ? `<div class="callout ok" role="status"><b class="t">Done</b>${esc(e.notice)}</div>` : '';
  const rows = `<table class="kept"><tbody><tr><td>${esc(d.id)}</td><td class="y">${esc(o.name)}, the time, camera ${d.camOff ? 'off' : 'on'}, trainee ${d.trainee === 'yes' ? 'yes' : 'no'}, joining: ${esc(d.joining)}. The exact time is deleted 30 days after your last conversation.</td></tr><tr><td>${esc(d.userId)}</td><td class="y">The region (${esc(d.region && REG[d.region] ? REG[d.region].label : 'not given')}) and language (${esc(LANGS[d.lang] || d.lang)}) you chose. Nothing else.</td></tr><tr><td>Counters</td><td class="y">Which door, the connection answer, a few separate tallies</td></tr>${d.email ? `<tr><td>Your email</td><td class="y">${esc(d.email)}, encrypted. Deleted 30 days after your last conversation, or when you remove it.</td></tr>` : ''}<tr><td>Not stored</td><td class="n">${d.email ? 'Your phone number, or why you booked. Never asked.' : 'Your name, email, phone number, or why you booked. Never asked.'}</td></tr></tbody></table>`;
  if (d.state === 'cancelled')
    return `<div class="stack-lg" style="max-width:640px">${notice}<h1>This booking was cancelled.</h1><p>The time has been released. Nothing else was kept.</p><div class="row"><button class="btn primary" data-act="reschedTicket" data-t="${esc(tk)}" data-new="1">Choose another time with ${esc(first)}</button><a class="btn" href="#book">Start again</a></div></div>`;
  if (d.state === 'held' || d.state === 'done') {
    const done = surveyDone(tk);
    return `<div class="stack-lg" style="max-width:700px"><div><h1>After the conversation</h1><p class="muted">During the hour the system does nothing: no recording, no transcript, no AI note-taker.</p></div>
    <div class="card stack"><h2>${done ? 'Thank you for the survey' : 'How did it go?'}</h2>${done ? '<p>Your answers were added with nothing that links them to you or to this booking.</p>' : `<p>${LV.survey === 'spec' ? 'A few short questions, about a minute.' : 'Ten short questions, about two minutes.'} Nobody can tell which answers are yours.</p><div class="row"><button class="btn primary" data-act="openSurvey" data-t="${esc(tk)}">Take the survey</button></div>`}</div>
    <div class="card stack"><h2>Speak with ${esc(first)} again</h2><p>You will not have to explain anything twice, and you can come back as often as is useful. This is a new booking. The system cannot link it to this one, so tell ${esc(first)} you have spoken before.</p><div class="row"><button class="btn" data-act="reschedTicket" data-t="${esc(tk)}" data-new="1">Book another conversation</button></div></div>
    <div class="card stack"><h2>Delete this ticket now</h2><p class="small">It will stop working. If you would like it gone before the 30 days are up, this removes the ticket and the exact time at once.</p><div class="row"><button class="btn danger sm" data-act="deleteTicket" data-t="${esc(tk)}">Delete my ticket</button></div></div></div>`;
  }
  const link = ticketUrl(tk),
    ics = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(icsLive(d, tk)),
    ask = S.flow.confirmCancel === d.id,
    until = d.slot - Date.now();
  const day = fmtL(d.slot, loc(), { weekday: 'long', day: 'numeric', month: 'long' }),
    tm = fmtL(d.slot, loc(), O_T),
    theirs = fmtU(d.slot, o.off, loc(), O_T);
  return `<div class="stack-lg" style="max-width:760px">${notice}<div><h1>You are booked.</h1><p class="muted">With ${esc(o.name)} on <b>${esc(day)}, ${esc(tm)}</b> your time (${esc(myTZ())}). It will be ${esc(theirs)} where ${he} is.</p><p style="margin-top:.5rem"><span class="chip brand">Starts in ${esc(untilText(until))}</span></p></div>
  <div class="callout warn"><b class="t">Keep this link. It is your ticket.</b>${d.email ? `We have also emailed it to <b>${esc(d.email)}</b>. Keep that address or this link: we cannot find either again for you.` : 'We do not know who you are, so we cannot email it to you and we cannot find it again for you. Save it, add it to your calendar, or write it down.'}
   <div class="row" style="margin-top:.7rem;flex-wrap:nowrap"><input id="tkurl" class="mono" readonly value="${esc(link)}" style="flex:1;min-width:0;padding:.55rem;border:1.5px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)" aria-label="Your ticket link"><button class="btn sm primary" data-act="copyTicket">Copy</button></div><span id="copymsg" class="small" role="status"></span>${d.email ? `<div class="row" style="margin-top:.5rem"><button class="btn sm quiet" data-act="removeEmail" data-t="${esc(tk)}">Remove my email address</button><span class="small muted">Your booking stays as it is.</span></div>` : ''}</div>
  <div class="grid g2"><div class="card stack"><h3>Join the conversation</h3>${d.meetUrl ? `<div class="row"><a class="btn primary" href="${esc(d.meetUrl)}" target="_blank" rel="noopener noreferrer">Open the video link</a></div><p class="mono small" id="meetlink" style="word-break:break-all">${esc(d.meetUrl)}</p>` : ''}<p class="small muted">Works from any browser. Nothing to install. Use it at the start time${until > 600000 ? ': it is not needed before then' : ''}. ${d.camOff ? 'You asked to keep your camera off.' : ''}</p></div>
   <div class="card stack"><h3>Add it to your calendar</h3><p class="small muted">A calendar file titled only “Conversation”, with a reminder 30 minutes before. It is made in your browser; nothing is sent anywhere.</p><div class="row"><a class="btn sm" id="icslink" download="conversation.ics" href="${ics}">Download .ics file</a></div></div></div>
  <div class="card"><h3>What will happen</h3><p>${he === 'he' ? 'He' : 'She'} will spend the first few minutes explaining how this works and what ${he} can and cannot do. Then the time is yours. You do not need to have prepared anything, and you do not need to start at the beginning. In the last ten minutes ${he} will set out the options you have, so you leave with something concrete even if nothing is resolved.</p>
   <p style="margin-top:.6rem">If you need help before then, this is not an emergency service. <a href="#urgent">Urgent help</a></p></div>
  <div class="card stack"><h3>Change your mind</h3>${ask ? `<div class="callout"><b class="t">Cancel this booking?</b>You do not have to give a reason, and nobody will ask.<div class="row" style="margin-top:.6rem"><button class="btn danger sm" data-act="cancelTicket" data-t="${esc(tk)}">Yes, cancel it</button><button class="btn sm quiet" data-act="keepTicket">Keep it</button></div></div>` : `<div class="row"><button class="btn sm" data-act="reschedTicket" data-t="${esc(tk)}">Choose another time</button><button class="btn sm danger" data-act="askCancel" data-id="${esc(d.id)}">Cancel</button></div>`}</div>
  <details class="card flat"><summary><b>What is stored about this booking, and what ${esc(first)} receives</b></summary><div class="grid g2" style="margin-top:1rem"><div><h3>What the system stored</h3>${rows}</div><div class="stack"><h3>What ${esc(first)} receives</h3><p class="small">A booking called <b>${esc(d.id)}</b> with the time and a per-booking video link (never a standing personal room). ${d.camOff ? '<b>Camera off</b>, so stay on camera yourself unless asked otherwise. ' : ''}${d.trainee === 'yes' ? 'A trainee may sit in silently. ' : 'No trainee. '}Nothing about the matter, and nothing that says who you are.</p></div></div></details></div>`;
};
LACT.removeEmail = async a => {
  const tk = a.dataset.t;
  a.disabled = true;
  try {
    const j = await api('/ticket/remove-email', { token: tk });
    LV.tk[tk] = {
      s: 'ok',
      d: j.ticket,
      notice: 'Your email address has been removed. Your booking is unchanged, and your ticket link still works.',
    };
    render();
  } catch (e) {
    a.disabled = false;
    modal('<p>' + esc(e.message) + '</p>');
  }
};
LACT.retryTicket = a => {
  LV.tk[a.dataset.t] = undefined;
  render();
};
LACT.cancelTicket = async a => {
  const tk = a.dataset.t;
  a.disabled = true;
  try {
    const j = await api('/ticket/cancel', { token: tk });
    LV.tk[tk] = { s: 'ok', d: j.ticket };
    S.flow.confirmCancel = null;
    render();
  } catch (e) {
    a.disabled = false;
    modal('<p>' + esc(e.message) + '</p>');
  }
};
LACT.deleteTicket = async a => {
  const tk = a.dataset.t;
  a.disabled = true;
  try {
    await api('/ticket/delete', { token: tk });
    LV.tk[tk] = { s: 'gone' };
    render();
    window.scrollTo(0, 0);
  } catch (e) {
    a.disabled = false;
    modal('<p>' + esc(e.message) + '</p>');
  }
};
LACT.reschedTicket = a => {
  const tk = a.dataset.t,
    e = LV.tk[tk];
  if (!e || e.s !== 'ok') return;
  const d = e.d,
    o = d.ombuds && OM[d.ombuds.id];
  if (!o) {
    modal('<p>This person is not taking new bookings right now. Please choose someone else.</p>');
    S.flow = freshFlow();
    go('book');
    return;
  }
  const f = freshFlow();
  f.q.lang = d.lang || 'en';
  f.q.region = d.region || '';
  f.q.gender = 'np';
  f.door = d.door || 'narrow';
  f.ombudsId = o.id;
  f.connection = d.connection || 'none';
  f.list = [o];
  f.step = 'time';
  f.d.region = d.region || '';
  f.d.lang = d.lang || '';
  f.d.camOff = d.camOff;
  f.d.joining = d.joining || 'me';
  f.d.trainee = d.trainee || '';
  if (d.state === 'booked' && !a.dataset.new) f.resched = tk;
  S.flow = f;
  go('book');
  window.scrollTo(0, 0);
};

/* ---------- survey, concern, "nothing suits" ---------- */
LACT.subSurvey = async () => {
  const sv = S.sv,
    n = Object.keys(sv.a).length,
    cm = (sv.comment || '').trim();
  if (!n && !cm) {
    sv.err = 'Please answer at least one question.';
    render();
    return;
  }
  if (PII_RX.test(cm)) {
    sv.err =
      'Your comment looks like it contains an email address or a phone number. Please remove it: this survey is anonymous and we do not want to hold contact details.';
    render();
    return;
  }
  try {
    await api('/survey', { a: sv.a, comment: sv.kind === 'endofcall' ? '' : cm, kind: sv.kind });
    if (sv.ticket) markSurvey(sv.ticket);
    sv.done = true;
    sv.doneKind = sv.kind;
    sv.a = {};
    sv.comment = '';
    sv.err = '';
    render();
    window.scrollTo(0, 0);
  } catch (e) {
    sv.err = e.message;
    render();
  }
};
LACT.sendConcern = async () => {
  const c = S.concern;
  if (!c.cat) {
    c.err = 'Please choose what kind of concern it is.';
    render();
    return;
  }
  if (PII_RX.test(c.text || '')) {
    c.err =
      'Your message looks like it contains an email address or a phone number. Please remove it. This form is anonymous and we do not want to hold contact details.';
    render();
    return;
  }
  try {
    await api('/concern', { cat: c.cat, text: (c.text || '').trim() });
    c.err = '';
    c.sent = true;
    render();
  } catch (e) {
    c.err = e.message;
    render();
  }
};
LACT.sendNoSlot = () => {
  liveCount('unmet_' + Math.max(0, WHY.indexOf(S.noSlot.why)));
  liveFlush();
  S.noSlot.sent = true;
  modal(noSlotHtml());
};

/* ---------- staff: sign in and the ombuds workspace ---------- */
function staffShell(body) {
  const u = LV.me && LV.me.name;
  return `${siteHeader('signin', { login: true, strip: false, right: u ? `<div class="langsel staffbox"><span class="small muted">${esc(u)}</span><button class="btn sm quiet" data-act="openPw">Change password</button><button class="btn sm" data-act="logout">Sign out</button></div>` : null })}
  <main class="page"><div class="wrap">${body}</div></main>`;
}
function liveStaffView(r) {
  if (r.startsWith('join/')) return staffShell(joinView(r.slice(5)));
  if (r === 'admin') return adminGate();
  if (r !== 'signin' && r !== 'me') {
    setTimeout(() => go(LV.me ? 'me' : 'signin'), 0);
    return '';
  }
  if (r === 'signin') {
    if (LV.me) {
      setTimeout(() => go('me'), 0);
      return '';
    }
    return staffShell(signinView());
  }
  if (LV.me === undefined) {
    loadMe();
    return staffShell(loadingBlock('Opening your workspace'));
  }
  if (LV.me === false) {
    setTimeout(() => go('signin'), 0);
    return '';
  }
  if (['admin', 'director'].includes(LV.me.role)) {
    setTimeout(() => go('admin'), 0); // administrators work in the admin panel; there is no separate workspace page for them
    return '';
  }
  return staffShell(meLive());
}
async function loadMe() {
  try {
    const j = await api('/me');
    LV.me = j.user;
  } catch (e) {
    LV.me = false;
  }
  if (LV.me && LV.me.role === 'ombuds') {
    await Promise.all([loadBookings(), loadAvail(), loadProfile()]);
  } else if (LV.me && LV.me.role === 'trainee') {
    await loadProfile();
  }
  render();
}
async function loadBookings() {
  try {
    LV.bk = await api('/me/bookings');
  } catch (e) {
    LV.bk = null;
    LV.msg = e.message;
  }
}
async function loadAvail() {
  try {
    const j = await api('/me/availability');
    LV.av = {
      tpl: deepCopy(j.tpl || {}),
      ovr: deepCopy(j.ovr || {}),
      off: j.off,
      tz: j.tz,
      limit: j.limit || 3,
      next: j.nextSlots || [],
    };
    LV.avDirty = false;
  } catch (e) {
    LV.av = null;
  }
}

function signinView() {
  const s = LV.signin;
  return `<div class="stack-lg" style="max-width:460px;margin-inline:auto"><div><h1>Ombuds sign in</h1><p class="muted">For ombuds and the Administrator. Visitors never sign in: their ticket link is all they need.</p></div>
  <form class="card stack" data-live-form="login" novalidate>
   <div class="field"><label for="si-email">Email</label><input id="si-email" name="email" type="email" autocomplete="username" required inputmode="email" autocapitalize="none" spellcheck="false"></div>
   <div class="field"><label for="si-pw">Password</label><input id="si-pw" name="password" type="password" autocomplete="current-password" required></div>
   <label class="choice"><input type="checkbox" data-showpw="si-pw"><span>Show password</span></label>
   ${s.err || SIGNIN_ERR[LV.qs && LV.qs.get('e')] ? `<div class="callout bad" role="alert">${esc(s.err || SIGNIN_ERR[LV.qs.get('e')])}</div>` : ''}
   <div class="row"><button class="btn primary" type="submit" ${s.busy ? 'disabled aria-busy="true"' : ''}>${s.busy ? 'Signing in…' : 'Sign in'}</button>${LV.google ? '<a class="btn" href="/api/auth/google/start">Continue with Google</a>' : ''}</div>
   <p class="small muted">Forgotten your password? Ask the Administrator to reset it. There is no email service in this system, by design.</p></form></div>`;
}
ACT.logout = async () => {
  try {
    await api('/logout', {});
  } catch (e) {}
  LV.me = false;
  LV.bk = null;
  LV.av = null;
  LV.mt = 'conv';
  go('home');
};

const SIGNIN_ERR = {
  noaccount: 'That Google account does not have an account here. Ask the Administrator to invite you.',
  google: 'Google sign-in did not work. You can use your password instead.',
  cancelled: 'Google sign-in was cancelled.',
};
const meTabs = [
  ['conv', 'Conversations'],
  ['rec', 'Records'],
  ['sched', 'Schedule'],
  ['prof', 'Profile'],
];
const tabsFor = u =>
  u.role === 'trainee'
    ? [
        ['train', 'Training'],
        ['prof', 'Profile'],
      ]
    : u.tiers && u.isMentor
      ? [meTabs[0], meTabs[1], ['ment', 'Mentees'], ...meTabs.slice(2)]
      : meTabs;
function meLive() {
  const u = LV.me,
    staff = u.role === 'admin' || u.role === 'director',
    tabs = staff ? [] : tabsFor(u);
  if (u.role === 'trainee' && !['train', 'prof'].includes(LV.mt)) LV.mt = 'train';
  const intro =
    u.role === 'ombuds'
      ? 'Your conversations, and when you are free.'
      : u.role === 'trainee'
        ? 'Your training, and your mentor.'
        : 'You are signed in as ' + esc(u.role) + '.';
  const body = staff
    ? ''
    : u.role === 'trainee'
      ? LV.mt === 'prof'
        ? profileTab()
        : trainTab()
      : LV.mt === 'rec'
        ? recordsTab()
        : LV.mt === 'ment' && u.isMentor && u.tiers
          ? mentTab()
          : LV.mt === 'sched'
            ? scheduleTab()
            : LV.mt === 'prof'
              ? profileTab()
              : convTab();
  return `<div class="stack-lg"><div><h1>Welcome, ${esc((u.name || '').split(' ')[0] || '')}</h1><p class="muted">${intro}</p></div>
  ${staff ? `<div class="callout"><b class="t">Administrator</b>Invite ombuds, review what they submit, and see who the panel covers. <div class="row" style="margin-top:.6rem"><a class="btn primary" href="#admin">Open onboarding (admin)</a></div></div>` : statusBanner(u) + (u.role === 'ombuds' ? workBanners(u) : '')}
  ${tabs.length ? `<div class="tabs" role="tablist" aria-label="Workspace">${tabs.map(([k, t]) => `<button role="tab" id="tab-${k}" aria-selected="${LV.mt === k}" class="${LV.mt === k ? 'on' : ''}" data-act="lvTab" data-t="${k}">${t}</button>`).join('')}</div>` : ''}
  <div role="tabpanel" aria-labelledby="tab-${LV.mt}">${body}</div></div>`;
}
ACT.lvTab = a => {
  LV.mt = a.dataset.t;
  if (a.dataset.t === 'rec') {
    LV3.data = null;
    LV3.msg = '';
    LV3.form = null;
    LV3.closing = null;
  }
  LV.focusId = 'tab-' + a.dataset.t;
  render();
};

const bkWhen = (c, off) =>
  `${fmtU(c.slot, off, 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, <b>${fmtU(c.slot, off, 'en-GB', O_T)}</b>`;
function bkCard(c, off, past) {
  const bits = [
    c.camOff ? '<span class="chip warn">Camera off: stay on camera yourself</span>' : '',
    c.trainee === 'yes' ? '<span class="chip">Trainee may sit in</span>' : '',
    c.joining === 'one'
      ? '<span class="chip warn">One support person joining</span>'
      : c.joining === 'few'
        ? '<span class="chip warn">A few people joining</span>'
        : '',
    c.connection === 'some' ? '<span class="chip warn">Some connection declared</span>' : '',
    c.connection === 'rather' ? '<span class="chip">Connection: preferred not to say</span>' : '',
  ].join('');
  return `<article class="card stack" style="gap:.6rem"><div class="row between"><div><b>${bkWhen(c, off)}</b><div class="small muted">${esc(c.id)} · ${esc(c.userId)} · speaks ${esc(LANGS[c.lang] || c.lang)} · ${esc(c.region && REG[c.region] ? REG[c.region].label : 'region not given')}</div></div>
   ${past ? `<span class="chip">${c.state === 'held' ? 'Took place' : esc(c.state)}</span>` : c.meetUrl ? `<a class="btn primary sm" href="${esc(c.meetUrl)}" target="_blank" rel="noopener noreferrer">Open video link</a>` : ''}</div>
   ${bits ? `<div class="row" style="gap:.4rem">${bits}</div>` : ''}</article>`;
}
function convTab() {
  const b = LV.bk,
    off = LV.me.off;
  if (!b)
    return `<div class="callout bad" role="alert">${esc(LV.msg || 'We could not load your conversations.')} <button class="btn sm" data-act="lvReload">Try again</button></div>`;
  return `<div class="stack-lg"><section class="stack"><div class="row between"><h2>Upcoming</h2><span class="chip ${b.usedThisMonth >= b.limit ? 'warn' : ''}">${b.usedThisMonth} of ${b.limit} this month</span></div>
   <p class="small muted">Times are shown in your own time zone (${esc(LV.me.tz || '')}). Visitors stay anonymous: you see a number, a language and a region, never a name.</p>
   ${b.upcoming.length ? b.upcoming.map(c => bkCard(c, off)).join('') : `<div class="card flat"><b>No conversations booked yet.</b><p class="small muted" style="margin-top:.3rem">When a visitor books you, it appears here. Open more times under Availability to be found sooner.</p><p style="margin-top:.6rem"><button class="btn sm" data-act="lvTab" data-t="avail">Set my availability</button></p></div>`}</section>
   ${
     b.past.length
       ? `<section class="stack"><h2>Earlier</h2>${b.past
           .slice(0, 20)
           .map(c => bkCard(c, off, true))
           .join('')}</section>`
       : ''
   }</div>`;
}
ACT.lvReload = async () => {
  await loadBookings();
  render();
};

/* Change password: not a page and not a tab. A dialog that opens when someone signed in asks for it (the "Change password" button in the header). */
function pwDialog() {
  const p = LV.pw;
  return `<h2 style="margin:0 0 .6rem">Change your password</h2>
  <form class="stack" data-live-form="password" novalidate>
   <div class="field"><label for="pw-cur">Current password</label><input id="pw-cur" name="current" type="password" autocomplete="current-password" required></div>
   <div class="field"><label for="pw-new">New password</label><input id="pw-new" name="next" type="password" autocomplete="new-password" required minlength="10" aria-describedby="pw-hint"><span id="pw-hint" class="small muted">At least 10 characters. Any other devices will be signed out.</span></div>
   <label class="choice"><input type="checkbox" data-showpw="pw-new"><span>Show new password</span></label>
   ${p.err ? `<div class="callout bad" role="alert">${esc(p.err)}</div>` : ''}${p.ok ? '<div class="callout ok" role="status">Password changed. Any other devices were signed out.</div>' : ''}
   <div class="row"><button class="btn primary" type="submit" ${p.busy ? 'disabled' : ''}>${p.busy ? 'Saving…' : 'Change password'}</button></div></form>
  <p class="small muted">Signed in as ${esc(LV.me && LV.me.email)}.</p>`;
}
ACT.openPw = () => {
  LV.pw = { err: '', ok: false, busy: false };
  S.modal = pwDialog();
  render();
  const f = $('#pw-cur');
  if (f) f.focus();
};

document.addEventListener('submit', async e => {
  const f = e.target.closest && e.target.closest('[data-live-form]');
  if (!f || !LIVE) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(f).entries());
  if (f.dataset.liveForm === 'login') {
    const s = LV.signin;
    if (s.busy) return;
    if (!fd.email || !fd.password) {
      s.err = 'Please enter your email and password.';
      render();
      return;
    }
    s.busy = true;
    s.err = '';
    render();
    try {
      const j = await api('/login', { email: fd.email, password: fd.password });
      LV.me = j.user;
      LV.mt = 'conv';
      s.busy = false;
      if (LV.me.role === 'ombuds') await Promise.all([loadBookings(), loadAvail(), loadProfile()]);
      else if (LV.me.role === 'trainee') await loadProfile();
      go('me');
    } catch (er) {
      s.busy = false;
      s.err = er.message;
      render();
      LV.focusId = 'si-email';
    }
  }
  if (f.dataset.liveForm === 'password') {
    const p = LV.pw;
    if (p.busy) return;
    p.err = '';
    p.ok = false;
    if ((fd.next || '').length < 10) {
      p.err = 'Please choose a password of at least 10 characters.';
      S.modal = pwDialog();
      render();
      return;
    }
    p.busy = true;
    S.modal = pwDialog();
    render();
    try {
      await api('/me/password', { current: fd.current, next: fd.next });
      p.ok = true;
    } catch (er) {
      p.err = er.message;
    }
    p.busy = false;
    S.modal = pwDialog();
    render();
  }
});

/* Install the live handlers. In demo mode (LIVE false) every one of them hands straight back to the original. */
const _pTicket = pTicket;
pTicket = function (tk) {
  return LIVE ? livePTicket(tk) : _pTicket(tk);
};
Object.keys(LACT).forEach(n => {
  const orig = ACT[n];
  ACT[n] = function (a, e) {
    return LIVE ? LACT[n](a, e) : orig && orig(a, e);
  };
});
