/* ===== Live mode: the three reports, in the admin panel (Reports tab) =====
   Capacity (the Director), funnel (the Project Manager), annual (for the GBC). Counts only. Any annual figure below five is shown as "fewer than five". */
const RP = { which: 'capacity', year: null, data: {}, loading: false, err: '' };
async function rpLoad() {
  RP.loading = true;
  RP.err = '';
  try {
    const j = await api(
      '/admin/reports?which=' + RP.which + (RP.which === 'annual' && RP.year ? '&year=' + RP.year : '')
    );
    RP.data[RP.which] = j;
    if (RP.which === 'annual' && !RP.year && j.years && j.years.length) RP.year = j.years[0];
  } catch (e) {
    RP.err = e.message;
  }
  RP.loading = false;
  render();
}
const rpN = n =>
  n == null ? '<span class="chip" title="Nothing below five is published">fewer than five</span>' : String(n);
const rpBars = (rows, key = 'n') => {
  const mx = Math.max(1, ...rows.map(r => r[key] || 0));
  return rows.map(r => barRow(r.label, r[key] || 0, mx, '', r[key] == null ? 'under 5' : r[key])).join('');
};
const pctTxt = p => (p == null ? '—' : p + '%');
function adReports() {
  const tabs = [
    ['capacity', 'Capacity'],
    ['funnel', 'Funnel'],
    ['annual', 'Annual report'],
  ];
  const d = RP.data[RP.which];
  if (!d && !RP.loading && !RP.err) rpLoad();
  return `<div class="stack-lg"><div class="row" role="tablist" aria-label="Reports">${tabs.map(([k, t]) => `<button class="btn sm ${RP.which === k ? 'primary' : ''}" role="tab" aria-selected="${RP.which === k}" data-act="rpTab" data-w="${k}">${t}</button>`).join('')}</div>
   ${RP.err ? `<div class="callout bad" role="alert">${esc(RP.err)} <button class="btn sm" data-act="rpRetry">Try again</button></div>` : RP.loading || !d ? `<p class="muted" role="status"><span class="spin" aria-hidden="true"></span> Loading…</p>` : RP.which === 'capacity' ? rpCapacity(d.capacity) : RP.which === 'funnel' ? rpFunnel(d.funnel) : rpAnnual(d)}</div>`;
}
ACT.rpTab = a => {
  RP.which = a.dataset.w;
  RP.err = '';
  render();
};
ACT.rpRetry = () => {
  RP.err = '';
  rpLoad();
};
ACT.rpYear = a => {
  RP.year = +a.value;
  RP.data.annual = null;
  rpLoad();
};
document.addEventListener('change', e => {
  const t = e.target;
  if (LIVE && t.dataset && t.dataset.act === 'rpYear') ACT.rpYear(t);
});

