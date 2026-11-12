/* ===== Live mode: the ombuds' Records tab =====
   After each conversation the ombuds files a short report of fixed choices, and when the matter is finished closes it with a second short form.
   There is no text box anywhere: a form without a box cannot become a case file. The visitor is only ever a number. */
const LV3 = { data: null, loading: false, form: null, closing: null, msg: '', err: '', busy: false };
async function loadRecords() {
  LV3.loading = true;
  try {
    LV3.data = await api('/me/records');
    LV3.err = '';
  } catch (e) {
    LV3.data = null;
    LV3.err = e.message;
  }
  LV3.loading = false;
  if (LV.mt === 'rec') render();
}
const recWhen = (slot, off) =>
  slot
    ? `${fmtU(slot, off, 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${fmtU(slot, off, 'en-GB', O_T)}`
    : 'more than 30 days ago';
const rOpts = (key, list, sel, attrs) =>
  list
    .map(
      ([v, l]) =>
        `<label class="choice"><input type="radio" name="rf-${key}" value="${esc(v)}" data-rf="${key}" ${sel === v ? 'checked' : ''} ${attrs || ''}><span>${esc(l)}</span></label>`
    )
    .join('');

function recordsTab() {
  if (!LV3.data) {
    if (!LV3.loading) loadRecords();
    return LV3.err
      ? `<div class="callout bad" role="alert">${esc(LV3.err)} <button class="btn sm" data-act="recReload">Try again</button></div>`
      : loadingBlock('Loading your records');
  }
  const d = LV3.data,
    off = LV.me.off;
  return `<div class="stack-lg">
   ${LV3.msg ? `<div class="callout ok" role="status">${esc(LV3.msg)}</div>` : ''}
   <section class="stack"><h2>To record</h2><p class="muted">After each conversation, record the facts in a few fixed choices. There is no text box: nothing you type is kept, and the visitor stays a number. Your private notes are yours to destroy when the matter closes.</p>
    ${d.toRecord.length ? d.toRecord.map(t => recCard(t, off, d)).join('') : '<div class="card flat"><b>Nothing waiting.</b><p class="small muted" style="margin-top:.3rem">When a conversation has happened it appears here for you to record.</p></div>'}</section>
   <section class="stack"><h2>Open matters</h2>${d.openCases.length ? d.openCases.map(c => `<article class="card stack" style="gap:.5rem"><div class="row between"><div><b>Matter ${esc(c.caseNo)}</b><div class="small muted">${c.conversations} conversation${c.conversations === 1 ? '' : 's'} recorded · ${c.contacts.map(x => esc(x.id)).join(', ')}</div></div>${c.canClose ? `<button class="btn sm primary" data-act="recClose" data-case="${esc(c.caseNo)}">Close this matter</button>` : '<span class="chip">Record a conversation first</span>'}</div></article>`).join('') : '<p class="small muted">No open matters.</p>'}
    ${LV3.closing ? closeMatterForm(d) : ''}</section>
   <section class="stack"><h2>Closed</h2><p class="small muted">${d.closedCount} matter${d.closedCount === 1 ? '' : 's'} closed so far. A closed matter holds categories only and identifies nobody.</p></section></div>`;
}
ACT.recReload = async () => {
  LV3.err = '';
  await loadRecords();
};

