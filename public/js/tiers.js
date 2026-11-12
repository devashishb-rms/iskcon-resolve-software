/* ===== Live mode: the optional Trainee and Mentor tiers, offboarding, and the access review (spec 1.2, 1.8, 1.9, 1.10) =====
   Everything here stays out of sight unless Admin > Options has the tiers switched on (offboarding and the access review are always available).
   A mentor sees counts and flags only: never what a matter was about, who it concerned, or a case number. */
const LV4 = {
  ment: null,
  mentLoading: false,
  mentErr: '',
  access: null,
  accessLoading: false,
  accessErr: '',
  accessMsg: '',
  review: null,
  off: null,
  msg: '',
};
const tiersOn = () => !!(LV.me && LV.me.tiers);

/* ---------- the trainee's workspace ---------- */
function trainTab() {
  const u = LV.me;
  return `<div class="stack"><div class="card stack"><h2 style="font-size:1.3rem">Welcome to your training</h2>
   <p>You are a <b>trainee</b>. Trainees do not take bookings and are never shown to visitors. ${u.mentorName ? `Your mentor is <b>${esc(u.mentorName)}</b>.` : '<b>A mentor has not been assigned to you yet.</b> The Project Manager will do that.'}</p>
   <p class="muted">Your mentor guides your practice and tells the Project Manager when you are ready. At that point you are promoted to ombuds, and you set your availability and monthly limit.</p></div>
   <div class="card flat"><b>Training materials and sessions you may join</b><p class="small muted" style="margin-top:.3rem">They are shared by your mentor and on the organisation's shared drive, not in this system. Nothing about a real conversation is ever shown to a trainee here.</p></div>
   <p class="small muted">Use the Profile tab to keep your own details up to date. Anything a visitor would read is checked by the Project Manager first.</p></div>`;
}