function rpCapacity(c) {
  const m = c.month;
  return `<div class="stack-lg"><p class="muted">For the Director, about fifteen minutes a month. Counts only: nothing here can show what was said. Per-person figures are for capacity and never leave this page.</p>
   <div class="grid g3"><div class="card"><div class="bignum">${m.held}</div><div class="small muted">conversations recorded this month</div></div><div class="card"><div class="bignum">${m.booked}</div><div class="small muted">booked this month (of ${m.limits} the panel allows)</div></div><div class="card"><div class="bignum">${m.limits ? Math.round((100 * m.booked) / m.limits) : 0}%</div><div class="small muted">of limits in use</div></div></div>
   <section class="stack"><h2>Each person against their own limit</h2><div class="card scroll"><table class="kept"><thead><tr><th>Name</th><th>This month</th><th>Next free time</th><th>Status</th>${c.people.some(p => p.wellbeing) ? '<th>Wellbeing flags, last 90 days</th>' : ''}</tr></thead><tbody>${c.people.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${p.bookedThisMonth} of ${p.limit}${p.share != null ? ` <span class="small muted">(${p.share}%)</span>` : ''}</td><td>${p.nextFreeDays == null ? '<span class="chip warn">none in 5 weeks</span>' : p.nextFreeDays + ' day' + (p.nextFreeDays === 1 ? '' : 's')}</td><td>${p.idleTwoMonths ? '<span class="chip warn">nothing for two months</span>' : '<span class="chip ok">active</span>'}</td>${p.wellbeing ? `<td>${p.wellbeing.heavy} heavy · ${p.wellbeing.limit} at the limit</td>` : ''}</tr>`).join('')}</tbody></table></div></section>
   <div class="grid g2"><section class="card"><h3>Days to the next free time, by language</h3>${c.daysByLanguage.map(x => barRow(x.lang, x.days == null ? 0 : x.days, Math.max(1, ...c.daysByLanguage.map(y => y.days || 0)), '', x.days == null ? 'none' : x.days + ' d')).join('')}<p class="small muted" style="margin-top:.4rem">A healthy overall figure can hide a three-week wait in one language.</p></section>
   <section class="card"><h3>Coverage gaps</h3>${c.languageGaps.length || c.regionGaps.length ? `<ul style="margin:.3rem 0 0 1.1rem">${c.languageGaps.map(g => `<li>${esc(g.lang)}: ${g.people} ${g.people === 1 ? 'person' : 'people'}</li>`).join('')}${c.regionGaps.map(g => `<li>${esc(g.region)}: ${g.serving} can take matters from there</li>`).join('')}</ul>` : '<p>Every language and region has more than one person.</p>'}</section></div>
   <section class="card"><h3>How many of the panel will take each topic</h3>${c.topics.map(t => barRow(t.topic, t.willTake, t.of, '', t.willTake + ' of ' + t.of)).join('')}</section>
   <div class="grid g2"><section class="card"><h3>Mismatches and handoffs</h3><p class="small">Excluded topic: <b>${c.mismatches.excludedTopic}</b> · undeclared connection: <b>${c.mismatches.undeclaredConnection}</b><br>Handed on: <b>${c.mismatches.handedOn}</b> · held anyway: <b>${c.mismatches.heldAnyway}</b></p></section>
    <section class="card"><h3>Longer matters</h3><p class="small">${c.longerMatters.conversations} conversation${c.longerMatters.conversations === 1 ? '' : 's'} from the third onward. Mentor consulted: <b>${c.longerMatters.mentorYes}</b> yes · <b>${c.longerMatters.mentorWillDo}</b> will do · <b>${c.longerMatters.mentorNotYet}</b> not yet.</p></section>
    <section class="card"><h3>Off-system contact</h3><p class="small">Direct contact details given: none <b>${c.offSystemContact.none}</b> · an open invitation <b>${c.offSystemContact.openInvitation}</b> · for one thing <b>${c.offSystemContact.oneThing}</b>.</p></section>
    <section class="card"><h3>Call quality</h3><p class="small">${c.callQuality.took} took place · technical failures <b>${c.callQuality.technicalFailure}</b> · no-shows <b>${c.callQuality.noShow}</b> · cancelled late <b>${c.callQuality.cancelledLate}</b>.</p></section></div>
   ${c.survey && c.survey.available ? `<section class="card"><h3>From the anonymous survey (${c.survey.responses} responses)</h3><p class="small">Trust confidentiality: <b>${pctTxt(c.survey.trustConfidentiality)}</b> · timely appointment: <b>${pctTxt(c.survey.timelyAppointment)}</b> · treated with respect: <b>${pctTxt(c.survey.treatedWithRespect)}</b> · would come back or refer: <b>${pctTxt(c.survey.wouldReturn)}</b></p></section>` : '<p class="small muted">Survey results appear here once five or more people have answered.</p>'}</div>`;
}

function rpFunnel(f) {
  const mx = Math.max(1, ...f.stages.map(s => s.n));
  return `<div class="stack-lg"><p class="muted">For the Project Manager: weekly at launch, then monthly. Counts only. ${esc(f.note)}</p>
   <section class="card"><h3>Arrival to booking</h3>${f.stages.map(s => barRow(s.label, s.n, mx, '', s.n + (s.ofPrevious != null ? ' (' + s.ofPrevious + '% of the step before)' : ''))).join('')}<p class="small muted" style="margin-top:.4rem">Cancelled: ${f.cancelled} · chose "Choose someone for me": ${f.assigned}</p></section>
   <div class="grid g2"><section class="card"><h3>Which door, and whether it ended in a booking</h3>${f.doors.map(d => `<p>${d.door === 'browse' ? 'See everyone' : 'Help me narrow it down'}: ${d.chosen} chose it, ${d.booked} booked${d.rate != null ? ` (${d.rate}%)` : ''}</p>`).join('')}<p class="small muted">This settles the six-month decision on whether the guided questions earn their place.</p></section>
    <section class="card"><h3>Connection check</h3>${f.connection.length ? f.connection.map(([k, v]) => `<p>${esc(k)}: ${v}</p>`).join('') : '<p class="muted">Nothing yet.</p>'}</section></div>
   <div class="grid g2"><section class="card"><h3>Self-guided pathway endings</h3>${f.pathwayEndings.length ? f.pathwayEndings.map(([k, v]) => barRow('Ending ' + k, v, Math.max(1, ...f.pathwayEndings.map(x => x[1])), '', v)).join('') : '<p class="muted">Nothing yet.</p>'}</section>
    <section class="card"><h3>"Nothing suits": why people could not book</h3>${f.unmet.length ? f.unmet.map(([k, v]) => `<p>${esc(WHY[+k] || k)}: ${v}</p>`).join('') : '<p class="muted">Nothing yet.</p>'}</section></div>
   <section class="card"><h3>What people asked for</h3><div class="grid g3"><div><b>Language</b>${f.asked.language.map(([k, v]) => `<p class="small">${esc(LANGS[k] || k)}: ${v}</p>`).join('') || '<p class="small muted">—</p>'}</div><div><b>Region</b>${f.asked.region.map(([k, v]) => `<p class="small">${esc(REG[k] ? REG[k].label : k)}: ${v}</p>`).join('') || '<p class="small muted">—</p>'}</div><div><b>Man or woman</b>${f.asked.gender.map(([k, v]) => `<p class="small">${k === 'm' ? 'A man' : k === 'f' ? 'A woman' : 'No preference'}: ${v}</p>`).join('') || '<p class="small muted">—</p>'}</div></div></section></div>`;
}

function rpAnnual(d) {
  const a = d.annual,
    yrs = d.years && d.years.length ? d.years : [a.year];
  return `<div class="stack-lg"><div class="row between"><p class="muted" style="max-width:62ch">For the GBC, once a year. <b>Nothing below five cases is published</b>, and no combination of answers that drops below five. That is a formula in the data, not a step someone remembers.</p>
   <div class="field"><label for="rp-year">Year</label><select id="rp-year" data-act="rpYear">${yrs.map(y => `<option ${y === a.year ? 'selected' : ''}>${y}</option>`).join('')}</select></div></div>
   ${
     !a.available
       ? `<div class="callout"><b class="t">Nothing to publish for ${a.year}</b>${esc(a.note || '')}</div>`
       : `
   <div class="grid g3"><div class="card"><div class="bignum">${rpN(a.cases)}</div><div class="small muted">cases closed in ${a.year}</div></div><div class="card"><div class="bignum">${a.hoursTotal}</div><div class="small muted">hours given in total</div></div><div class="card"><div class="bignum">${rpN(a.multiVisitor)}</div><div class="small muted">with more than one visitor</div></div></div>
   <section class="card"><h3>By issue category, with the high-risk count alongside</h3><p class="small muted">Volume and severity point in different directions.</p><div class="scroll"><table class="kept"><thead><tr><th>Category</th><th class="num">Cases</th><th class="num">High risk</th></tr></thead><tbody>${a.byCategory.map(c => `<tr><td>${esc(c.label)}</td><td class="num">${rpN(c.n)}</td><td class="num">${rpN(c.high)}</td></tr>`).join('')}</tbody></table></div></section>
   <div class="grid g2"><section class="card"><h3>By visitor category</h3>${rpBars(a.byVisitorCategory)}</section><section class="card"><h3>By reporting region</h3>${rpBars(a.byRegion)}</section>
    <section class="card"><h3>How cases were handled</h3>${rpBars(a.handledAs)}</section><section class="card"><h3>Languages</h3>${rpBars(a.languages)}</section>
    <section class="card"><h3>How people heard of the service</h3>${rpBars(a.heardFrom)}<p class="small muted">Trust measured by spread: how many different routes, not whom.</p></section><section class="card"><h3>Conversations per matter</h3>${rpBars(a.conversations)}</section></div>
   ${d.survey && d.survey.available ? `<section class="card"><h3>From the anonymous survey (${d.survey.responses} responses, percentages only)</h3><p>Trust confidentiality: <b>${pctTxt(d.survey.trustConfidentiality)}</b> · treated with respect: <b>${pctTxt(d.survey.treatedWithRespect)}</b> · would come back or refer others: <b>${pctTxt(d.survey.wouldReturn)}</b></p></section>` : ''}
   <div class="callout"><b class="t">The limit of this report</b>${esc(a.limitation)}</div>
   <div class="card"><h3>What this report can never say</h3><ul style="margin:.3rem 0 0 1.1rem">${a.cannotSay.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`
   }</div>`;
}