/* --- the end-of-conversation report --- */
function recCard(t, off, d) {
  const open = LV3.form && LV3.form.contact === t.id,
    others = d.openCases.filter(c => !c.contacts.some(x => x.id === t.id));
  return `<article class="card stack" style="gap:.6rem"><div class="row between"><div><b>${esc(recWhen(t.slot, off))}</b><div class="small muted">${esc(t.id)} · ${esc(t.userId)} · conversation ${t.seq} in matter ${esc(t.caseNo)}</div></div>
    ${open ? '' : `<button class="btn sm primary" data-act="recOpen" data-id="${esc(t.id)}">Record this conversation</button>`}</div>
   ${t.mentorPrompt ? '<div class="callout warn small"><b class="t">Third conversation or more</b>From the third conversation with the same visitor, please speak to your mentor.</div>' : ''}
   ${open ? convForm(t) : `${others.length ? `<div class="row"><label class="small" for="lk-${esc(t.id)}">This is someone I have spoken with before:</label><select id="lk-${esc(t.id)}" data-link="${esc(t.id)}"><option value="">Choose the earlier matter…</option>${others.map(c => `<option value="${esc(c.contacts[0].id)}">Matter ${esc(c.caseNo)} (${esc(c.contacts.map(x => x.id).join(', '))})</option>`).join('')}</select></div>` : ''}`}</article>`;
}
function convForm(t) {
  const v = LV3.form.v,
    took = v.took_place,
    yes = took === 'yes',
    err = LV3.form.err;
  return `<form class="stack" data-live-form="none" novalidate aria-label="Record conversation ${esc(t.id)}">
   <fieldset class="fs"><legend class="legend">Did the conversation take place?</legend><div class="choices">${rOpts('took_place', CONV.took_place, took)}</div></fieldset>
   ${
     yes
       ? `<fieldset class="fs"><legend class="legend">How long did it run?</legend><div class="choices">${rOpts('duration_band', CONV.duration_band, v.duration_band)}</div></fieldset>
   <fieldset class="fs"><legend class="legend">Did you state the terms (confidentiality and what you can and cannot do) early?</legend><div class="choices">${rOpts('terms_stated_early', CONV.terms_stated_early, v.terms_stated_early)}</div></fieldset>
   <fieldset class="fs"><legend class="legend">Did you set out the options?</legend><div class="choices">${rOpts('options_set_out', CONV.options_set_out, v.options_set_out)}</div></fieldset>
   <fieldset class="fs"><legend class="legend">Cameras</legend><div class="choices">${rOpts('camera_state', CONV.camera_state, v.camera_state)}</div></fieldset>
   <fieldset class="fs"><legend class="legend">Where did the conversation point? <span class="muted">(any)</span></legend><div class="choices">${CONV.pointed_toward.map(([x, l]) => `<label class="choice"><input type="checkbox" data-rfm="pointed_toward" value="${esc(x)}" ${(v.pointed_toward || []).includes(x) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></fieldset>
   <fieldset class="fs"><legend class="legend">Was it a mismatch (a topic you do not take, or a connection you did not know about)?</legend><div class="choices">${rOpts('topic_mismatch', CONV.topic_mismatch, v.topic_mismatch)}</div></fieldset>
   ${
     v.topic_mismatch && v.topic_mismatch !== 'no'
       ? `<fieldset class="fs"><legend class="legend">What happened then?</legend><div class="choices">${rOpts(
           'mismatch_outcome',
           CONV.mismatch_outcome.filter(x => x[0] !== 'n/a'),
           v.mismatch_outcome
         )}</div></fieldset>`
       : ''
   }
   <fieldset class="fs"><legend class="legend">Did you give your direct contact details?</legend><div class="choices">${rOpts('gave_direct_contact', CONV.gave_direct_contact, v.gave_direct_contact)}</div></fieldset>
   ${t.mentorPrompt ? `<fieldset class="fs"><legend class="legend">Have you spoken to your mentor about this visitor?</legend><div class="choices">${rOpts('mentor_consulted', CONV.mentor_consulted, v.mentor_consulted)}</div></fieldset>` : ''}
   <fieldset class="fs"><legend class="legend">How are you? <span class="muted">(only a mentor can see this)</span></legend><div class="choices">${rOpts('wellbeing_flag', CONV.wellbeing_flag, v.wellbeing_flag)}</div></fieldset>`
       : ''
   }
   ${err ? `<div class="callout bad" role="alert">${esc(err)}</div>` : ''}
   <div class="row"><button type="button" class="btn primary" data-act="recSave" ${LV3.busy ? 'disabled' : ''}>${LV3.busy ? 'Saving…' : 'Save this report'}</button><button type="button" class="btn quiet" data-act="recCancel">Cancel</button></div></form>`;
}
ACT.recOpen = a => {
  LV3.form = { contact: a.dataset.id, v: { pointed_toward: [] }, err: '' };
  LV3.closing = null;
  LV3.msg = '';
  render();
};
ACT.recCancel = () => {
  LV3.form = null;
  LV3.closing = null;
  render();
};
ACT.recSave = async () => {
  const F = LV3.form,
    v = F.v;
  F.err = '';
  const need =
    v.took_place === 'yes'
      ? [
          'duration_band',
          'terms_stated_early',
          'options_set_out',
          'camera_state',
          'topic_mismatch',
          'gave_direct_contact',
          'wellbeing_flag',
        ]
      : ['took_place'];
  const t = LV3.data.toRecord.find(x => x.id === F.contact);
  if (!v.took_place) need.unshift('took_place');
  if (v.took_place === 'yes' && v.topic_mismatch && v.topic_mismatch !== 'no') need.push('mismatch_outcome');
  if (v.took_place === 'yes' && t && t.mentorPrompt) need.push('mentor_consulted');
  if (need.some(k => !v[k])) {
    F.err = 'Please answer every question.';
    render();
    return;
  }
  LV3.busy = true;
  render();
  try {
    const j = await api('/me/conversation', Object.assign({ contact: F.contact }, v));
    LV3.msg = `Recorded as conversation ${j.seq}.${j.mentorPrompt ? ' From the third conversation, please speak to your mentor.' : ''}`;
    LV3.form = null;
    await loadRecords();
    await loadBookings();
  } catch (e) {
    F.err = e.message;
  }
  LV3.busy = false;
  render();
};
document.addEventListener('change', async e => {
  const t = e.target;
  if (!LIVE || !t.dataset) return;
  if (t.dataset.rf && LV3.form) {
    LV3.form.v[t.dataset.rf] = t.value;
    if (t.dataset.rf === 'took_place' || t.dataset.rf === 'topic_mismatch') render();
  } else if (t.dataset.rfm && LV3.form) {
    const a = (LV3.form.v[t.dataset.rfm] = LV3.form.v[t.dataset.rfm] || []),
      i = a.indexOf(t.value);
    if (t.checked && i < 0) a.push(t.value);
    if (!t.checked && i >= 0) a.splice(i, 1);
  } else if (t.dataset.link && t.value) {
    try {
      await api('/me/link', { contact: t.dataset.link, sameAs: t.value });
      LV3.msg = 'Linked: you will record it as another conversation with the same person.';
      await loadRecords();
    } catch (er) {
      LV3.msg = '';
      LV3.err = er.message;
      render();
    }
  } else if (t.dataset.cf && LV3.closing) {
    const C = LV3.closing.v,
      k = t.dataset.cf;
    if (k === 'issues' || k === 'handled' || k === 'impacts') {
      const a = C[k],
        i = a.indexOf(t.value);
      if (t.checked && i < 0) a.push(t.value);
      if (!t.checked && i >= 0) a.splice(i, 1);
    } else if (k === 'risk') C.risk[+t.dataset.i] = t.checked;
    else if (k === 'notes') C.notes = t.checked;
    else C[k] = t.value;
  }
});

/* --- the closing form --- */
const HOURS = Array.from({ length: 40 }, (_, i) => (i + 1) / 2);
function closeMatterForm(d) {
  const C = LV3.closing.v,
    err = LV3.closing.err,
    risk = C.risk[0] || C.risk[1] || C.risk[2] ? 'high' : C.risk[3] ? 'medium' : 'low';
  return `<form class="card stack" data-live-form="none" novalidate aria-label="Close matter ${esc(LV3.closing.case)}"><h3>Close matter ${esc(LV3.closing.case)}</h3>
   <div class="fieldrow"><div class="field"><label for="cf-vcat">Visitor category <span class="muted">(your judgement; never asked of the visitor)</span></label><select id="cf-vcat" data-cf="vcat"><option value="">Not sure</option>${VISITOR_CATS.map(x => `<option ${C.vcat === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    <div class="field"><label for="cf-vc">How many visitors were there?</label><select id="cf-vc" data-cf="vcount">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${+C.vcount === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
   <fieldset class="fs"><legend class="legend">What it was about <span class="muted">(choose every issue that came up, in any group; ${C.issues.length} chosen)</span></legend>
    ${CATS.map(([g, subs], i) => `<details class="card flat" ${subs.some((x, j) => C.issues.includes(i + '.' + j)) ? 'open' : ''}><summary><b>${i + 1}. ${esc(g)}</b></summary><div class="choices" style="margin-top:.5rem">${subs.map((s, j) => `<label class="choice"><input type="checkbox" data-cf="issues" value="${i}.${j}" ${C.issues.includes(i + '.' + j) ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div></details>`).join('')}</fieldset>
   <fieldset class="fs"><legend class="legend">Risk <span class="muted">(recorded for the annual report only)</span></legend>
    ${['Is anyone unsafe?', 'Could this person lose something they cannot get back?', 'Does this look like a pattern rather than an incident?', 'Is anybody beyond them affected?'].map((q, i) => `<label class="choice"><input type="checkbox" data-cf="risk" data-i="${i}" ${C.risk[i] ? 'checked' : ''}><span>${esc(q)}</span></label>`).join('')}
    <p class="small">Recorded as <span class="chip ${risk === 'high' ? 'bad' : risk === 'medium' ? 'warn' : 'ok'}">${risk}</span> <span class="muted">The rating triggers nothing: no alert, no flag, no different handling.</span></p></fieldset>
   <fieldset class="fs"><legend class="legend">What you did <span class="muted">(choose any)</span></legend><div class="choices">${SERVICES.map(s => `<label class="choice"><input type="checkbox" data-cf="handled" value="${esc(s)}" ${C.handled.includes(s) ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div>
    ${C.handled.includes('Referred to the Child Protection Office') ? '<div class="callout warn small"><b class="t">Child protection</b>This matter has to go to the ISKCON Child Protection Office, which is separate from this service. Follow its procedure.</div>' : ''}</fieldset>
   ${
     (LV3.data.endedAs || []).length
       ? `<fieldset class="fs"><legend class="legend">How did the matter end?</legend><div class="choices">${LV3.data.endedAs
           .map(x => {
             const v = Array.isArray(x) ? x[0] : x,
               l = Array.isArray(x) ? x[1] : x;
             return `<label class="choice"><input type="radio" name="cf-ended" data-cf="ended" value="${esc(v)}" ${C.ended === v ? 'checked' : ''}><span>${esc(l)}</span></label>`;
           })
           .join('')}</div></fieldset>`
       : ''
   }
   <details class="card flat"><summary><b>Perceived or stated adverse impacts</b> <span class="muted small">(optional; ${C.impacts.length} chosen)</span></summary><div class="choices" style="margin-top:.5rem">${IMPACTS.map(s => `<label class="choice"><input type="checkbox" data-cf="impacts" value="${esc(s)}" ${C.impacts.includes(s) ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div></details>
   <div class="field" style="max-width:260px"><label for="cf-h">Hours spent in total, with preparation</label><select id="cf-h" data-cf="hours"><option value="">Choose…</option>${HOURS.map(h => `<option ${String(C.hours) === String(h) ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
   <label class="choice" style="align-items:flex-start"><input type="checkbox" data-cf="notes" ${C.notes ? 'checked' : ''}><span><b>I have destroyed my private notes for this matter.</b><br><span class="muted">Nothing is kept by the organisation: this is the only copy, and it is yours to destroy.</span></span></label>
   <div class="card flat small"><b>What will be stored</b><br>A case number, region and language, which door and the connection answer, trainee and camera choices, visitor category, the issue numbers you chose, the risk level, how many conversations and hours, what you did. <b>Not stored:</b> any name, contact detail, time of day or free text.</div>
   ${err ? `<div class="callout bad" role="alert">${esc(err)}</div>` : ''}
   <div class="row"><button type="button" class="btn primary" data-act="recDoClose" ${LV3.busy ? 'disabled' : ''}>${LV3.busy ? 'Closing…' : 'Close this matter'}</button><button type="button" class="btn quiet" data-act="recCancel">Cancel</button></div></form>`;
}
ACT.recClose = a => {
  LV3.closing = {
    case: a.dataset.case,
    v: {
      vcat: '',
      vcount: '1',
      issues: [],
      handled: [],
      impacts: [],
      risk: [false, false, false, false],
      hours: '',
      ended: '',
      notes: false,
    },
    err: '',
  };
  LV3.form = null;
  LV3.msg = '';
  render();
  const f = document.querySelector('form[aria-label^="Close matter"]');
  if (f) f.scrollIntoView({ block: 'start' });
};
ACT.recDoClose = async () => {
  const Z = LV3.closing,
    C = Z.v;
  Z.err = '';
  if (!C.issues.length) {
    Z.err = 'Please choose at least one issue.';
    render();
    return;
  }
  if (!C.handled.length) {
    Z.err = 'Please choose at least one thing you did.';
    render();
    return;
  }
  if ((LV3.data.endedAs || []).length && !C.ended) {
    Z.err = 'Please say how the matter ended.';
    render();
    return;
  }
  if (!C.hours) {
    Z.err = 'Please say roughly how many hours you spent.';
    render();
    return;
  }
  if (!C.notes) {
    Z.err = 'Please confirm that your private notes have been destroyed.';
    render();
    return;
  }
  LV3.busy = true;
  render();
  try {
    const j = await api('/me/close', {
      case: Z.case,
      visitor_category: C.vcat,
      visitors_count: +C.vcount,
      issues: C.issues,
      risk: C.risk,
      handled_as: C.handled,
      ended_as: C.ended || undefined,
      impacts: C.impacts,
      hours_spent: +C.hours,
      notes_destroyed: true,
    });
    LV3.msg = `Matter ${j.caseNumber} is closed. Risk was recorded as ${j.risk}, for the annual report only. It holds categories and nothing that identifies anyone.`;
    LV3.closing = null;
    await loadRecords();
  } catch (e) {
    Z.err = e.message;
  }
  LV3.busy = false;
  render();
};
