/* ===== Visitor site ===== */
/* The one header, used by every page: visitor pages and the staff screens (sign in, workspace, admin) alike, so the menu never changes shape.
   o.login: highlight "Ombuds login"; o.strip: show the urgent notice; o.right: replaces the language selector (signed-in staff: name and Sign out). */
function siteHeader(r, o = {}) {
  const lg = !!(LIVE && (o.login || r === 'signin'));
  const items = [
    ['book', 'nav_talk'],
    ['how', 'nav_how'],
    ['think', 'nav_think'],
    ['serve', 'nav_serve'],
    ['contact', 'nav_contact'],
  ]
    .map(
      ([x, k], i) =>
        `<a href="#${x}" class="${i === 0 ? 'btn primary sm' : ''} ${r === x ? 'on' : ''}" ${r === x ? 'aria-current="page"' : ''}>${t(k)}</a>`
    )
    .join('');
  const login = LIVE
    ? `<a href="#signin" class="navlogin btn primary sm ${lg ? 'on' : ''}" ${lg ? 'aria-current="page"' : ''}>${t('nav_login')}</a>`
    : '';
  const right =
    o.right ||
    `<label class="langsel"><span class="sr">Language</span><select id="langsel" data-model="lang" data-rerender data-focus="langsel" aria-label="Language">${UI_LANGS.map(([k, n]) => `<option value="${k}" ${S.lang === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const strip =
    o.strip && !stripGone()
      ? `<div class="urgentstrip" id="ustrip"><div class="wrap"><span class="ustxt">${t('urgent_strip')} <a href="#urgent">${t('urgent_link')}</a></span><button class="ustrip-x" data-act="closeStrip" aria-label="Dismiss this notice">&times;</button></div></div>`
      : '';
  return `<header class="site"><div class="wrap bar">
    <a class="brand" href="#home"><span class="logo" aria-hidden="true"></span><span class="wordmark"><b>ISKCON</b> <span>RESOLVE</span></span></a>
    <nav class="main" aria-label="Main">${items}${login}</nav>${right}
  </div>${strip}</header>`;
}
function siteView(r) {
  const pages = {
    home: pHome,
    book: pBook,
    how: pHow,
    think: pThink,
    serve: pServe,
    contact: pContact,
    urgent: pUrgent,
    privacy: pPrivacy,
    'privacy-policy': pPrivacyPolicy,
    terms: pTerms,
    stories: pStories,
    survey: () => pSurvey(),
    survey3: () => pSurvey('threeweek'),
  };
  const body = isTicket(r) ? pTicket(r.slice(7)) : (pages[r] || pHome)();
  const note =
    S.lang !== 'en'
      ? `<div class="callout warn small" style="margin-bottom:1.25rem"><b class="t">${LIVE ? 'Translation note' : 'Prototype note'}</b>${LIVE ? 'Only part of this site is translated so far, and those translations are drafts waiting for review by a person. The confidentiality wording stays in English until it has been translated and reviewed.' : 'Only the headline strings are translated here, they are drafts not yet reviewed by a language owner, and the confidentiality wording stays in English until it has been translated and reviewed by a person. The real build localises every string and version-locks the consent copy across all five languages (see Behind the scenes → Build and open questions).'}</div>`
      : '';
  return `${siteHeader(r, { strip: r !== 'urgent' })}
  <main class="page vis"><div class="wrap">${note}${body}</div></main>
  <footer class="site"><div class="wrap"><a href="#stories">Stories</a><a href="#urgent">Urgent help</a><a href="#privacy">Privacy</a><a href="#contact">For referrers</a><a href="#terms">Terms</a><p style="margin-top:.7rem">ISKCON Resolve · confidential ombuds and conflict resolution for the ISKCON community worldwide · established 2002 under charter from the GBC.${LIVE ? '' : ' Prototype with fictional sample people and data.'}</p></div></footer>`;
}

/* ---------- Home (spec 5.1) ---------- */
/* The urgent notice returns on every fresh load or refresh, but once dismissed it stays hidden while the visitor moves between pages (the flag lives in memory only, so a reload clears it). */
let stripDismissed = false;
const stripGone = () => stripDismissed;
ACT.closeStrip = () => {
  stripDismissed = true;
  const e = $('#ustrip');
  if (e) e.remove();
};
ACT.togglePromise = a => {
  const w = $('#promise'),
    on = !w.classList.contains('open');
  w.classList.toggle('open', on);
  a.setAttribute('aria-expanded', on);
};
document.addEventListener('click', e => {
  const w = document.getElementById('promise');
  if (w && w.classList.contains('open') && !w.contains(e.target)) {
    w.classList.remove('open');
    const b = w.querySelector('.info-btn');
    if (b) b.setAttribute('aria-expanded', 'false');
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const w = document.getElementById('promise');
    if (w) w.classList.remove('open');
  }
});
function pHome() {
  return `
 <section class="hero"><h1>${t('hero_h')}</h1>
  <p class="lead">${t('hero_p1')} ${t('hero_p2')}</p>
  <p class="cta"><a class="btn primary" href="#book">${t('cta_find')}</a></p>
  <p class="muted herosmall">${t('hero_p3')}</p>
  <div class="info" id="promise"><button type="button" class="info-btn" data-act="togglePromise" aria-expanded="false" aria-controls="prom"><span class="i" aria-hidden="true">i</span>${t('conf_h')}</button>
   <div class="pop" id="prom" role="region" aria-label="${t('conf_h')}"><p>${t('conf_p1')}</p><p class="limit">${t('conf_p2')}</p></div></div></section>
 <section class="sec home"><h2>Established 2002, under charter from the GBC</h2><p>Independent of temple management. Our director founded the ombuds programmes at the US Department of the Interior and at Ashoka University, serves on the board of the International Ombudsman Association, and has trained over 400 mediators.</p></section>
 <section class="sec home"><div class="cols3 pillars">
  <div><h3>You choose who you speak to</h3><p>See the whole panel, with their languages, where they are, and the communities they will not take matters from. Pick whoever feels right.</p></div>
  <div><h3>In your language, all the way through</h3><p>Choose a language at the top of the page and everything follows — the booking screens and your ticket. And you choose separately what language you want to speak in.</p></div>
  <div><h3>Nothing happens unless you decide it should</h3><p>An ombuds cannot rule on anything or make anyone do anything. That is what makes it safe to tell them things.</p></div></div></section>
 <section class="sec home"><div class="intro"><h2>${LIVE && LV.mail ? 'If you would rather we never knew who you were.' : 'We never ask who you are.'}</h2>
   <p>${LIVE && LV.mail ? 'Some people are comfortable using their own name. Others are not, and have good reasons. Both are fine here, and you do not have to explain which you are.' : 'Some people are comfortable using their own name. Others are not, and have good reasons. Here you do not have to choose: there is nowhere to type a name, an email address or a phone number.'}</p></div>
  <div class="cardrow">${LIVE && LV.mail ? '<div class="card"><b>Any name will do.</b> Invent one. We will use it, and we will not ask. A name and an email address are optional: you only need them if you want your ticket and reminders by email.</div>' : '<div class="card"><b>No name, no email, no phone.</b> We ask only which part of the world you are in and which language you would like to speak. Nothing else identifies you.</div>'}
   ${LIVE && LV.mail ? '<div class="card"><b>Make a new email address.</b> If you would like emails, and yours has your name in it, open a free one somewhere. Two minutes, nothing connected to you, used only for this. Or skip email: your private ticket link holds your booking, a calendar file and the video link.</div>' : '<div class="card"><b>A private link instead of an email.</b> When you book you get a ticket link. It holds your booking, a calendar file and the video link. It stays on your device. We cannot send it to you, so we cannot lose it to anyone else.</div>'}
   <div class="card"><b>Stay off camera.</b> Say so when you book. Your ombuds will know beforehand, and will stay on camera themselves unless you ask otherwise — so you are not speaking into the dark.</div>
   </div><p class="small muted note">${LIVE && LV.mail ? 'One practical thing: if you use a made-up name and a new address, keep that address. It is the only way back to your conversation if you want a second one. And keep your ticket link too.' : 'One practical thing: keep your ticket link. It is the only way back to your booking, and we have no way to find it for you.'}</p></section>`;
}

/* ---------- How it works (spec 5.2) ---------- */
function pHow() {
  return `<div class="stack-lg" style="max-width:760px"><div class="stack"><h1>It is an unfamiliar word for a simple thing.</h1>
 <p>An ombuds sits outside the structure. They do not work for your temple, your authority, or the person you are in conflict with. They do not work for the people who might investigate it either.</p>
 <p>Their job is to listen properly, help you see the situation more clearly, and set out what you could do next — including options you had not thought of, and the ones that involve doing nothing for now.</p></div>
 <div class="grid g2"><div class="card"><h3>What they will do</h3><ul><li>Listen, without needing you to prove anything.</li><li>Ask questions that help you think, not questions that build a case.</li><li>Explain what happens on each path available to you.</li><li>Tell you honestly if something is outside what they can help with.</li></ul></div>
 <div class="card"><h3>What they will not do</h3><ul><li>Investigate, gather evidence, or speak to anyone else.</li><li>Take sides, including yours.</li><li>Report to temple leadership, or to anyone.</li><li>Decide what happens next.</li></ul></div></div>
 <p>That last one matters most. People sometimes arrive hoping an ombuds will rule on things. They cannot. What they can do is make sure you know exactly what your choices are before you make one.</p>
 <section><h2>The four principles</h2><div class="grid g2" style="margin-top:.8rem">${[
   ['Independence', 'We sit outside the management chain. We are not an arm of temple leadership.'],
   ['Impartiality', 'We are for fair process, not for either side.'],
   ['Confidentiality', 'We do not disclose, and ISKCON cannot make us. Including our own director.'],
   ['Informality', 'No investigations, no records kept on ISKCON’s behalf, no binding decisions.'],
 ]
   .map(([a, b]) => `<div class="card flat"><b>${a}.</b> ${b}</div>`)
   .join(
     ''
   )}</div><p class="muted" style="margin-top:.8rem">Speaking with an ombuds is voluntary. Nobody should ever be required to.</p></section>
 <section><h2>Questions people ask</h2>${[
   [
     'Who will know what I say — or that I came here at all?',
     'Nobody. We keep no record that identifies you. Your ombuds keeps private notes while your matter is live and destroys them when it closes. We never ask for your name, email or phone number. What the system keeps is a number for you (anonymous-user-N), a number for the contact, your region and language, and the time. Thirty days after your last conversation the exact time is deleted too' +
       (LIVE && LV.mail ? ', and so is any email address you chose to give.' : '.'),
   ],
   [
     'Can I do this in my own language?',
     'Yes. Choose a language at the top of any page and the whole site follows — the questions, the booking screens and your ticket' +
       (LIVE && LV.mail ? ', and any email we send' : '') +
       '. What language you want to speak in is asked separately, because for many people it is not the same one.',
   ],
   [
     'Can I do this without you knowing who I am?',
     LIVE && LV.mail
       ? 'Yes, completely. You are never required to give a name, an email address or a phone number. If you would like your ticket by email, give any name you like, including one you invent, and a new address that has nothing to do with you. You can also tick the box at booking to keep your camera off. Nothing you give us is checked against anything, and your ombuds will not know who you are until you choose to tell them.'
       : 'Yes, completely. You are never asked for a name, an email address or a phone number, so there is nothing to invent. You can also tick the box at booking to keep your camera off. Your ombuds will not know who you are until you choose to tell them.',
   ],
   [
     'What happens afterwards?',
     'Whatever you decide. Most people leave with a clearer sense of their options and take a few weeks to think. Your ticket page then offers a short survey about how it went, and a way back to the same person. ' +
       (LIVE && LV.mail
         ? 'If you gave an email address, you will get one email the next morning with two links, and nothing else. If you did not, we cannot write to you, so nothing will arrive unasked.'
         : 'We cannot write to you, so nothing will arrive unasked.') +
       ' There is no limit on how many times you come back.',
   ],
   [
     'I am worried I might get emotional.',
     'Most people do. It is an hour about something that has probably been sitting with you for a long time. There is nothing to apologise for, and your ombuds will not be surprised.',
   ],
   [
     'My situation is complicated. I do not know where to begin.',
     'Then begin anywhere. You do not need to start at the beginning or tell it in order. Working out the shape of it is part of what the conversation is for.',
   ],
 ]
   .map(
     ([q, a]) =>
       `<details class="card" style="margin-top:.6rem"><summary><b>${q}</b></summary><p style="margin-top:.6rem">${a}</p></details>`
   )
   .join('')}</section>
 <section><h2>If a conversation is not enough</h2><div class="grid g2" style="margin-top:.8rem"><div class="card"><h3>Mediation</h3><p>Both of you, in a conversation held by someone impartial, usually more than once. Voluntary: either of you can stop at any point, and declining is not held against you.</p><p style="margin-top:.5rem"><b>Who decides:</b> you both do. The mediator holds the process, never the outcome. If you reach an agreement, you write it. If you do not, nothing is imposed.</p></div>
  <div class="card"><h3>Arbitration</h3><p>Both sides present their case and a third person decides the outcome. This is different from everything else on this page, and it is worth being clear how.</p><p style="margin-top:.5rem"><b>Who decides:</b> the arbitrator. You agree in advance to accept what they decide. A record of that decision exists, because somebody has to be able to act on it. It is not confidential in the way an ombuds conversation is.</p><p style="margin-top:.5rem">It suits situations that genuinely need a ruling and cannot get one any other way. It suits almost nothing else.</p></div></div>
  <div class="card flat" style="margin-top:.8rem"><h3>Something else entirely</h3><p>Sometimes the right route is outside ISKCON altogether: a child protection authority, a lawyer, a doctor, a civil body. Your ombuds will say so plainly if that is what they think, and help you work out how to get there.</p></div></section>
 <p><a class="btn primary" href="#book">${t('cta_find')}</a></p></div>`;
}

/* ---------- Booking flow (spec 2.2, 5.3) ---------- */
const initial = o => [...o.name][0];
const kvPairs = h =>
  h.replace(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g, '<div class="kv"><dt>$1</dt><dd>$2</dd></div>'); // each label and its value travel together, so they can sit in columns
function profileCard(o, choose) {
  const free = freeWithin(o);
  return kvPairs(`<article class="profile">${o.photo ? `<img class="avatar" src="/api/photo?id=${encodeURIComponent(o.id)}&v=${o.photo}" alt="" width="72" height="72" loading="lazy" decoding="async">` : o.previewPhoto ? `<img class="avatar" src="${esc(o.previewPhoto)}" alt="" width="72" height="72">` : `<div class="avatar" style="background:${o.col}" aria-hidden="true">${esc(initial(o))}</div>`}<div>
   <div class="row between"><h3>${esc(o.name)}</h3><span class="chip ${free ? '' : 'warn'}">${free ? `Usually free within ${free} days` : 'No times in the next 5 weeks'}</span></div>
   <div class="row" style="gap:.35rem;margin-top:.35rem">${o.langs.map(l => `<span class="chip brand">${LANGS[l]}</span>`).join('')}</div>${choose && S.flow && S.flow.door === 'narrow' && fitsConcern(o, S.flow.q.concern) ? `<div class="row" style="margin-top:.4rem"><span class="chip ok">★ Has experience with ${esc(CATS[+S.flow.q.concern][0])}</span></div>` : ''}
   <p class="bio">“${esc(o.bio)}”</p>
   <dl><dt>Based in</dt><dd>${esc((REG[o.reg] || { label: '—' }).label)}${o.show && o.show.city && o.city ? ', ' + esc(o.city) : ''}</dd>
   <dt>Speaks with</dt><dd>${o.speaks === 'women' ? 'Women' : 'Anyone'}</dd>
   ${
     o.expCats && o.expCats.length
       ? `<dt>Experience with</dt><dd>${o.expCats
           .filter(i => CATS[i])
           .map(i => esc(CATS[i][0]))
           .join('; ')}</dd>`
       : ''
   }${o.skills && o.skills.length ? `<dt>Strengths</dt><dd>${o.skills.map(esc).join('; ')}</dd>` : ''}${o.domains && o.domains.length ? `<dt>Background</dt><dd>${o.domains.map(esc).join('; ')}</dd>` : ''}${o.yrs ? `<dt>Experience</dt><dd>${esc(o.yrs)} years as a practising devotee${o.oyrs && o.oyrs !== 'none' ? '; ' + esc(o.oyrs) + ' years helping people through disputes' : '; new to this kind of work'}</dd>` : ''}${o.show && o.show.seva && o.seva ? `<dt>Role in ISKCON</dt><dd>${esc(o.seva)}</dd>` : ''}${o.show && o.show.temple && o.temple ? `<dt>Temple</dt><dd>${esc(o.temple)}</dd>` : ''}
   <dt>Will not take matters from</dt><dd>${o.exR.map(r => REG[r].label).join('; ') || '—'}</dd>
   <dt>Will not take matters about</dt><dd>${o.exT.join('; ') || '—'}</dd></dl>
   ${choose ? `<div class="acts"><button class="btn primary" data-act="choose" data-id="${o.id}">Choose ${esc(o.name.split(' ')[0])}</button></div>` : ''}</div></article>`);
}

function pBook() {
  const f = S.flow,
    idx = { door: 0, q: 0, pick: 1, conn: 1, time: 2, confirm: 3 }[f.step] ?? 4;
  const labels = ['Start', 'Choose a person', 'Choose a time', 'Confirm'];
  const views = { door: vDoor, q: vQ, pick: vPick, conn: vConn, time: vTime, confirm: vConfirm };
  return `<ol class="stepsbar" aria-label="Progress">${labels.map((l, i) => `<li class="${i === idx ? 'on' : i < idx ? 'done' : ''}" ${i === idx ? 'aria-current="step"' : ''}>${l}</li>`).join('')}</ol>${(views[f.step] || vDoor)()}`;
}
function vDoor() {
  return `<div class="stack-lg"><h1>${t('door_h')}</h1>
 <div class="doors"><button class="door" data-act="door" data-d="browse"><h3>${t('door_see_h')}</h3><span>${t('door_see')}</span></button>
 <button class="door" data-act="door" data-d="narrow"><h3>${t('door_narrow_h')}</h3><span>${t('door_narrow')}</span></button></div>
 <div class="callout"><b class="t">What we will not ask</b>${t('door_note')}</div>
 <p class="small muted">Both doors are styled identically on purpose. The system only records which one you used, and whether it ended in a booking. That answer decides, at six months, whether the guided questionnaire earns its place.</p></div>`;
}
ACT.door = a => {
  const f = S.flow;
  f.door = a.dataset.d;
  cnt('door_' + f.door);
  stage('s_door');
  if (f.door === 'browse') {
    f.list = S.rot.map(id => OM[id]).filter(isLive);
    f.step = 'pick';
  } else f.step = 'q';
  render();
  window.scrollTo(0, 0);
};

function vQ() {
  const f = S.flow,
    q = f.q;
  return `<div class="stack-lg" style="max-width:640px"><h1>Three questions</h1>
 <p class="muted">The people who fit are worked out on your own device. Nothing you choose here leaves it.</p>
 <div class="field"><label for="q1">${t('q1')}</label><select id="q1" data-model="flow.q.lang">${Object.entries(LANGS)
   .map(([k, n]) => `<option value="${k}" ${q.lang === k ? 'selected' : ''}>${n}</option>`)
   .join('')}</select></div>
 <div class="field"><label for="q2">${t('q2')}</label><select id="q2" data-model="flow.q.region"><option value="">Choose…</option>${REGIONS.map(r => `<option value="${r.id}" ${q.region === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}</select>${f.err.region ? `<span class="err">${f.err.region}</span>` : ''}</div>
 <fieldset class="fset"><legend class="legend">${t('q3')}</legend><div class="choices" style="margin-top:.5rem">${[
   ['m', 'man'],
   ['f', 'woman'],
   ['np', 'nopref'],
 ]
   .map(
     ([v, k]) =>
       `<label class="choice"><input type="radio" name="q3" value="${v}" data-model="flow.q.gender" ${q.gender === v ? 'checked' : ''}><span>${t(k)}</span></label>`
   )
   .join('')}</div>${f.err.gender ? `<span class="err">${f.err.gender}</span>` : ''}</fieldset>
 <section class="card stack optq" aria-labelledby="optq-h"><div><h2 id="optq-h" style="font-size:1.2rem">Two optional questions</h2><p class="small muted">They help us suggest the right person and understand who the service reaches. You can skip both.</p></div>
  <fieldset class="fs"><legend class="legend">Roughly, what kind of concern is it?</legend><p class="small muted">Pick the closest. This only changes the order people are shown in: nobody is hidden. We never ask what happened, and your choice is not saved with your booking.</p>
   <div class="choices" style="margin-top:.4rem">${[['', 'Prefer not to say']]
     .concat(CATS.map((c, i) => [String(i), c[0]]))
     .map(
       ([v, l]) =>
         `<label class="choice"><input type="radio" name="q4" value="${v}" data-model="flow.q.concern" ${String(q.concern) === v ? 'checked' : ''}><span>${l}</span></label>`
     )
     .join('')}</div></fieldset>
  <fieldset class="fs"><legend class="legend">Is this the first time you have spoken to an ombuds?</legend><div class="choices" style="margin-top:.4rem">${[
    ['yes', 'Yes, the first time'],
    ['no', 'No, I have before'],
    ['', 'Prefer not to say'],
  ]
    .map(
      ([v, l]) =>
        `<label class="choice"><input type="radio" name="q5" value="${v}" data-model="flow.q.first" ${q.first === v ? 'checked' : ''}><span>${l}</span></label>`
    )
    .join('')}</div></fieldset></section>
 <div class="row"><button class="btn quiet" data-act="toDoor">${t('back')}</button><button class="btn primary" data-act="match">Show me the people who fit</button><button class="btn" data-act="assign">Choose someone for me</button></div>
 <p class="small muted">“Choose someone for me” suggests one person: whoever fits what you asked for and is free soonest, with a little experience in your kind of concern first if you said. You can still pick someone else.</p></div>`;
}
ACT.toDoor = () => {
  S.flow.step = 'door';
  S.flow.err = {};
  render();
};
ACT.match = () => doMatch(false);
ACT.assign = () => doMatch(true);
/* The best fit among the people who match, who has a free time soonest. Experience first if the visitor named a kind of concern. Runs on the device. */
function pickAssigned(list, c) {
  const cs = list
    .map((o, i) => ({ o, i, fit: fitsConcern(o, c) ? 1 : 0, t: slotsFor(o)[0] || Infinity }))
    .filter(x => x.t < Infinity);
  if (!cs.length) return null;
  cs.sort((a, b) => b.fit - a.fit || a.t - b.t || a.i - b.i);
  return cs[0].o;
}
function doMatch(assign) {
  const f = S.flow,
    q = f.q;
  f.err = {};
  f.assigned = false;
  if (!q.region) f.err.region = 'Please choose the nearest region.';
  if (!q.gender) f.err.gender = 'Please choose one — “No preference” is a fine answer.';
  if (Object.keys(f.err).length) {
    render();
    return;
  }
  const before = NET; // acceptance test 6: no request may leave the browser while matching
  f.list = OMBUDS.filter(
    o => o.langs.includes(q.lang) && !o.exR.includes(q.region) && (q.gender === 'np' || o.g === q.gender)
  ).sort((a, b) => S.rot.indexOf(a.id) - S.rot.indexOf(b.id));
  f.list = rankByExperience(f.list, q.concern); // reorders only: nobody is removed
  f.matchNet = NET - before;
  cnt('q_lang_' + q.lang);
  cnt('q_reg_' + q.region);
  cnt('q_gen_' + q.gender); // three independent counters, never the combination
  if (q.concern !== '') cnt('q_cat_' + q.concern);
  if (q.first) cnt('q_first_' + q.first); // optional answers: each its own counter, never joined to anything else
  stage('s_q');
  const pick = assign ? pickAssigned(f.list, q.concern) : null;
  if (pick) {
    cnt('s_assign');
    f.ombudsId = pick.id;
    f.assigned = true;
    f.connShown = false;
    f.connection = null;
    stage('s_pick');
    f.step = 'conn';
  } else f.step = 'pick';
  render();
  window.scrollTo(0, 0);
}
ACT.seeFit = () => {
  const f = S.flow;
  f.assigned = false;
  f.step = 'pick';
  render();
  window.scrollTo(0, 0);
};

/* Suggested order: people with experience in the chosen kind of concern first. A stable sort, so the rotating order still decides among equals. Never filters. */
const fitsConcern = (o, c) => c !== '' && c != null && (o.expCats || []).includes(+c);
function rankByExperience(list, c) {
  if (c === '' || c == null) return list;
  return list
    .map((o, i) => ({ o, i, s: fitsConcern(o, c) ? 1 : 0 }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(x => x.o);
}
function vPick() {
  const f = S.flow,
    list = f.list,
    c = f.door === 'narrow' ? f.q.concern : '',
    nfit = c !== '' ? list.filter(o => fitsConcern(o, c)).length : 0;
  return `<div class="stack-lg"><div class="stack"><h1>${f.door === 'browse' ? 'The whole panel' : 'People who fit what you asked'}</h1>
  <div class="row"><span class="chip">${list.length} of ${OMBUDS.length} shown</span>${f.matchNet !== null && f.door === 'narrow' ? `<span class="chip ok matchbadge">Matched on this device · ${f.matchNet} network requests</span>` : ''}<span class="chip">${c !== '' ? 'Suggested order' : 'Order rotates on every visit'}</span></div>${c !== '' ? (nfit ? `<div class="callout ok small"><b class="t">Suggested for “${esc(CATS[+c][0])}”</b>${nfit} of these ${nfit === 1 ? 'has' : 'have'} listed experience with this kind of concern, so ${nfit === 1 ? 'they come' : 'they come'} first. Everyone who fits your three answers is still shown below.</div>` : `<div class="callout small"><b class="t">No one has listed experience here yet</b>You are seeing everyone who fits your three answers. An ombuds will still listen and set out your options.</div>`) : ''}
  <p class="small muted">${LIVE ? 'Each person writes their own biography, shown as written and never machine-translated. ' : 'Fictional sample people. In the live service each has a photograph and writes their own biography, which is shown as written and never machine-translated. '}Exclusions about where someone will not take matters from hide the profile; exclusions about subjects are shown, not applied, because applying them would mean asking what your matter is about.</p></div>
  ${list.length ? `<div class="stack">${list.map(o => profileCard(o, true)).join('')}</div>` : `<div class="callout warn"><b class="t">No one fits all three answers</b>Try a different language or region, or see the whole panel.<div class="row" style="margin-top:.7rem"><button class="btn" data-act="toDoor">Change my answers</button><button class="btn" data-act="showAll">See everyone</button></div></div>`}
  <div class="row"><button class="btn quiet" data-act="${f.door === 'narrow' ? 'backToQ' : 'toDoor'}">${t('back')}</button></div></div>`;
}
ACT.backToQ = () => {
  S.flow.step = 'q';
  render();
};
ACT.showAll = () => {
  const f = S.flow;
  f.list = S.rot.map(id => OM[id]).filter(isLive);
  f.matchNet = null;
  render();
};
ACT.choose = a => {
  const f = S.flow;
  f.assigned = false;
  f.ombudsId = a.dataset.id;
  f.connShown = false;
  f.connection = null;
  stage('s_pick');
  f.step = 'conn';
  render();
  window.scrollTo(0, 0);
};

function vConn() {
  const f = S.flow,
    o = OM[f.ombudsId];
  const nx = f.assigned ? slotsFor(o)[0] : null,
    why = f.assigned
      ? `<div class="callout ok"><b class="t">Suggested for you</b>${esc(o.name)} fits what you asked for${fitsConcern(o, f.q.concern) ? `, has listed experience with “${esc(CATS[+f.q.concern][0])}”,` : ''} and is free ${nx ? 'from ' + esc(fmtL(nx, loc(), { weekday: 'long', day: 'numeric', month: 'long' })) : 'soon'}, sooner than most of the people who fit. <div class="row" style="margin-top:.6rem"><button class="btn sm" data-act="seeFit">Not right? See everyone who fits</button></div></div>`
      : '';
  const alts = f.connShown
    ? (f.list.length > 1 ? f.list : OMBUDS)
        .filter(x => x.id !== o.id && x.langs.includes(f.q.lang) && !x.exR.includes(f.q.region))
        .slice(0, 2)
    : [];
  return `<div class="stack-lg" style="max-width:700px">${why}<h1>Do you know ${esc(o.name)}?</h1>
  <p>Not whether you have heard of them — whether you have a real connection. A shared temple, a spiritual family, a working relationship.</p>
  <p>It is not a rule, and you can go ahead either way. But a connection can make a confidential conversation harder for both of you, and it is easier to notice now than halfway through.</p>
  <div class="row"><button class="btn" data-act="conn" data-a="none">No connection</button><button class="btn" data-act="conn" data-a="some">Some connection</button><button class="btn" data-act="conn" data-a="rather">I would rather not say</button></div>
  ${
    f.connShown
      ? `<div class="callout"><b class="t">That is completely fine</b>You can carry on. If you would rather speak to someone with no ties to your community, here are two others who fit what you asked for.
   <div class="stack" style="margin-top:.8rem">${alts.map(x => `<div class="row between card" style="padding:.8rem 1rem"><span><b>${esc(x.name)}</b> · ${x.langs.map(l => LANGS[l]).join(', ')}</span><button class="btn sm" data-act="switchTo" data-id="${x.id}">Choose ${esc(x.name.split(' ')[0])} instead</button></div>`).join('') || '<p>No one else fits what you asked for.</p>'}</div>
   <div class="row" style="margin-top:.8rem"><button class="btn primary" data-act="carryOn">Carry on with ${esc(o.name.split(' ')[0])}</button></div></div>`
      : ''
  }
  <p class="small muted">This warns rather than blocks, and “I would rather not say” carries no consequence. The answer is counted, never the nature of the connection. The check exists because self-declared exclusions fail in exactly the cases that matter most.</p>
  <div class="row"><button class="btn quiet" data-act="backPick">${t('back')}</button></div></div>`;
}
ACT.conn = a => {
  const f = S.flow;
  f.connection = a.dataset.a;
  cnt('conn_' + f.connection);
  if (f.connection === 'some') {
    f.connShown = true;
    render();
    return;
  }
  cnt('conn_continued');
  f.step = 'time';
  render();
  window.scrollTo(0, 0);
};
ACT.carryOn = () => {
  cnt('conn_continued');
  S.flow.step = 'time';
  render();
  window.scrollTo(0, 0);
};
ACT.switchTo = a => {
  const f = S.flow;
  cnt('conn_changed');
  f.ombudsId = a.dataset.id;
  f.connShown = false;
  f.connection = 'none';
  f.step = 'time';
  render();
  window.scrollTo(0, 0);
};
ACT.backPick = () => {
  S.flow.step = 'pick';
  render();
};

function vTime() {
  const f = S.flow,
    o = OM[f.ombudsId],
    all = slotsFor(o);
  const limit = Date.now() + f.weeks * 7 * DAY;
  const shown = all.filter(s => s < limit);
  const days = {};
  shown.forEach(s => {
    (days[dayKey(s)] = days[dayKey(s)] || []).push(s);
  });
  const first = o.name.split(' ')[0];
  return `<div class="stack-lg"><div class="stack"><h1>${f.resched ? 'Choose a new time with ' : 'Choose a time with '}${esc(o.name)}</h1>
   <p>Each conversation is 60 minutes, at least 48 hours from now. Times are shown in your time (${esc(myTZ())}) with ${esc(first)}’s alongside (${esc(o.tz)}).</p></div>
   ${
     shown.length
       ? Object.keys(days)
           .map(
             k =>
               `<div class="slotday"><h4>${esc(fmtL(days[k][0], loc(), O_DAY))}</h4><div class="slots">${days[k].map(s => `<button class="slot" data-act="slot" data-s="${s}"><b>${esc(fmtL(s, loc(), O_T))}</b> your time<small>${esc(fmtU(s, o.off, loc(), O_T))} for ${esc(first)}</small></button>`).join('')}</div></div>`
           )
           .join('')
       : `<div class="callout warn">No times fall in this window.</div>`
   }
   <div class="row">${f.weeks < 5 ? `<button class="btn" data-act="moreWeeks">Show later weeks</button>` : '<span class="muted small">Showing the full 5-week horizon.</span>'}<button class="btn quiet" data-act="noSlot">I can’t find a time that suits</button></div>
   <p class="small muted">The directory showed “usually free within N days” rather than a live grid, so that choosing a person is about fit, not about who is quickest to book. The calendar appears only now, after you have chosen.</p>
   <div class="row"><button class="btn quiet" data-act="backPick">${t('back')}</button></div></div>`;
}
ACT.moreWeeks = () => {
  S.flow.weeks = Math.min(5, S.flow.weeks + 1);
  render();
};
/* "I can't find a time": no inbox, no email. The visitor picks a reason from a fixed list, which is counted, and sees who else could see them sooner. */
const WHY = [
  'No time with the person I chose',
  'No time in my language',
  'The time zones did not work',
  'I needed less than 48 hours',
  'Other',
];
function noSlotHtml() {
  const f = S.flow,
    n = S.noSlot,
    alts = OMBUDS.filter(x => x.id !== f.ombudsId && x.langs.includes(f.q.lang) && !x.exR.includes(f.q.region || ''))
      .map(x => [x, slotsFor(x)[0]])
      .filter(p => p[1])
      .sort((a, b) => a[1] - b[1])
      .slice(0, 3);
  return `<h3>Nothing suits?</h3><p class="small muted" style="margin:.4rem 0 1rem">We have no way to write back to you, because we do not know who you are. So here is what we can do instead.</p>
  <h4>People who fit and have an earlier time</h4>${alts.length ? `<div class="stack" style="margin:.5rem 0 1rem">${alts.map(([x, s]) => `<div class="row between card" style="padding:.7rem .9rem"><span><b>${esc(x.name)}</b><br><span class="small muted">next: ${esc(fmtL(s, loc(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))} your time</span></span><button class="btn sm" data-act="pickOther" data-id="${x.id}">See ${esc(x.name.split(' ')[0])}’s times</button></div>`).join('')}</div>` : '<p class="small" style="margin:.4rem 0 1rem">Nobody else who fits has a time in the next five weeks.</p>'}
  <h4>Tell us why, so we can add times</h4>${n.sent ? `<div class="callout ok"><b class="t">Thank you</b>One reason was counted. Nothing was stored about you. Ombuds can open times up to five weeks ahead, so please look again in a few days.</div>` : `<div class="field"><label for="nsw">What stopped you?</label><select id="nsw" data-model="noSlot.why">${WHY.map(w => `<option ${n.why === w ? 'selected' : ''}>${w}</option>`).join('')}</select></div><div class="row" style="margin-top:.6rem"><button class="btn primary sm" data-act="sendNoSlot">Count my reason</button></div><p class="small muted" style="margin-top:.4rem">A fixed list. No text box, no contact details.</p>`}`;
}
ACT.noSlot = () => {
  S.noSlot = { why: WHY[0], sent: false };
  modal(noSlotHtml());
};
ACT.sendNoSlot = () => {
  T_inc(S.tally.unmet, S.noSlot.why);
  S.noSlot.sent = true;
  modal(noSlotHtml());
};
ACT.pickOther = a => {
  const f = S.flow;
  f.ombudsId = a.dataset.id;
  f.connShown = false;
  f.connection = null;
  f.slot = null;
  f.weeks = 2;
  S.modal = null;
  f.step = 'conn';
  render();
  window.scrollTo(0, 0);
};
ACT.slot = a => {
  const f = S.flow;
  f.slot = +a.dataset.s;
  stage('s_time');
  f.step = 'confirm';
  render();
  window.scrollTo(0, 0);
};

function vConfirm() {
  const f = S.flow,
    d = f.d,
    o = OM[f.ombudsId],
    e = f.err,
    first = o.name.split(' ')[0];
  const lang = d.lang || (o.langs.includes(f.q.lang) ? f.q.lang : o.langs[0]),
    region = d.region !== '' ? d.region : f.q.region || '';
  return `<div class="stack-lg" style="max-width:700px"><h1>Check and confirm</h1>
  <div class="card"><div class="row between"><div><b>${esc(o.name)}</b><div class="muted small">${esc(fmtL(f.slot, loc(), { weekday: 'long', day: 'numeric', month: 'long' }))} · <b>${esc(fmtL(f.slot, loc(), O_T))}</b> your time (${esc(myTZ())}) · ${esc(fmtU(f.slot, o.off, loc(), O_T))} for ${esc(first)}</div></div><button class="btn sm" data-act="backTime">Change time</button></div></div>
  <div class="callout"><b class="t">${LIVE && LV.mail ? 'Nothing is required' : 'Nothing to type'}</b>${LIVE && LV.mail ? 'We do not need your name, email address or phone number. When you confirm you get a private ticket link with your booking, a calendar file and the video link. It stays on your device. If you want, you can also have it by email (below).' : 'We do not ask for your name, email address or phone number. When you confirm you get a private ticket link with your booking, a calendar file and the video link. It stays on your device.'}</div>
  <div class="fieldrow"><div class="field"><label for="d-lang">Language you would like to speak in</label><select id="d-lang" data-model="flow.d.lang">${o.langs.map(l => `<option value="${l}" ${lang === l ? 'selected' : ''}>${LANGS[l]}</option>`).join('')}</select></div>
   <div class="field"><label for="d-reg">Roughly where in the world are you? <span class="muted">(optional)</span></label><select id="d-reg" data-model="flow.d.region"><option value="">Prefer not to say</option>${REGIONS.map(r => `<option value="${r.id}" ${region === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}</select></div></div>
  <fieldset class="fset"><legend class="legend">Will anyone be joining you?</legend><div class="choices" style="margin-top:.5rem">${[
    ['me', 'Just me'],
    ['one', 'One person with me for support'],
    ['few', 'A few of us, about the same thing'],
  ]
    .map(
      ([v, l]) =>
        `<label class="choice"><input id="join-${v}" type="radio" name="join" value="${v}" data-model="flow.d.joining" data-rerender data-focus="join-${v}" ${d.joining === v ? 'checked' : ''}><span>${l}</span></label>`
    )
    .join('')}</div>
   ${d.joining !== 'me' ? `<div class="callout warn" style="margin-top:.6rem"><b class="t">Please note</b>Your ombuds will not tell anyone what is said. But the other people on the call will hear all of it, and we cannot promise anything about what they do afterwards.</div>` : ''}</fieldset>
  <label class="choice"><input type="checkbox" data-model="flow.d.camOff" ${d.camOff ? 'checked' : ''}><span><b>I would rather keep my camera off.</b><br><span class="muted">Your ombuds will know in advance, and will stay on camera themselves unless you ask otherwise — so you are not speaking into the dark.</span></span></label>
  <fieldset class="fset"><legend class="legend">${t('trainee_h')}</legend><p class="muted" style="margin:.4rem 0 .6rem">${t('trainee_p')}</p><div class="choices">${[
    ['yes', 'yes_fine'],
    ['no', 'no_two'],
  ]
    .map(
      ([v, k]) =>
        `<label class="choice"><input type="radio" name="tr" value="${v}" data-model="flow.d.trainee" ${d.trainee === v ? 'checked' : ''}><span>${t(k)}</span></label>`
    )
    .join('')}</div>${e.trainee ? `<span class="err">${e.trainee}</span>` : ''}
   <p class="small muted" style="margin-top:.4rem">The reason for a “no” is never asked.</p></fieldset>
  <div class="field"><label for="d-heard">How did you hear about us? <span class="muted">(optional)</span></label><select id="d-heard" data-model="flow.d.heard"><option value="">Prefer not to say</option>${HEARD.map(h => `<option ${d.heard === h ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
  ${
    LIVE && LV.mail
      ? `<section class="card stack" aria-labelledby="em-h"><div><h2 id="em-h" style="font-size:1.2rem">Want it by email too? <span class="muted">(optional)</span></h2><p class="small muted">Your ticket link is all you need. If you would also like the details by email, give any name and an address. If your address has your name in it, make a new one: any free provider, two minutes, nothing connected to you. We keep it for at most 30 days after your last conversation, and you can remove it at any time.</p></div>
   <div class="fieldrow"><div class="field"><label for="d-cname">Any name you like <span class="muted">(optional)</span></label><input type="text" id="d-cname" data-model="flow.d.cname" value="${esc(d.cname)}" autocomplete="off" maxlength="60"></div>
    <div class="field"><label for="d-cemail">Email address</label><input type="email" id="d-cemail" data-model="flow.d.cemail" value="${esc(d.cemail)}" autocomplete="off" autocapitalize="none" spellcheck="false" ${e.cemail ? 'aria-invalid="true" aria-describedby="e-cemail"' : ''}>${e.cemail ? `<span class="err" id="e-cemail" role="alert">${esc(e.cemail)}</span>` : ''}</div></div>
   <label class="choice"><input type="checkbox" data-model="flow.d.cplain" ${d.cplain ? 'checked' : ''}><span><b>Plain subject line.</b> <span class="muted">Emails are headed “Your appointment” and say nothing more about why.</span></span></label>
   <p class="small muted">If you use a made-up name and a new address, keep that address: it is the only way back to your conversation by email.</p></section>`
      : ''
  }
  <p class="small muted">There is no box to type your situation into, on this page or any other.</p>
  ${e.book ? `<div class="callout bad" role="alert">${esc(e.book)}</div>` : ''}<div class="row"><button class="btn quiet" data-act="backTime" ${f.busy ? 'disabled' : ''}>${t('back')}</button><button class="btn primary" data-act="book" ${f.busy ? 'disabled aria-busy="true"' : ''}>${f.busy ? 'Booking…' : 'Confirm this conversation'}</button></div></div>`;
}
ACT.backTime = () => {
  S.flow.step = 'time';
  render();
};
ACT.book = () => {
  const f = S.flow,
    d = f.d;
  f.err = {};
  if (!d.trainee) {
    f.err.trainee = 'Please choose one. Either answer is fine.';
    render();
    return;
  }
  const o = OM[f.ombudsId];
  if (bookedSlots.has(o.id + ':' + f.slot)) {
    f.step = 'time';
    modal('<p>That time was just taken. Please choose another.</p>');
    return;
  }
  const token = newToken(),
    lang = d.lang || (o.langs.includes(f.q.lang) ? f.q.lang : o.langs[0]),
    region = d.region !== '' ? d.region : f.q.region || '';
  const c = newContact({
    ombuds: o.id,
    slot: f.slot,
    region,
    lang,
    camOff: d.camOff,
    trainee: d.trainee,
    joining: d.joining,
    connection: f.connection || 'none',
    door: f.door,
    heard: d.heard,
    token,
  });
  S.staff.asOmbuds = o.id;
  cnt('s_booked');
  cnt('conv_' + f.door);
  const lg = f.q.lang;
  S.flow = freshFlow();
  S.flow.q.lang = lg;
  S.justBooked = token;
  go('ticket/' + token);
  window.scrollTo(0, 0);
};

/* ---------- The ticket: replaces the confirmation email. Everything the visitor needs, reachable only by whoever holds the link. ---------- */
const meetUrl = tk =>
  'https://meet.resolve.example/j/' +
  hash(tk).toString(36).slice(0, 3).padEnd(3, 'x') +
  '-' +
  hash(tk + 'a')
    .toString(36)
    .slice(0, 4)
    .padEnd(4, 'x') +
  '-' +
  hash(tk + 'b')
    .toString(36)
    .slice(0, 3)
    .padEnd(3, 'x');
function icsFor(c, tk) {
  const p = n => String(n).padStart(2, '0'),
    f = ms => {
      const d = new Date(ms);
      return (
        d.getUTCFullYear() +
        p(d.getUTCMonth() + 1) +
        p(d.getUTCDate()) +
        'T' +
        p(d.getUTCHours()) +
        p(d.getUTCMinutes()) +
        '00Z'
      );
    };
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ISKCON Resolve//Prototype//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + tk + '@resolve.example',
    'DTSTAMP:' + f(Date.now()),
    'DTSTART:' + f(c.slot),
    'DTEND:' + f(c.slot + SLOT * 60000),
    'SUMMARY:Conversation',
    'DESCRIPTION:Join: ' + meetUrl(tk),
    'URL:' + meetUrl(tk),
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Conversation in 30 minutes',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
const ticketUrl = tk => location.origin + location.pathname + '#ticket/' + tk;
function pTicket(tk) {
  const c = S.byToken[th(tk)];
  if (!c || c.state === 'generalised')
    return `<div class="stack-lg" style="max-width:640px"><h1>We cannot find this ticket.</h1><p>It may have been cancelled or deleted. Tickets are deleted 30 days after your last conversation, and we cannot recover one: we do not know who it belongs to.</p><div class="row"><a class="btn primary" href="#book">Book a conversation</a></div></div>`;
  const o = findOm(c.ombuds),
    u = userOf(c),
    first = o.name.split(' ')[0],
    he = o.g === 'm' ? 'he' : 'she';
  const day = fmtL(c.slot, loc(), { weekday: 'long', day: 'numeric', month: 'long' }),
    tm = fmtL(c.slot, loc(), O_T),
    theirs = fmtU(c.slot, o.off, loc(), O_T);
  const rows = `<table class="kept"><tbody><tr><td>${c.id}</td><td class="y">${esc(o.name)}, the time, camera ${c.camOff ? 'off' : 'on'}, trainee ${c.trainee === 'yes' ? 'yes' : 'no'}, joining: ${c.joining}. The exact time is deleted 30 days after your last conversation.</td></tr><tr><td>${u.id}</td><td class="y">The region (${esc(u.region ? REG[u.region].label : 'not given')}) and language (${esc(LANGS[u.lang] || u.lang)}) you chose. Nothing else.</td></tr><tr><td>Counters</td><td class="y">Which door, the connection answer, a few separate tallies</td></tr><tr><td>Not stored</td><td class="n">Your name, email, phone number, or why you booked. Never asked.</td></tr></tbody></table>`;
  if (c.state === 'cancelled')
    return `<div class="stack-lg" style="max-width:640px"><h1>This booking was cancelled.</h1><p>The time has been released. Nothing else was kept.</p><div class="row"><button class="btn primary" data-act="reschedTicket" data-t="${esc(tk)}">Choose another time with ${esc(first)}</button><a class="btn" href="#book">Start again</a></div></div>`;
  if (c.state === 'held' || c.state === 'done') {
    const done = S.device.surveyDone[c.tokenHash];
    return `<div class="stack-lg" style="max-width:700px"><div><h1>After the conversation</h1><p class="muted">During the hour the system does nothing: no recording, no transcript, no AI note-taker.</p></div>
    <div class="card stack"><h2>${done ? 'Thank you for the survey' : 'How did it go?'}</h2>${done ? '<p>Your answers were added with nothing that links them to you or to this booking.</p>' : `<p>Ten short questions, about two minutes. Nobody can tell which answers are yours.</p><div class="row"><button class="btn primary" data-act="openSurvey" data-t="${esc(tk)}">Take the survey</button></div>`}</div>
    <div class="card stack"><h2>Speak with ${esc(first)} again</h2><p>You will not have to explain anything twice, and you can come back as often as is useful. This is a new booking. The system cannot link it to this one, so tell ${esc(first)} you have spoken before.</p><div class="row"><button class="btn" data-act="reschedTicket" data-t="${esc(tk)}" data-new="1">Book another conversation</button></div></div>
    <div class="card stack"><h2>Delete this ticket now</h2><p class="small">It will stop working. If you would like it gone before the 30 days are up, this removes the ticket and the exact time at once.</p><div class="row"><button class="btn danger sm" data-act="deleteTicket" data-t="${esc(tk)}">Delete my ticket</button></div></div></div>`;
  }
  const link = ticketUrl(tk),
    ics = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(icsFor(c, tk)),
    ask = S.flow.confirmCancel === c.id;
  return `<div class="stack-lg" style="max-width:760px"><div><h1>You are booked.</h1><p class="muted">With ${esc(o.name)} on <b>${esc(day)}, ${esc(tm)}</b> your time (${esc(myTZ())}). It will be ${esc(theirs)} where ${he} is.</p></div>
  <div class="callout warn"><b class="t">Keep this link. It is your ticket.</b>We do not know who you are, so we cannot email it to you and we cannot find it again for you. Save it, add it to your calendar, or write it down.
   <div class="row" style="margin-top:.7rem;flex-wrap:nowrap"><input id="tkurl" class="mono" readonly value="${esc(link)}" style="flex:1;min-width:0;padding:.55rem;border:1.5px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)" aria-label="Your ticket link"><button class="btn sm primary" data-act="copyTicket">Copy</button></div><span id="copymsg" class="small" role="status"></span></div>
  <div class="grid g2"><div class="card stack"><h3>Join the conversation</h3><p class="mono small" id="meetlink">${meetUrl(tk)}</p><p class="small muted">Works from any browser. Nothing to install. It opens ten minutes before the start. ${c.camOff ? 'You asked to keep your camera off.' : ''}</p></div>
   <div class="card stack"><h3>Add it to your calendar</h3><p class="small muted">A calendar file titled only “Conversation”, with a reminder 30 minutes before. It is made in your browser; nothing is sent anywhere.</p><div class="row"><a class="btn sm" id="icslink" download="conversation.ics" href="${ics}">Download .ics file</a></div></div></div>
  <div class="card"><h3>What will happen</h3><p>${he === 'he' ? 'He' : 'She'} will spend the first few minutes explaining how this works and what ${he} can and cannot do. Then the time is yours. You do not need to have prepared anything, and you do not need to start at the beginning. In the last ten minutes ${he} will set out the options you have, so you leave with something concrete even if nothing is resolved.</p>
   <p style="margin-top:.6rem">If you need help before then, this is not an emergency service. <a href="#urgent">Urgent help</a></p></div>
  <div class="grid g2"><div class="card"><h3>What the system stored</h3>${rows}</div>
   <div class="card stack"><h3>What ${esc(first)} receives</h3><p class="small">A booking called <b>${c.id}</b> with the time and a per-booking video link (never a standing personal room). ${c.camOff ? '<b>Camera off</b>, so stay on camera yourself unless asked otherwise. ' : ''}${c.trainee === 'yes' ? 'A trainee may sit in silently. ' : 'No trainee. '}Nothing about the matter, and nothing that says who you are.</p>
    <h3 style="margin-top:.6rem">Change your mind</h3>${ask ? `<div class="callout"><b class="t">Cancel this booking?</b>You do not have to give a reason, and nobody will ask.<div class="row" style="margin-top:.6rem"><button class="btn danger sm" data-act="cancelTicket" data-t="${esc(tk)}">Yes, cancel it</button><button class="btn sm quiet" data-act="keepTicket">Keep it</button></div></div>` : `<div class="row"><button class="btn sm" data-act="reschedTicket" data-t="${esc(tk)}">Choose another time</button><button class="btn sm danger" data-act="askCancel" data-id="${c.id}">Cancel</button></div>`}</div></div>
  <div class="callout"><b class="t">Prototype only</b>Skip ahead to the end of the conversation, or switch to Behind the scenes → Ombuds workspace to see this booking from the ombuds’s side.
   <div class="row" style="margin-top:.7rem"><button class="btn primary sm" data-act="simCall" data-t="${esc(tk)}">Skip ahead: the conversation happens</button><a class="btn sm" href="#staff-ombuds">Open the ombuds workspace</a><a class="btn sm quiet" href="#book" data-act="again">Start a new booking</a></div></div></div>`;
}
ACT.copyTicket = () => {
  const el = $('#tkurl'),
    m = $('#copymsg');
  if (!el) return;
  el.select();
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(el.value);
      ok = true;
    } else ok = document.execCommand('copy');
  } catch (e) {}
  if (m)
    m.textContent = ok ? 'Copied. Paste it somewhere you will find it again.' : 'Select the link above and copy it.';
};
ACT.askCancel = a => {
  S.flow.confirmCancel = a.dataset.id;
  render();
};
ACT.keepTicket = () => {
  S.flow.confirmCancel = null;
  render();
};
ACT.cancelTicket = a => {
  const c = S.byToken[th(a.dataset.t)];
  if (!c) return;
  c.state = 'cancelled';
  bookedSlots.delete(c.ombuds + ':' + c.slot);
  cnt('s_cancel');
  S.flow.confirmCancel = null;
  render();
};
ACT.simCall = a => {
  const c = S.byToken[th(a.dataset.t)];
  if (c && c.state === 'booked') {
    c.state = 'held';
  }
  render();
  window.scrollTo(0, 0);
}; // demo helper: the conversation has happened, the ombuds has not closed it yet
ACT.deleteTicket = a => {
  const c = S.byToken[th(a.dataset.t)];
  if (!c) return;
  generalise(c);
  render();
  window.scrollTo(0, 0);
};
ACT.reschedTicket = a => {
  const tk = a.dataset.t,
    c = S.byToken[th(tk)];
  if (!c) return;
  const u = userOf(c),
    o = findOm(c.ombuds),
    keepConn = c.connection;
  if (c.state === 'booked') {
    c.state = 'cancelled';
    bookedSlots.delete(c.ombuds + ':' + c.slot);
    cnt('s_cancel');
  }
  const f = freshFlow();
  f.q.lang = u.lang;
  f.q.region = u.region;
  f.q.gender = 'np';
  f.door = c.door;
  f.ombudsId = o.id;
  f.connection = keepConn;
  f.list = [o];
  f.step = 'time';
  f.d.region = u.region;
  f.d.lang = u.lang;
  f.d.camOff = c.camOff;
  f.d.joining = c.joining;
  f.d.trainee = c.trainee;
  S.flow = f;
  go('book');
  window.scrollTo(0, 0);
};
ACT.again = () => {
  const lang = S.flow.q.lang;
  S.flow = freshFlow();
  S.flow.q.lang = lang;
  render();
  window.scrollTo(0, 0);
};

/* ---------- The Ombuds Services Survey: the ten questions of your Google Form. No key, week-rounded. ---------- */
ACT.openSurvey = a => {
  S.sv = { a: {}, comment: '', err: '', ticket: a.dataset.t, done: false };
  go('survey');
  window.scrollTo(0, 0);
};
const PII_RX = /[\w.+-]+@[\w-]+\.[\w.-]+|(?:\+?\d[\d\s().-]{7,}\d)/;
/* Which survey is shown: the ten-question one (always, in the demo), or, if the Project Manager has switched to the specification's surveys, the short one after the call or the three-week one. */
const surveyKind = want => (LIVE && LV.survey === 'spec' ? (want === 'threeweek' ? 'threeweek' : 'endofcall') : 'ten');
const surveyDef = k => (k === 'ten' ? SURVEY : (LV.surveys && LV.surveys[k]) || []);
function pSurvey(want) {
  const sv = S.sv,
    K = surveyKind(want),
    def = surveyDef(K);
  if (sv.done && sv.doneKind && sv.doneKind !== K) {
    sv.done = false;
    sv.a = {};
    sv.comment = '';
    sv.err = '';
  } // a different survey always starts fresh
  sv.kind = K;
  const head =
    K === 'threeweek'
      ? [
          'Three weeks on: did it help?',
          `${def.length} questions, no text boxes except one optional comment at the end, and we cannot tell which answers are yours. It is the only way we learn whether this service is worth running.`,
        ]
      : K === 'endofcall'
        ? [
            'How did it go?',
            'A few quick questions about the conversation. Nothing to type, and we cannot tell which answers are yours. Answer what you like.',
          ]
        : [
            'Ombuds Services Survey',
            'Thank you for taking time to complete this survey. We value your feedback and want to hear from you. Results from this anonymous survey are used to improve how Ombuds services are delivered. Answer what you like; nothing here is linked to your booking.',
          ];
  if (sv.done)
    return `<div class="stack-lg" style="max-width:640px"><h1>Thank you.</h1><div class="callout ok"><b class="t">What just happened</b>One row was added to the survey store: your answers and the week they arrived. No booking number, no contact, no exact time. Nobody, including us, can tell which row is yours.</div><div class="row">${sv.ticket ? `<a class="btn" href="#ticket/${esc(sv.ticket)}">Back to your ticket</a>` : ''}<a class="btn quiet" href="#home">Home</a></div></div>`;
  return `<div class="stack-lg" style="max-width:700px"><div><h1>${esc(head[0])}</h1><p class="muted">${esc(head[1])}</p></div>
  ${def.map((q, i) => `<fieldset class="svq"><legend class="legend">${i + 1}. ${esc(q.t)}</legend><div class="row" style="margin-top:.45rem">${q.o.map((o, j) => `<label class="choice" style="flex:1 1 ${q.o.length > 5 ? '100%' : '120px'}"><input type="radio" name="sv-${q.k}" value="${esc(o)}" data-act="svPick" data-k="${q.k}" ${sv.a[q.k] === o ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`).join('')}
  ${K === 'endofcall' ? '' : `<div class="field"><label for="svc">${def.length + 1}. ${esc(SV_COMMENT)} <span class="muted">(optional)</span></label><textarea id="svc" rows="4" data-model="sv.comment" style="font:inherit;padding:.65rem;border:1.5px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);width:100%">${esc(sv.comment)}</textarea><span class="small muted">Please do not include your name, an email address or a phone number, or describe your situation. A comment is held until the annual review, then deleted.</span></div>`}
  ${sv.err ? `<div class="callout bad" role="alert">${esc(sv.err)}</div>` : ''}
  <div class="row"><button class="btn primary" data-act="subSurvey">Send my answers</button><span class="small muted">${Object.keys(sv.a).length} of ${def.length} answered</span></div></div>`;
}
ACT.svPick = a => {
  S.sv.a[a.dataset.k] = a.closest('label').querySelector('input').value;
  S.sv.err = '';
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
};
ACT.subSurvey = () => {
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
  S.survey.push({ week: weekOf(nowD()), a: Object.assign({}, sv.a), comment: cm || null }); // no key, no booking reference, week-rounded
  if (sv.ticket) {
    const c = S.byToken[th(sv.ticket)];
    if (c) S.device.surveyDone[c.tokenHash] = true;
  } // remembered by the visitor's browser only
  sv.done = true;
  sv.a = {};
  sv.comment = '';
  render();
  window.scrollTo(0, 0);
};

/* ---------- Self-guided pathway (spec 2.4, 5.9) ---------- */
const PATH = {
  start: {
    q: 'Who is involved?',
    key: 'who',
    n: '1 of 4',
    opts: [
      ['A peer, friend or colleague', 'peer', 'w'],
      ['Someone with authority over me, or a leader', 'auth', 'w'],
      ['A group, or a whole community', 'group', 'w'],
    ],
  },
  w: {
    q: 'What would a good outcome look like?',
    key: 'want',
    n: '2 of 4',
    opts: {
      peer: [
        ['The relationship mended', 'repair'],
        ['To be heard and understood', 'heard'],
        ['An agreement on what happens next', 'decision'],
        ['I do not know yet', 'unsure'],
      ],
      auth: [
        ['A working relationship I can live with', 'repair'],
        ['To be taken seriously', 'heard'],
        ['A decision or behaviour reversed', 'decision'],
        ['I do not know yet', 'unsure'],
      ],
      group: [
        ['Everyone speaking to each other again', 'repair'],
        ['My side understood by the group', 'heard'],
        ['A ruling that settles it', 'decision'],
        ['I do not know yet', 'unsure'],
      ],
    },
    next: 'tried',
  },
  tried: {
    q: 'Have you tried anything already?',
    key: 'tried',
    n: '3 of 4',
    opts: [
      ['Not yet', 'nothing', 'protect'],
      ['I have spoken to them, or to someone, about it', 'talked', 'protect'],
      ['It has been through a formal process or complaint', 'formal', 'protect'],
    ],
  },
  protect: {
    q: 'Does anyone need protecting — you, or someone else?',
    key: 'protect',
    n: '4 of 4',
    opts: [
      ['Yes — someone may be unsafe or at risk', 'yes', 'end'],
      ['Not that I know of', 'no', 'end'],
      ['I am not sure', 'unsure', 'end'],
    ],
  },
};
const ENDINGS = {
  E1: [
    'Take some time first',
    'Nothing formal happens. You keep thinking, perhaps jot notes only for yourself, and choose a date to come back to it.',
    'You do.',
    'As long as you need — a few weeks is common.',
    'Very little. Setting a date to revisit keeps “thinking” from turning into “avoiding”.',
    'Delay can let a situation harden. If nobody is at risk, a few weeks rarely costs anything.',
  ],
  E2: [
    'Raise it yourself, prepared',
    'You speak to the other person directly, having worked out what you want to say and what you would accept.',
    'Both of you. Nobody rules.',
    'One or two conversations, over days or weeks.',
    'Courage, preparation, and a willingness to hear their side without answering at once.',
    'It can sour things or escalate. An ombuds can help you prepare so it is less likely.',
  ],
  E3: [
    'A facilitated conversation',
    'A neutral person carries messages between you, or sits with both of you, so each can say what they need to.',
    'You both do.',
    'Weeks, usually in several short steps.',
    'The other person has to be willing. You may need to share more than feels comfortable at first.',
    'The other person may decline. There is no penalty for either of you.',
  ],
  E4: [
    'Mediation',
    'Both of you, in a conversation held by someone impartial, usually more than once. Voluntary — either of you can stop at any point, and declining is not held against you.',
    'You both do. The mediator holds the process, never the outcome. If you reach an agreement, you write it. If you do not, nothing is imposed.',
    'Several sessions over weeks.',
    'Both of you willing to attend and to listen.',
    'Without agreement nothing is imposed, so the situation may simply stay as it was.',
  ],
  E5: [
    'Arbitration',
    'Both sides present their case and a third person decides the outcome. This is different from everything else on this page.',
    'The arbitrator. You agree in advance to accept what they decide.',
    'Weeks to months.',
    'Accepting the outcome in advance, and a record of the decision, because somebody has to be able to act on it. It is not confidential in the way an ombuds conversation is.',
    'You may be bound by a result you dislike. It suits situations that genuinely need a ruling and cannot get one any other way. It suits almost nothing else.',
  ],
  E6: [
    'Something outside ISKCON, or a protection route',
    'Sometimes the right route is outside ISKCON altogether — a child protection authority, a lawyer, a doctor, a civil body. If a child or an adult at risk is in danger, contact your local authority or the police, and within ISKCON the Child Protection Office.',
    'The authority or professional you go to.',
    'Depends on the route. Start sooner rather than later.',
    'Telling someone who can act. Your ombuds will say so plainly if that is what they think, and help you work out how to get there.',
    'Waiting can leave someone unprotected. This is the one place where confidentiality has a limit.',
  ],
  E7: [
    'Pastoral support or a trusted adviser',
    'A talk with a senior devotee, counsellor or friend who is outside the matter, for comfort and perspective rather than a decision.',
    'You do.',
    'Ongoing, at your pace.',
    'Choosing someone with no stake in the outcome, and no connection to the other person.',
    'Advice from someone close can come with an agenda, and what you say may travel. Choose carefully.',
  ],
};
function endingOf(tg) {
  if (tg.protect === 'yes') return 'E6';
  if (tg.want === 'unsure') return 'E1';
  const m = {
    repair: { nothing: 'E2', talked: 'E3', formal: 'E4' },
    heard: { nothing: 'E7', talked: 'E2', formal: 'E3' },
    decision: { nothing: 'E2', talked: 'E4', formal: 'E5' },
  };
  let e = m[tg.want][tg.tried];
  if (tg.who === 'group' && e === 'E2') e = 'E3';
  if (tg.protect === 'unsure' && e === 'E2') e = 'E7';
  return e;
}
function pThink() {
  const P = S.pathState,
    nd = P.node;
  const head = `<div class="stack" style="max-width:720px"><h1>Work out your options without speaking to anyone</h1><p>Some people want to understand the landscape before they are ready to talk. This takes about five minutes and tells you what each path involves.</p><p class="muted">It is anonymous. We count how many people reach each ending and nothing else. There is no box to type in, and nothing you do here is stored.</p></div>`;
  if (nd === 'end') {
    const e = endingOf(P.tags),
      E = ENDINGS[e];
    return `<div class="stack-lg">${head}<div class="card pathcard" style="max-width:720px"><span class="chip brand">Where this points</span><h2 style="margin:.5rem 0 1rem">${E[0]}</h2><dl class="endlist"><dt>What happens</dt><dd>${E[1]}</dd><dt>Who decides</dt><dd>${E[2]}</dd><dt>How long</dt><dd>${E[3]}</dd><dt>What it asks of you</dt><dd>${E[4]}</dd><dt>If it goes badly</dt><dd>${E[5]}</dd></dl></div>
    <div class="callout" style="max-width:720px"><p>This is a map, not advice, and it cannot see your situation. If any of it felt close, an hour with a person will get you further than another five minutes here.</p><p style="margin-top:.7rem"><a class="btn primary" href="#book">${t('cta_find')}</a></p></div>
    <div class="callout ok small" style="max-width:720px"><b class="t">What was recorded</b>One counter went up: “ending ${e}”. The sequence of your choices was never recorded.</div>
    <div class="row"><button class="btn quiet" data-act="pathRestart">Start again</button></div></div>`;
  }
  const N = PATH[nd];
  let opts = N.opts;
  if (nd === 'w') opts = N.opts[P.tags.who];
  return `<div class="stack-lg">${head}<fieldset class="card pathcard" style="max-width:720px;border:1px solid var(--line)"><legend class="chip">Question ${N.n}</legend><h2 style="margin:.4rem 0 1rem">${N.q}</h2><div class="pathq">${opts.map((o, i) => `<button class="door" style="padding:.9rem 1.1rem" data-act="pathPick" data-i="${i}">${o[0]}</button>`).join('')}</div></fieldset>
  ${nd !== 'start' ? `<div class="row"><button class="btn quiet" data-act="pathRestart">Start again</button></div>` : ''}</div>`;
}
ACT.pathPick = a => {
  const P = S.pathState,
    nd = P.node,
    N = PATH[nd];
  const opts = nd === 'w' ? N.opts[P.tags.who] : N.opts;
  const o = opts[+a.dataset.i];
  P.tags[N.key] = o[1];
  P.node = nd === 'start' ? 'w' : nd === 'w' ? 'tried' : nd === 'tried' ? 'protect' : 'end';
  if (P.node === 'end') cnt('path_' + endingOf(P.tags));
  render();
  window.scrollTo(0, 0);
};
ACT.pathRestart = () => {
  S.pathState = { node: 'start', tags: {} };
  render();
};

/* ---------- Other pages ---------- */
function pServe() {
  const I = S.interest,
    LG = Object.entries(LANGS);
  const steps = [
    [
      'Tell us you are interested',
      'You',
      '2 minutes',
      'Use the short form on this page: your name, an email address, the languages you could help someone in, and roughly where in the world you are. Nothing else is needed yet.',
    ],
    [
      'We reply',
      'Project Manager',
      '',
      'A Project Manager reads every message and answers by email. If it looks like a good fit, they send you a private invitation. If not, they will say so kindly.',
    ],
    [
      'Your private invitation',
      'Project Manager',
      '',
      'The invitation is a private link, made for you alone. It works for a limited time and only once you have finished. You do not need an account to open it.',
    ],
    [
      'Your onboarding sitting',
      'You',
      'about 10 minutes',
      'You fill in your own details; nobody types them for you. You can stop, and come back to the same link, and your answers are kept.',
      `<ol class="parts"><li><b>Who you are.</b> Your name, a photograph, a short biography, where you are, your time zone.</li><li><b>Languages.</b> Which languages, and how well. The question is: “could you help someone who is crying in this language?”</li><li><b>What you bring.</b> Your strengths and your background, in your own words.</li><li><b>Limits and introduction.</b> How many conversations a month (2, 3, 4 or 6; three is usual, about four hours with preparation). Three published exclusions: who you will not speak with, which regions or bodies you will not take matters from, and which subjects you will not take on. Three acknowledgements.</li><li><b>When you are free.</b> Your usual week, and any one-off changes for the coming weeks.</li><li><b>Your account.</b> A password, or sign in with Google.</li></ol>`,
    ],
    [
      'Review and approval',
      'Project Manager',
      '',
      'The Project Manager reads what you wrote, and your photograph. They may send it back with a note to improve. Nothing is shown to visitors until they approve it.',
    ],
    [
      'You go live',
      '',
      '',
      'You appear on the panel with your biography, photograph and languages. Visitors choose you, and each booking reaches you as a number, with a video link. You see no names. You can change your profile and your weekly times whenever you like; changes to what visitors read are approved first, and changes to your times apply at once.',
    ],
    [
      'Staying well and staying on',
      '',
      '',
      'Once a year you confirm your exclusions. If you meet the same visitor a third time, you speak with your mentor. Case notes are destroyed when a matter closes. You can take a break, or step down, at any time.',
    ],
  ];
  const form = I.sent
    ? `<div class="callout ok" role="status"><b class="t">Thank you</b>Your message has reached the Project Manager. If it looks like a good fit, they will write to you at the address you gave. If you do not hear from us, please look in your spam folder first.</div>`
    : `<div class="card stack interestform" id="interest"><h2>Offer to serve</h2><p class="muted">Tell us a little about you. This is not the onboarding itself; it only lets us write to you.</p>
   <div class="fieldrow"><div class="field"><label for="int-n">Your name</label><input type="text" id="int-n" data-model="interest.name" value="${esc(I.name)}" autocomplete="name"></div><div class="field"><label for="int-e">Your email address</label><input type="email" id="int-e" data-model="interest.email" value="${esc(I.email)}" autocomplete="email" autocapitalize="none"></div></div>
   <fieldset class="fs"><legend class="legend">Languages you could help someone in</legend><div class="chips langchecks">${LG.map(([k, n]) => `<label class="choice langchoice"><input type="checkbox" data-act="intLang" value="${k}" ${I.langs.includes(k) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>
   <div class="field"><label for="int-l">Roughly where in the world are you? <span class="muted">(optional)</span></label><select id="int-l" data-model="interest.loc"><option value="">Choose…</option>${REGIONS.map(r => `<option value="${r.id}" ${I.loc === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select></div>
   <div class="field"><label for="int-t">Anything you would like us to know <span class="muted">(optional, up to 600 characters)</span></label><textarea id="int-t" rows="4" maxlength="600" data-model="interest.note" style="font:inherit;padding:.65rem;border:1.5px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);width:100%">${esc(I.note)}</textarea></div>
   <label class="choice" style="align-items:flex-start"><input type="checkbox" data-act="intConsent" ${I.consent ? 'checked' : ''}><span>I agree that ISKCON Resolve may use these details to reply to me about serving as an ombuds. They are deleted once I am invited or declined, and in any case after 90 days.</span></label>
   ${I.err ? `<div class="callout bad" role="alert">${esc(I.err)}</div>` : ''}<div class="row"><button class="btn primary" data-act="sendInterest" ${I.busy ? 'disabled' : ''}>${I.busy ? 'Sending…' : 'Send'}</button></div></div>`;
  return `<div class="stack-lg serve"><div class="stack" style="max-width:760px"><h1>Serve as Ombuds</h1><p>The panel is made of volunteers, and it turns over. If you are a calm listener who can stay neutral under pressure, and you can give about four hours a month, we would like to hear from you.</p><p class="cta"><button class="btn primary" data-act="toInterest">Offer to serve</button></p></div>
 <section><h2>How you join</h2><p class="muted" style="text-align:center;margin-inline:auto;max-width:36rem">Seven steps, from your first message to your first booking. You are never asked to do more than one at a time.</p>
  <ol class="journey">${steps.map(([t, who, time, txt, extra]) => `<li><h3>${t}</h3>${who || time ? `<p class="jmeta">${who ? `<span class="chip brand">${who}</span>` : ''}${time ? `<span class="chip">${time}</span>` : ''}</p>` : ''}<p>${txt}</p>${extra || ''}</li>`).join('')}</ol></section>
 <section><h2>What it asks of you</h2><div class="grid g3 asks"><div class="card"><h3>Time</h3><p class="small">Usually three conversations a month, an hour each, plus preparation. You set your own limit and your own weekly times.</p></div><div class="card"><h3>Neutrality</h3><p class="small">You listen and explain options. You do not investigate, take sides, advise or decide, and you keep no record of what was said.</p></div><div class="card"><h3>Support</h3><p class="small">A named mentor, training, and the freedom to hand a matter on if it is one you should not hold.</p></div></div></section>
 <section><h2>Have ready</h2><p style="text-align:center;margin-inline:auto;max-width:40rem">A clear photograph of your face, ten quiet minutes, the languages you can work in, and an idea of the hours you are usually free.</p></section>
 <section>${form}</section></div>`;
}
ACT.intLang = a => {
  const L = S.interest.langs,
    k = a.value,
    i = L.indexOf(k);
  if (a.checked && i < 0) L.push(k);
  if (!a.checked && i >= 0) L.splice(i, 1);
};
ACT.intConsent = a => {
  S.interest.consent = a.checked;
};
ACT.toInterest = () => {
  const e = $('#interest');
  if (!e) return;
  e.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  });
  const f = $('#int-n');
  if (f) f.focus({ preventScroll: true });
};
ACT.sendInterest = async () => {
  const I = S.interest;
  I.err = '';
  if ((I.name || '').trim().length < 2) I.err = 'Please give your name.';
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((I.email || '').trim()))
    I.err = 'That does not look like an email address.';
  else if (!I.langs.length) I.err = 'Please choose at least one language.';
  else if (!I.consent) I.err = 'Please tick the box so we may reply to you.';
  if (I.err) {
    render();
    return;
  }
  I.busy = true;
  render();
  try {
    if (LIVE)
      await api('/interest', {
        name: I.name.trim(),
        email: I.email.trim(),
        langs: I.langs,
        loc: I.loc,
        note: (I.note || '').trim(),
        consent: true,
      });
    I.sent = true;
  } catch (e) {
    I.err = e.message || 'Something went wrong. Please try again.';
  }
  I.busy = false;
  render();
  window.scrollTo(0, 0);
};
function pContact() {
  return `<div class="stack-lg" style="max-width:820px"><h1>Contact us</h1><p>Three routes, kept separate on purpose.</p>
 <div class="grid g3"><div class="card"><h3>Book a conversation</h3><p class="small">The usual way. Free, confidential, an hour.</p><p style="margin-top:.7rem"><a class="btn primary sm" href="#book">${t('cta_find')}</a></p></div>
  <div class="card"><h3>Nothing suits?</h3><p class="small">On the booking page choose “I can’t find a time”. You see who else has an earlier time. There is no email to write and nothing is stored about you.</p><p style="margin-top:.7rem"><a class="btn sm" href="#book">Go to booking</a></p></div>
  <div class="card"><h3>If something went wrong</h3><p class="small">A complaint about an ombuds, using the form below. No name or contact details needed.</p></div></div>
 <div class="card stack" id="concernform"><h3>If something went wrong</h3><p>Tell us here. It reaches one named person who is not your ombuds’s mentor and does not report to our director. There is no field for a name, an email address or a phone number, so it is anonymous.</p>
  ${
    S.concern.sent
      ? `<div class="callout ok"><b class="t">Thank you</b>Your message was passed on. We cannot reply, because we do not know who you are. If the same thing comes up more than once, that is how we notice.</div>`
      : `<div class="field"><label for="cn-c">What kind of concern is it?</label><select id="cn-c" data-model="concern.cat"><option value="">Choose…</option>${CCAT.map(x => `<option ${S.concern.cat === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
  <div class="field"><label for="cn-t">What happened? <span class="muted">(optional, please keep it short)</span></label><textarea id="cn-t" rows="4" data-model="concern.text" style="font:inherit;padding:.65rem;border:1.5px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);width:100%">${esc(S.concern.text)}</textarea><span class="small muted">Please do not include your name or contact details.</span></div>
  ${S.concern.err ? `<div class="callout bad" role="alert">${esc(S.concern.err)}</div>` : ''}<div class="row"><button class="btn primary" data-act="sendConcern">Send</button></div>`
  }
  <p style="margin-top:.6rem"><b>What we can do.</b> Listen properly. Speak to the ombuds. Notice if the same thing comes up more than once. Where it is serious, stand someone down.</p><p style="margin-top:.6rem"><b>What we cannot do, and we would rather say it now.</b> We cannot establish what was said in your conversation. Nobody recorded it and nobody took notes — which is the promise we made you, and it cuts both ways. We will not be able to tell you that we proved anything.</p></div>
 <section class="stack refer"><h2>For referrers</h2><h3>When to send someone here</h3><p>If someone brings you a difficulty you are part of, or that concerns your authority, or that they are clearly struggling to raise with you — that is the moment. Also: when you have listened well and got nowhere, when you are not sure you can stay neutral, and when what they need is time you do not have.</p>
  <h3>What you do</h3><p>Give them the link, or one of our cards. Tell them it is confidential and nothing gets back to you. Then step back.</p>
  <h3>What you will not be told</h3><p>Whether they went. What was said. What they decided to do. We know that is uncomfortable, particularly when you care about the outcome and feel responsible for the person. But a service that reports back to the people someone is in conflict with is not confidential, and everyone in the community would work that out quickly. Your not knowing is what makes it work.</p>
  <h3>What you can tell them</h3><p>It is free, confidential, and an hour. They choose who they speak to. Nobody will investigate or decide anything. Nothing will come back to the temple.</p>
  <div class="card flat"><b>Wallet card.</b> Front: <i>Somewhere to think it through. An hour, in confidence, with someone outside it all.</i> Back: URL · QR code · Free. Confidential. You choose who you speak to.</div></section></div>`;
}
ACT.sendConcern = () => {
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
  c.err = '';
  S.inboxes.conc.push({
    id: 'c' + Date.now(),
    from: 'anonymous form, no contact kept',
    cat: c.cat,
    text: (c.text || '').trim() || '(category only)',
    gone: false,
  });
  c.sent = true;
  render();
};
function pUrgent() {
  return `<div class="stack-lg" style="max-width:720px"><h1>If you need help right now, this is not the right place.</h1>
 <p>We are honest about that rather than sorry about it. ISKCON Resolve books conversations at least two days ahead, with volunteers around the world. There is nobody waiting at this end tonight.</p>
 <p>If you or someone else is in danger, or you cannot keep yourself safe, contact your local emergency number.</p>
 <div class="card"><h3>If a child or an adult at risk is in danger</h3><p>Contact your local authority or the police. Within ISKCON, the Child Protection Office handles these matters directly — it is separate from this service and can be reached at <span class="chip warn">[contact to be supplied]</span>.</p></div>
 <div class="card"><h3>If you are in distress but not in danger</h3><p><span class="chip warn">[Regional helplines, listed by country, to be supplied]</span> These are staffed by people trained for exactly this, right now.</p></div>
 <div class="card"><h3>When you are ready</h3><p>We will still be here. Book when the moment is less sharp.</p></div></div>`;
}
function pStories() {
  return `<div class="stack-lg" style="max-width:760px"><h1>Stories</h1>
 <div class="grid g2">${[1, 2, 3, 4].map(i => `<div class="card flat"><span class="chip">Composite scenario ${i}</span><p class="small muted" style="margin-top:.5rem">Copy to be supplied by ISKCON Resolve. Each story will be clearly labelled as a composite, not a real case.</p></div>`).join('')}</div>
 <section class="stack"><h2>If a concern has been raised about you</h2><p>You may have heard that someone has spoken to an ombuds about a situation involving you. That is an unsettling thing to learn, and it is worth being clear about what it does and does not mean.</p><p>It does not mean a complaint has been made against you. It does not mean anyone is investigating. Nothing has been recorded, and nothing has been reported to anyone.</p><p>It means someone wanted to think through a difficult situation with a person outside it.</p>
 <h3>You can do the same</h3><p>This service is not for complainants. It is for anyone in a conflict, on any side of it. You can book your own conversation, in confidence, on the same terms — with a different ombuds, so neither conversation affects the other.</p>
 <h3>If mediation is suggested later</h3><p>It is voluntary. Nobody can require you to take part, and declining is not treated as an admission of anything.</p><p><a class="btn primary" href="#book">${t('cta_find')}</a></p></section>
 <p class="small muted">In the build plan this page is deliberately made after launch, once a quarter of real use has shown what people need from it.</p></div>`;
}

/* ---------- Privacy policy and Terms of Service (DRAFT v0.1: placeholders in [square brackets] need the organisation's decision; legal review needed before final) ---------- */
const LEGAL_DRAFT = `<div class="callout warn small"><b class="t">Draft for review</b>This is version 0.1. Items in [square brackets] are decisions for the organisation, and the whole text should be checked by a lawyer before it is treated as final.</div>`;
const legalLinks = cur =>
  `<nav class="legalnav" aria-label="Legal pages">${[
    ['privacy', 'Privacy, in plain words'],
    ['privacy-policy', 'Privacy Policy'],
    ['terms', 'Terms of Service'],
  ]
    .map(([h, l]) => (h === cur ? `<span aria-current="page">${l}</span>` : `<a href="#${h}">${l}</a>`))
    .join('')}</nav>`;
function pPrivacyPolicy() {
  return `<div class="stack-lg legal"><div class="stack" style="max-width:760px"><h1>Privacy Policy</h1><p>What ISKCON Resolve collects when you use this website and book a conversation, why, how long we keep it, who else handles it, and the choices you have. “Privacy, in plain words” shows the same facts step by step.</p><p class="small muted">Version 0.1 · Effective date: [to be set on publication]</p></div>
 ${LEGAL_DRAFT}
 <section><h2>1. Who we are</h2><p>ISKCON Resolve is a confidential ombuds service for the ISKCON community, established in 2002 under charter from the GBC. The organisation responsible for this website is [legal name and address to be confirmed]. You can reach us through the <a href="#contact">Contact</a> page [a privacy contact address will be added here].</p></section>
 <section><h2>2. The short version</h2><p>The service is built so that we cannot tell who you are. There are no accounts for visitors. You do not need to give a name, and nowhere on the booking pages is there a box for one. Nobody at ISKCON Resolve keeps a record of what you say in a conversation.</p></section>
 <section><h2>3. What we collect, and why</h2>
  <ul>
   <li><b>Your booking.</b> A number for the booking and a number for you (for example “contact-12” and “anonymous-user-7”), the language you chose, the part of the world you are in (a region, not a place), the time, which ombuds you chose, whether you want your camera off, whether a trainee may join, how many people are joining, and whether you came by browsing or by the questions. This is used only to run your conversation and to see that the service is working.</li>
   <li><b>Your ticket link.</b> A private random code. We store only a one-way fingerprint of it, so we can recognise your link but cannot work it out, and nobody can look up a booking by a person.</li>
   <li><b>A name and email address, only if you choose to give them.</b> They are used to email your confirmation, a reminder if you ask for it, and a short follow-up. They are stored encrypted, with the key kept apart from the database and its backups.</li>
   <li><b>Survey answers and anonymous messages, only if you send them.</b> They are not linked to your booking. Times are rounded to the week. Messages are checked for email addresses and phone numbers, which we ask you not to include.</li>
   <li><b>Anonymous counters.</b> Simple tallies, such as how many people reached each step. They cannot be traced to a person.</li>
   <li><b>The web server log.</b> Like any website, our web server keeps a standard access log: the time, the page asked for, your IP address and your browser. This is for security and for fixing faults. The booking system does not read it and it is not part of any record.</li>
   <li><b>Cookies.</b> None for visitors. Ombuds and staff signing in use one essential cookie to stay signed in. We use no analytics, advertising or tracking tools.</li>
   <li><b>The video call.</b> We create a Google Meet link for your conversation. We do not record calls. Google handles the call under its own terms.</li>
   <li><b>After a conversation.</b> Your ombuds destroys their own notes when your matter closes. They record a few fixed-choice answers (no names and no free text) so that the service can report in numbers. Reports hide any figure below five.</li>
   <li><b>If you offer to serve as an ombuds.</b> The form on the “Serve as Ombuds” page asks for your name, email address, languages, a rough location and an optional note, and only so that we can reply. They are seen by the Project Manager, and deleted once you are invited or declined, and in any case after 90 days. If you are invited, you then give your own details in the onboarding, which are kept for as long as you serve.</li>
  </ul></section>
 <section><h2>4. The one limit of confidentiality</h2><p>If a child or an adult at risk is in danger of serious harm, that has to go to the ISKCON Child Protection Office, which handles these matters and is separate from us. Your ombuds will tell you if that happens.</p></section>
 <section><h2>5. How long we keep things</h2>
  <table class="kept legaltable"><thead><tr><th>What</th><th>How long</th></tr></thead><tbody>
   <tr><td>Exact time, ticket and video link</td><td>Deleted 30 days after your last conversation, or sooner if you cancel or delete your ticket</td></tr>
   <tr><td>Optional name and email</td><td>Deleted at the same time, or sooner if you remove them</td></tr>
   <tr><td>Web server log</td><td>About ten days</td></tr>
   <tr><td>Booking numbers, region group, language and fixed-choice answers</td><td>[retention period to be confirmed]. They hold nothing that identifies you</td></tr>
   <tr><td>Survey answers and counters</td><td>[retention period to be confirmed]. They are not linked to any booking</td></tr>
   <tr><td>Backups of the database</td><td>Daily copies are kept for 14 days, so deleted details can remain in a backup for up to two weeks</td></tr>
  </tbody></table></section>
 <section><h2>6. Who else handles your information</h2><p>Our website and database are hosted with Amazon Web Services in Sydney, Australia. Google provides the video link and, if you give an email address, sends our emails. We do not sell information, and we do not share it for advertising. Ombuds around the world see only what is needed for their own bookings, as numbers.</p></section>
 <section><h2>7. Your choices</h2><ul>
  <li>You can cancel or delete your booking at any time from your ticket link. That removes the exact time, the ticket and the video link.</li>
  <li>If you gave an email address, you can remove it from your ticket page.</li>
  <li>Because we do not know who you are, we cannot search for you. Your ticket link is the only key to your booking, and we cannot recover it if it is lost.</li>
  <li>Depending on where you live, you may have legal rights over information about you (such as to see, correct or delete it, or to object to its use). We will honour these as far as the design allows. Write to [privacy contact address to be added]. You may also complain to your local data protection authority.</li></ul></section>
 <section><h2>8. Security</h2><p>The site uses HTTPS. Ticket links are stored only as fingerprints, emails are encrypted, access for staff is limited to what their role needs, and we review who has access every quarter. No system is perfectly secure, and we will tell people affected, where the law requires, if something goes wrong.</p></section>
 <section><h2>9. Children</h2><p>This service is for adults. [Minimum age to be confirmed.]</p></section>
 <section><h2>10. Changes to this policy</h2><p>If we change this policy we will update the version and date above and, for significant changes, say so on this page.</p></section>
 <section><h2>11. Contact</h2><p>Questions about this policy: [privacy contact address to be added], or through the <a href="#contact">Contact</a> page.</p></section>
 ${legalLinks('privacy-policy')}</div>`;
}

function pTerms() {
  return `<div class="stack-lg legal"><div class="stack" style="max-width:760px"><h1>Terms of Service</h1><p>The rules for using ISKCON Resolve, in plain words. The Terms and Conditions are set out below.</p><p class="small muted">Version 0.1 · Effective date: [to be set on publication]</p></div>
 ${LEGAL_DRAFT}
 <section><h2>Terms and Conditions</h2>
  <ol class="clauses">
   <li><b>Agreement.</b> By booking a conversation or using this website you agree to these terms. If you do not agree, please do not use the service.</li>
   <li><b>What the service is.</b> ISKCON Resolve offers free, voluntary and confidential conversations of up to about an hour, by video, with a trained and neutral ombuds. An ombuds listens, helps you understand your situation and your options, and explains what each path involves.</li>
   <li><b>What the service is not.</b> An ombuds does not investigate, take sides, make decisions, represent you, or report you to anyone. The service is not an emergency service, and it is not legal, medical or psychological advice. It is not a formal complaint or grievance process. If you or someone else is in danger, contact the emergency services or see <a href="#urgent">Urgent help</a>.</li>
   <li><b>Who may use it.</b> Any adult in the ISKCON community who is involved in, or affected by, a conflict or difficulty, on any side of it. [Minimum age to be confirmed.]</li>
   <li><b>Booking.</b> Booking is free. Conversations are booked at least two days ahead and up to five weeks ahead. You can cancel or move a booking from your ticket link; please do so in good time. An ombuds may occasionally need to change a time, and we will try to offer you another. [Wording on repeated missed bookings to be confirmed.]</li>
   <li><b>Your ticket link.</b> Your private ticket link is the key to your booking. Anyone who has it can view, move or cancel the booking, so keep it private. We cannot recover a lost link.</li>
   <li><b>How we ask you to behave.</b> Be respectful, and do not harass, threaten or abuse an ombuds or anyone else. Do not record a conversation, or share a recording, unless everyone in it has agreed. Do not put other people’s contact details in any form. Do not try to disrupt or break into the website.</li>
   <li><b>Confidentiality and its limit.</b> What you say in a conversation is confidential, and nobody at ISKCON Resolve keeps a record of it. There is one exception: if a child or an adult at risk is in danger of serious harm, that has to go to the ISKCON Child Protection Office, and your ombuds will tell you if that happens. [Any wording on disclosures required by law to be added after legal review.]</li>
   <li><b>Independence.</b> Ombuds are trained volunteers, independent of temple management. They give no guarantee of any outcome. What an ombuds says is their own view, not the official position of ISKCON, and is not legal advice.</li>
   <li><b>Video and other services.</b> Conversations use Google Meet or, if that is not available, another video link. Those services have their own terms and privacy policies. If a call fails for technical reasons, we will help you book another.</li>
   <li><b>Ending a conversation.</b> An ombuds may end a conversation, and we may cancel a booking, if the conversation becomes abusive or unsafe.</li>
   <li><b>No warranty.</b> The service is provided as it is, by volunteers, and times and availability are not guaranteed.</li>
   <li><b>Limits on liability.</b> To the fullest extent the law allows, ISKCON Resolve and its volunteers are not liable for loss arising from your use of the service or from relying on a conversation. Nothing in these terms limits any liability that cannot be limited by law. [Wording to be confirmed by a lawyer.]</li>
   <li><b>Your information.</b> How we handle information is described in the <a href="#privacy-policy">Privacy Policy</a> and in <a href="#privacy">Privacy, in plain words</a>.</li>
   <li><b>Changes.</b> We may change these terms. The version and date at the top of this page will show when. Using the service after a change means you accept it.</li>
   <li><b>Governing law.</b> These terms are governed by the law of [jurisdiction to be confirmed], and disputes will be dealt with by the courts of [to be confirmed].</li>
   <li><b>Contact.</b> Questions about these terms: [contact address to be added], or through the <a href="#contact">Contact</a> page.</li>
  </ol></section>
 ${legalLinks('terms')}</div>`;
}

function pPrivacy() {
  const rows = [
    [
      'Arrival',
      'One anonymous page count; language chosen as a counter',
      'No session recording, no heatmaps, no ad tags, no cookies.',
    ],
    ...(LIVE
      ? [
          [
            'Web server log',
            'Like any website, our web server keeps a standard access log: the time, the page asked for, your IP address and your browser. It is kept for about ten days, for security and for fixing faults. The booking system never reads it and it is not part of any record.',
            'What you chose or typed. The log shows that a page was asked for, not what you did there.',
          ],
        ]
      : []),
    ['Door chosen', 'Which door, and whether it ended in a booking', 'Which profiles were viewed, and in what order'],
    [
      'Your questions',
      'Independent counters: language, region, man or woman and, only if you choose to answer, the kind of concern and whether it is your first time. Each answer is its own tally.',
      'The combination. Nothing leaves your device while people are matched, and the optional answers are never saved with your booking.',
    ],
    ['Connection check', 'The answer, and whether she continued or changed', 'What the connection was'],
    [
      'Booking',
      'A contact number (contact-M), an anonymous-user number (anonymous-user-N), the region and language chosen, the time. The exact time is deleted at 30 days.' +
        (LIVE && LV.mail
          ? ' Only if you choose to be emailed: any name and an email address, encrypted, deleted at 30 days or when you remove it.'
          : ''),
      LIVE && LV.mail
        ? 'Name, email, phone number: never required. An email address is kept only if you offer one.'
        : 'Name, email, phone number — never asked',
    ],
    ['Trainee consent', 'Yes or no, against the booking', 'The reason for a no. Never asked.'],
    ['The conversation', 'Nothing', 'Everything. No recording, transcript, or notes held by the organisation.'],
    ['Closing', 'Fixed categories only: location, who, risk, issues, what the ombuds did', 'Free text of any kind'],
    [
      'Survey',
      'Ten fixed questions and an optional comment, week-rounded, unconnected to the booking',
      'Anything that could reconnect the two',
    ],
  ];
  return `<div class="stack-lg"><div class="stack" style="max-width:720px"><h1>Privacy, in plain words</h1><p>We would rather show you what we keep than ask you to trust a policy. This is every step, and what is and is not kept at it.</p></div>
 <div class="card scroll"><table class="kept"><thead><tr><th>Step</th><th>Kept</th><th>Not kept</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${r[0]}</b></td><td class="y">${r[1]}</td><td class="n">${r[2]}</td></tr>`).join('')}</tbody></table></div>
 <div class="callout" style="max-width:720px"><b class="t">What confidential means here</b><p>${t('conf_p1')}</p><p style="margin-top:.6rem">${t('conf_p2')}</p></div>${legalLinks('privacy')}</div>`;
}