/* ---------- the mentor's view: counts and flags only ---------- */
async function loadMentees() {
  LV4.mentLoading = true;
  try {
    LV4.ment = (await api('/me/mentees')).mentees;
    LV4.mentErr = '';
  } catch (e) {
    LV4.ment = null;
    LV4.mentErr = e.message;
  }
  LV4.mentLoading = false;
  if (LV.mt === 'ment') render();
}
function mentTab() {
  if (LV4.ment === null) {
    if (!LV4.mentLoading) loadMentees();
    return LV4.mentErr
      ? `<div class="callout bad" role="alert">${esc(LV4.mentErr)} <button class="btn sm" data-act="mtRetry">Try again</button></div>`
      : loadingBlock('Loading your mentees');
  }
  const L = LV4.ment;
  return `<div class="stack-lg"><div><h2>Your mentees</h2><p class="muted">You see <b>counts and flags only</b>: how many conversations, whether a matter has reached a third conversation, and how they are. Never what a matter was about, who it concerned, or a case number. Practice reflections stay in the mentors' shared drive.</p></div>
   ${L.length ? `<div class="card scroll"><table class="kept"><thead><tr><th>Name</th><th>Conversations</th><th>This month</th><th>Reached a third</th><th>Mentor not yet consulted</th><th>Wellbeing, last 90 days</th><th>Last recorded</th></tr></thead><tbody>${L.map(m => `<tr><td><b>${esc(m.name)}</b><br><span class="chip">${m.role === 'trainee' ? 'Trainee' : 'Ombuds'}</span></td><td>${m.conversations}</td><td>${m.thisMonth}</td><td>${m.reachedThree}</td><td>${m.mentorNotYet ? `<span class="chip warn">${m.mentorNotYet}</span>` : '0'}</td><td>${m.wellbeing.heavy || m.wellbeing.limit ? `<span class="chip ${m.wellbeing.limit ? 'bad' : 'warn'}">${m.wellbeing.heavy} heavy · ${m.wellbeing.limit} at the limit</span>` : '<span class="chip ok">no flags</span>'}</td><td>${m.lastRecorded ? esc(fmtL(m.lastRecorded, 'en-GB', { day: 'numeric', month: 'short' })) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card flat"><b>No mentees yet.</b><p class="small muted" style="margin-top:.3rem">When the Project Manager assigns someone to you, they appear here.</p></div>'}</div>`;
}
ACT.mtRetry = () => {
  LV4.mentErr = '';
  loadMentees();
};

/* ---------- admin: tier columns in the panel, mentor choice, promotion ---------- */
const mentorsOf = () =>
  ((LV2.ad && LV2.ad.list) || []).filter(o => o.role === 'ombuds' && o.isMentor && o.status !== 'closed');
const tierHead = () => (tiersOn() ? '<th>Tier</th><th>Mentor</th>' : '');
function tierCells(o) {
  if (!tiersOn()) return '';
  const ms = mentorsOf().filter(m => m.id !== o.id),
    tier =
      o.role === 'trainee'
        ? '<span class="chip warn">Trainee</span>'
        : o.isMentor
          ? '<span class="chip brand">Mentor</span>'
          : '<span class="chip">Ombuds</span>';
  return `<td>${tier}${o.menteeCount ? `<br><span class="small muted">${o.menteeCount} mentee${o.menteeCount === 1 ? '' : 's'}</span>` : ''}</td><td>${o.status === 'closed' ? '—' : `<label class="sr" for="mt-${o.id}">Mentor for ${esc(o.name || '')}</label><select id="mt-${o.id}" data-tier="mentor" data-id="${o.id}"><option value="">None</option>${ms.map(m => `<option value="${m.id}" ${o.mentorId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>`}</td>`;
}
function tierActions(o) {
  if (o.status === 'closed') return '';
  let h = '';
  if (tiersOn() && o.role === 'ombuds' && o.status !== 'invited' && o.status !== 'pending')
    h += ` <button class="btn sm quiet" data-act="adMentorFlag" data-id="${o.id}" data-on="${o.isMentor ? 0 : 1}">${o.isMentor ? 'Not a mentor' : 'Make mentor'}</button>`;
  if (tiersOn() && o.role === 'trainee' && o.status === 'live')
    h += ` <button class="btn sm" data-act="adPromote" data-id="${o.id}">Promote to ombuds</button>`;
  if (o.status === 'live' || o.status === 'paused')
    h += ` <button class="btn sm danger" data-act="adOffboard" data-id="${o.id}">Offboard</button>`;
  return h;
}
/* in the review card: the mentor is chosen before approval (spec 1.8) */
function mentorPick(o) {
  if (!tiersOn() || o.status !== 'pending') return '';
  const ms = mentorsOf();
  return `<div class="field" style="max-width:340px"><label for="mp-${o.id}">Their mentor ${ms.length ? '<span class="muted">(needed before approval)</span>' : '<span class="muted">(no mentors yet: mark an ombuds as a mentor first)</span>'}</label><select id="mp-${o.id}" data-tier="mentor" data-id="${o.id}"><option value="">Choose…</option>${ms.map(m => `<option value="${m.id}" ${o.mentorId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>`;
}
function roleChoice() {
  if (!tiersOn()) return '';
  return `<fieldset class="fs"><legend class="legend">They will be a</legend><div class="choices">${[
    ['ombuds', 'Ombuds', 'Takes bookings once approved and available.'],
    ['trainee', 'Trainee', 'Does not take bookings and is never shown to visitors. Promoted when ready.'],
  ]
    .map(
      ([v, l, h], i) =>
        `<label class="choice" style="align-items:flex-start"><input type="radio" name="role" value="${v}" ${i === 0 ? 'checked' : ''}><span><b>${l}</b><br><span class="small muted">${h}</span></span></label>`
    )
    .join('')}</div></fieldset>`;
}
async function tierDo(path, body, msg) {
  try {
    await api(path, body);
    LV2.ad.msg = msg;
  } catch (e) {
    LV2.ad.msg = '';
    alert(e.message);
  }
  await loadAdmin();
}
document.addEventListener('change', e => {
  const t = e.target;
  if (!LIVE || !t.dataset || t.dataset.tier !== 'mentor') return;
  tierDo(
    '/admin/mentor',
    { id: t.dataset.id, mentorId: t.value || null },
    t.value ? 'Mentor assigned.' : 'Mentor removed.'
  );
});
ACT.adMentorFlag = a =>
  tierDo(
    '/admin/mentor-flag',
    { id: a.dataset.id, isMentor: a.dataset.on === '1' },
    a.dataset.on === '1' ? 'They are now a mentor.' : 'They are no longer a mentor.'
  );
ACT.adPromote = a => {
  if (confirm('Promote this trainee to ombuds? They will then be able to set their availability.'))
    tierDo('/admin/promote', { id: a.dataset.id }, 'Promoted to ombuds.');
};

/* ---------- offboarding (spec 1.10): a checklist that is enforced ---------- */
ACT.adOffboard = a => {
  const o = LV2.ad.list.find(x => x.id === a.dataset.id);
  LV4.off = {
    id: o.id,
    name: o.name || o.invitedName,
    upcoming: o.upcoming || 0,
    bookings: false,
    notes: false,
    restated: false,
    err: '',
    busy: false,
  };
  render();
  const c = document.getElementById('offcard');
  if (c) c.scrollIntoView({ block: 'center' });
};
function offboardCard() {
  const F = LV4.off;
  return `<form class="card stack" id="offcard" data-live-form="none" novalidate aria-label="Offboard ${esc(F.name)}"><h3>Offboard ${esc(F.name)}</h3>
   <p class="muted">A volunteer panel turns over, so this is done on a checklist, in this order. Their profile leaves every visitor list first; their access ends last.</p>
   <ol class="small" style="margin:0 0 .2rem 1.1rem"><li>The profile is withdrawn from every visitor list <b>(done automatically when you finish)</b></li></ol>
   ${F.upcoming ? `<label class="choice" style="align-items:flex-start"><input type="checkbox" data-off="bookings" ${F.bookings ? 'checked' : ''}><span><b>They have ${F.upcoming} upcoming conversation${F.upcoming === 1 ? '' : 's'}, and I have honoured or handed them over personally.</b><br><span class="muted small">Never cancelled by an automated email.</span></span></label>` : '<p class="small">No upcoming conversations to hand over.</p>'}
   <label class="choice" style="align-items:flex-start"><input type="checkbox" data-off="notes" ${F.notes ? 'checked' : ''}><span><b>Their private working notes are confirmed destroyed.</b></span></label>
   <label class="choice" style="align-items:flex-start"><input type="checkbox" data-off="restated" ${F.restated ? 'checked' : ''}><span><b>I have restated, to them, that their confidentiality obligations continue after leaving.</b></span></label>
   ${F.err ? `<div class="callout bad" role="alert">${esc(F.err)}</div>` : ''}
   <div class="row"><button type="button" class="btn danger" data-act="adOffDo" ${F.busy ? 'disabled' : ''}>${F.busy ? 'Closing…' : 'Close this account'}</button><button type="button" class="btn quiet" data-act="adOffCancel">Cancel</button></div></form>`;
}
document.addEventListener('change', e => {
  const t = e.target;
  if (LIVE && t.dataset && t.dataset.off && LV4.off) {
    LV4.off[t.dataset.off] = t.checked;
  }
});
ACT.adOffCancel = () => {
  LV4.off = null;
  render();
};
ACT.adOffDo = async () => {
  const F = LV4.off;
  F.err = '';
  if (F.upcoming && !F.bookings) {
    F.err = 'Please confirm what has happened to their upcoming conversations.';
    render();
    return;
  }
  if (!F.notes || !F.restated) {
    F.err = 'Please confirm every step of the checklist.';
    render();
    return;
  }
  F.busy = true;
  render();
  try {
    await api('/admin/offboard', {
      id: F.id,
      bookingsHandled: F.bookings,
      notesDestroyed: F.notes,
      restated: F.restated,
    });
    LV2.ad.msg = `${F.name} has been offboarded. Their profile is withdrawn and their access is closed.`;
    LV4.off = null;
    await loadAdmin();
  } catch (e) {
    F.busy = false;
    F.err = e.message;
    render();
  }
};

/* ---------- admin > Access: who can see what, who has an account, and the quarterly review ---------- */
const MATRIX = [
  [
    'Trainee',
    'Training materials; sessions they are allowed to join',
    'Bookings. Their calendar exists but is not published.',
  ],
  [
    'Ombuds',
    'Their own calendar, their own bookings, their own closing records',
    'Any other ombuds’s records. There is no panel-wide view.',
  ],
  [
    'Mentor',
    'All of the above, plus their mentees’ conversation counts, wellbeing flags, and that a mentee’s matter has passed three conversations',
    'Case content. Who a matter concerns.',
  ],
  [
    'Project Manager',
    'Panel profiles, onboarding, the funnel and the reports, legal names (admin only)',
    'What was said in any conversation.',
  ],
  ['Director', 'Aggregates, the panel list, coverage and capacity', 'What was said in any conversation. Permanently.'],
];
async function loadAccess() {
  LV4.accessLoading = true;
  try {
    LV4.access = await api('/admin/access');
    LV4.accessErr = '';
    if (!LV4.review) LV4.review = LV4.access.items.map(() => false);
  } catch (e) {
    LV4.access = null;
    LV4.accessErr = e.message;
  }
  LV4.accessLoading = false;
  if (LV2.ad && LV2.ad.tab === 'access') render();
}
function adAccess() {
  if (!LV4.access) {
    if (!LV4.accessLoading) loadAccess();
    return LV4.accessErr
      ? `<div class="callout bad" role="alert">${esc(LV4.accessErr)} <button class="btn sm" data-act="acRetry">Try again</button></div>`
      : loadingBlock('Loading');
  }
  const A = LV4.access,
    ev = A.evidence,
    R = LV4.review || [];
  return `<div class="stack-lg"><p class="muted">Different people have different levels of access, according to their role. Nobody, at any level, can read what was said in a conversation: there is no such view and no override.</p>
   <section class="card scroll"><h3>Who can see what</h3><table class="kept"><thead><tr><th>Role</th><th>Can see</th><th>Cannot see</th></tr></thead><tbody>${MATRIX.filter(
     r => A.tiers || !['Trainee', 'Mentor'].includes(r[0])
   )
     .map(([r, c, n]) => `<tr><td><b>${r}</b></td><td class="y">${esc(c)}</td><td class="n">${esc(n)}</td></tr>`)
     .join(
       ''
     )}</tbody></table>${A.tiers ? '' : '<p class="small muted" style="margin-top:.5rem">The Trainee and Mentor tiers are switched off (Admin > Options).</p>'}</section>
   <section class="card scroll"><h3>Who has an account</h3><table class="kept"><thead><tr><th>Name</th><th>Role</th><th>Status</th>${A.tiers ? '<th>Mentor</th>' : ''}</tr></thead><tbody>${A.people.map(p => `<tr><td><b>${esc(p.name || p.email || '—')}</b>${p.sample ? ' <span class="chip">Sample</span>' : ''}<br><span class="small muted">${esc(p.email || 'no login')}</span></td><td>${p.role === 'pm' ? 'Project Manager' : p.role === 'director' ? 'Director' : p.role === 'trainee' ? 'Trainee' : p.isMentor ? 'Ombuds, mentor' : 'Ombuds'}</td><td>${esc(p.status)}</td>${A.tiers ? `<td>${esc(p.mentorName || '—')}</td>` : ''}</tr>`).join('')}</tbody></table></section>
   <section class="card stack"><h3>Quarterly access review</h3><p class="muted">Done by the Project Manager and the Director together. Tick what you have checked. Two figures are checked for you.</p>
    <p class="small"><b>Checked by the system now:</b> ${ev.staleTimes === 0 ? 'no booking older than 30 days still holds an exact time' : `<span class="chip bad">${ev.staleTimes} older booking(s) still hold an exact time</span>`} · ${ev.staleAddresses === 0 ? 'no email address older than 30 days is stored' : `<span class="chip bad">${ev.staleAddresses} older address(es) are still stored</span>`} · ${ev.closedAccounts} closed account${ev.closedAccounts === 1 ? '' : 's'}.</p>
    <form data-live-form="none" novalidate class="stack" style="gap:.5rem">${A.items.map((t, i) => `<label class="choice" style="align-items:flex-start"><input type="checkbox" data-review="${i}" ${R[i] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</form>
    ${LV4.accessMsg ? `<div class="callout ok" role="status">${esc(LV4.accessMsg)}</div>` : ''}
    <div class="row"><button type="button" class="btn primary" data-act="acSave">Record this review</button></div>
    ${A.reviews.length ? `<div class="small"><b>Earlier reviews</b><ul style="margin:.3rem 0 0 1.1rem">${A.reviews.map(r => `<li>${esc(fmtL(r.at, 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))} · ${esc(r.by || '')} · ${r.done} of ${r.of} confirmed</li>`).join('')}</ul></div>` : ''}</section></div>`;
}
ACT.acRetry = () => {
  LV4.accessErr = '';
  loadAccess();
};
document.addEventListener('change', e => {
  const t = e.target;
  if (LIVE && t.dataset && t.dataset.review !== undefined && LV4.review) {
    LV4.review[+t.dataset.review] = t.checked;
    LV4.accessMsg = '';
  }
});
ACT.acSave = async () => {
  try {
    const j = await api('/admin/access-review', { items: LV4.review });
    LV4.accessMsg = j.complete
      ? 'Recorded: every item confirmed.'
      : 'Recorded. Some items were not confirmed: follow them up before the next review.';
    LV4.review = LV4.access.items.map(() => false);
    await loadAccess();
  } catch (e) {
    LV4.accessMsg = '';
    alert(e.message);
  }
};
