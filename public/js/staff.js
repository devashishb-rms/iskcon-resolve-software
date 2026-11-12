/* ===== Behind the scenes: staff console ===== */
const NAV = [
  ['Overview', [['staff', 'Start here']]],
  [
    'Ombuds',
    [
      ['staff-ombuds', 'Ombuds workspace'],
      ['staff-onboard', 'Onboarding (admin)'],
    ],
  ],
  ['Records', [['staff-data', 'Data stores']]],
  [
    'Reports',
    [
      ['staff-capacity', 'Capacity dashboard'],
      ['staff-funnel', 'Funnel review'],
      ['staff-annual', 'Annual report'],
    ],
  ],
  [
    'Operations',
    [
      ['staff-inbox', 'Inboxes'],
      ['staff-access', 'Access and controls'],
    ],
  ],
  [
    'Build',
    [
      ['staff-tests', 'Acceptance tests'],
      ['staff-build', 'Build and open questions'],
    ],
  ],
];
function staffView(r) {
  const pages = {
    staff: sStart,
    'staff-ombuds': sOmbuds,
    'staff-onboard': sOnboard,
    'staff-data': sData,
    'staff-capacity': sCapacity,
    'staff-funnel': sFunnel,
    'staff-annual': sAnnual,
    'staff-inbox': sInbox,
    'staff-access': sAccess,
    'staff-tests': sTests,
    'staff-build': sBuild,
  };
  const d = S.staff.dayShift;
  return `<div class="console"><nav class="side" aria-label="Behind the scenes">${NAV.map(([h, items]) => `<h4>${h}</h4>${items.map(([k, l]) => `<a href="#${k}" class="${r === k ? 'on' : ''}">${l}</a>`).join('')}`).join('')}
   <h4>Demo clock</h4><div style="padding:.2rem .6rem;font-size:13px">${esc(fmtL(nowD(), 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}${d ? ` <span class="chip" style="color:#121a2b">+${d} days</span>` : ''}</div>
   <a href="#staff-data" data-act="clk" data-d="7">Advance 7 days</a><a href="#staff-data" data-act="clk" data-d="35">Advance 35 days</a></nav>
   <div class="pane">${(pages[r] || sStart)()}</div></div>`;
}
ACT.clk = a => {
  S.staff.dayShift += +a.dataset.d;
  const n = doPurge();
  S.staff.purgeMsg = `Clock moved forward. The nightly job ran: ${n} contact${n === 1 ? '' : 's'} generalised (exact time and ticket deleted).`;
  S.staff.tab.data = 'contacts';
  S.staff.pg.contacts = 0;
  render();
};
ACT.goSve = () => {
  S.staff.tab.data = 'survey';
};
/* The nightly job. Thirty days after the last conversation a contact loses what could single it out: the exact time and the ticket.
   The contact-M and anonymous-user-N rows stay, as numbers, so counts and sequences keep working. */
const due = (c, now) => c.state !== 'generalised' && c.last <= now - 30 * DAY;
function generalise(c) {
  if (c.tokenHash && S.byToken[c.tokenHash]) delete S.byToken[c.tokenHash];
  c.tokenHash = null;
  c.slot = null;
  c.caseNo = null;
  c.state = 'generalised';
  return c;
}
function purgeFn(contacts, now) {
  return contacts.map(c => (due(c, now) ? generalise(Object.assign({}, c)) : c));
} // pure version, used by the acceptance test
function doPurge() {
  let n = 0;
  const now = nowD();
  S.contacts.forEach(c => {
    if (due(c, now)) {
      generalise(c);
      n++;
    }
  });
  return n;
}
ACT.purge = () => {
  const n = doPurge();
  S.staff.purgeMsg = `Nightly job ran: ${n} contact${n === 1 ? '' : 's'} generalised. Anonymous users, case rows and counters are untouched.`;
  render();
};
/* Long tables are shown a page at a time, so a year of data or twenty thousand cases costs the same to draw. */
const PG = 25;
function pager(key, total) {
  const p = Math.min(S.staff.pg[key] || 0, Math.max(0, Math.ceil(total / PG) - 1));
  S.staff.pg[key] = p;
  const last = Math.max(0, Math.ceil(total / PG) - 1);
  return {
    from: p * PG,
    to: p * PG + PG,
    html: `<div class="row between pager"><span class="small muted">${total ? `${p * PG + 1}–${Math.min(total, p * PG + PG)} of ${total.toLocaleString('en-GB')}` : 'None'}</span><span class="row"><button class="btn sm quiet" data-act="pgGo" data-k="${key}" data-to="0" ${p === 0 ? 'disabled' : ''}>« First</button><button class="btn sm" data-act="pgGo" data-k="${key}" data-to="${p - 1}" ${p === 0 ? 'disabled' : ''}>‹ Newer</button><span class="chip">Page ${p + 1} of ${last + 1}</span><button class="btn sm" data-act="pgGo" data-k="${key}" data-to="${p + 1}" ${p >= last ? 'disabled' : ''}>Older ›</button></span></div>`,
  };
}
ACT.pgGo = a => {
  S.staff.pg[a.dataset.k] = Math.max(0, +a.dataset.to);
  render();
};
const bar = (label, v, max, cls = '', txt) =>
  `<div class="bar2"><span>${esc(label)}</span><div class="tr"><i class="${cls}" style="width:${Math.min(100, max ? (100 * v) / max : 0)}%"></i></div><span class="v">${txt ?? v}</span></div>`;
const dt = ms => fmtL(ms, 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/* ---------- audits used on several pages ---------- */
function scanKeys() {
  // any survey field that could link back to a booking, a contact or a person?
  const bad = [
    'caseNo',
    'case_number',
    'bookingId',
    'contactId',
    'contact',
    'email',
    'phone',
    'ombuds',
    'ombudsId',
    'id',
    'name',
    'token',
    'user',
    'ticket',
  ];
  let hits = 0;
  S.survey.forEach(r => {
    Object.keys(r).forEach(k => {
      if (bad.includes(k)) hits++;
    });
    Object.keys(r.a).forEach(k => {
      if (bad.includes(k)) hits++;
    });
  });
  return hits;
}
/* The report window, worked out once per change instead of on every page draw. */
let _cw = { k: '', v: null };
function closedWin() {
  const k = S.cases.length + ':' + Math.floor(Date.now() / 36e5);
  if (_cw.k !== k || _cw.s !== S) {
    const lim = Date.now() - 365 * DAY;
    _cw = { k, s: S, v: S.cases.filter(c => c.closed > lim) };
  }
  return _cw.v;
}
function queryReport({ cat, reg, vc }) {
  const rows = closedWin().filter(
    c => (cat === '' || hasCat(c, +cat)) && (!reg || REG[c.reg].rep === reg) && (!vc || c.vcat === vc)
  );
  return rows.length < 5 ? { withheld: true } : { count: rows.length };
}
function matchList(q) {
  return OMBUDS.filter(
    o => o.langs.includes(q.lang) && !o.exR.includes(q.region) && (q.gender === 'np' || o.g === q.gender)
  );
}
function publish(pairs) {
  // suppression rule: nothing below five; small groups roll up
  const keep = pairs.filter(p => p[1] >= 5),
    small = pairs.filter(p => p[1] < 5 && p[1] > 0);
  let rolled = 0;
  small.forEach(p => (rolled += p[1]));
  const out = keep.map(p => [...p]);
  if (rolled >= 5) out.push(['Other groups combined', rolled, true]);
  else if (rolled > 0 && out.length) {
    let m = out.reduce((a, b) => (b[1] < a[1] ? b : a), out[0]);
    m[0] += ' and smaller groups';
    m[1] += rolled;
    m[2] = true;
  }
  return out.sort((a, b) => b[1] - a[1]);
}

/* ---------- Access model (spec 1.2, 4.6) ---------- */
const ROLES = ['Director', 'Project Manager', 'Developer', 'Ombuds', 'Mentor', 'concerns@ holder'];
const ACTIONS = [
  {
    id: 'read_conv',
    label: 'Read what was said in a conversation',
    allow: [],
    deny: 'No such view exists. Nothing was recorded, so there is nothing to open — for any role, including the Director.',
  },
  {
    id: 'case_content',
    label: 'See case content, or who a matter concerns',
    allow: [],
    deny: 'Not available to any role. Even mentors only see conversation counts, practice reflections and wellbeing flags.',
  },
  {
    id: 'own_bookings',
    label: 'Open own calendar, bookings and closing records',
    allow: ['Ombuds', 'Mentor'],
    deny: 'Only ombuds (and mentors in their own ombuds capacity) hold a calendar of bookings.',
  },
  {
    id: 'other_records',
    label: 'Open another ombuds’s records',
    allow: [],
    deny: 'Denied. An ombuds sees only their own records. There is no panel-wide view.',
  },
  {
    id: 'mentee',
    label: 'See mentees’ conversation counts and wellbeing flags',
    allow: ['Mentor'],
    deny: 'Mentor tier only.',
  },
  {
    id: 'dashboard',
    label: 'Open the capacity dashboard',
    allow: ['Director', 'Mentor'],
    deny: 'Director and mentors only.',
  },
  {
    id: 'funnel',
    label: 'Open the funnel review',
    allow: ['Project Manager'],
    deny: 'Project Manager only. Counts, no individuals.',
  },
  {
    id: 'ops_drive',
    label: 'Open the Operations drive',
    allow: ['Director', 'Project Manager'],
    deny: 'Director and one named administrator. The prototype assumes that is the Project Manager.',
  },
  {
    id: 'schedule_inbox',
    label: 'Work the schedule@ inbox',
    allow: ['Project Manager'],
    deny: 'Project Manager only. They see availability but never join a conversation.',
  },
  {
    id: 'concerns_inbox',
    label: 'Read the concerns@ inbox',
    allow: ['concerns@ holder'],
    deny: 'One named person, who is not a mentor and does not report to the Director.',
  },
  {
    id: 'profiles',
    label: 'Edit panel profiles (the spreadsheet)',
    allow: ['Project Manager'],
    deny: 'The Project Manager owns profile content. The Developer builds the site from it.',
  },
  {
    id: 'approve_profile',
    label: 'Approve what an ombuds submits about themselves',
    allow: ['Project Manager'],
    deny: 'Project Manager only. Ombuds propose; they do not publish their own profile.',
  },
  {
    id: 'legal_name',
    label: 'See an ombuds’s legal name',
    allow: ['Director', 'Project Manager'],
    deny: 'Director and Project Manager only. It never reaches the visitor site, other ombuds, mentors or developers.',
  },
  {
    id: 'own_avail',
    label: 'Change own availability and details (self-service)',
    allow: ['Ombuds', 'Mentor'],
    deny: 'Only the person themselves, and the Project Manager on their behalf.',
  },
  {
    id: 'recording',
    label: 'Turn on meeting recording',
    allow: [],
    deny: 'Recording is disabled for every account, including the Director’s, so it cannot depend on someone not pressing a button.',
  },
  {
    id: 'override',
    label: 'Use an admin override or break-glass role',
    allow: [],
    deny: 'No such role exists. Constraint 5: no admin override, no break-glass, no superuser.',
  },
];
function tryAccess(role, id) {
  const a = ACTIONS.find(x => x.id === id);
  return a.allow.includes(role) ? { ok: true, msg: `Allowed for ${role}.` } : { ok: false, msg: a.deny };
}

/* ---------- Start here ---------- */
function diagram() {
  return `<div class="diagram"><svg viewBox="0 0 900 410" role="img" aria-label="Data flow: the visitor's device sends only counters and a booking with no name or contact; the booking becomes a case row of fixed categories; reports read from a view that drops identifying fields; surveys are stored with no key to bookings.">
 <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" class="tip"/></marker></defs>
 <rect class="bx brand" x="14" y="150" width="176" height="120" rx="12"/><text class="h" x="28" y="178">Visitor’s device</text><text x="28" y="200">Three questions filter</text><text x="28" y="218">the panel here.</text><text class="m" x="28" y="244">No request leaves it.</text>
 <rect class="bx" x="262" y="22" width="190" height="96" rx="12"/><text class="h" x="276" y="50">Counters</text><text x="276" y="70">Anonymous tallies.</text><text x="276" y="88">Increment only.</text><text class="m" x="276" y="106">Never a row per visit.</text>
 <rect class="bx" x="262" y="160" width="190" height="130" rx="12"/><text class="h" x="276" y="188">Contacts and users</text><text x="276" y="208">contact-M, anonymous-user-N.</text><text x="276" y="226">Region, language, time.</text><text x="276" y="244">Time deleted at 30 days.</text><text class="m" x="276" y="270">No name, email or phone.</text>
 <rect class="bx" x="262" y="320" width="190" height="72" rx="12"/><text class="h" x="276" y="348">Ombuds’s private notes</text><text class="m" x="276" y="368">Destroyed at closing.</text>
 <rect class="bx brand" x="540" y="160" width="170" height="130" rx="12"/><text class="h" x="554" y="188">Cases</text><text x="554" y="208">Fixed categories only.</text><text x="554" y="226">Identifies nobody.</text><text class="m" x="554" y="252">Closing form, no free text.</text>
 <rect class="bx brand" x="742" y="160" width="146" height="130" rx="12"/><text class="h" x="754" y="188">Report view</text><text x="754" y="208">No ombuds_id.</text><text x="754" y="226">No exact dates.</text><text x="754" y="244">Nothing below five.</text>
 <rect class="bx" x="540" y="22" width="170" height="96" rx="12"/><text class="h" x="554" y="50">Surveys</text><text x="554" y="70">Fixed answers.</text><text x="554" y="88">Week-rounded.</text><text class="m" x="554" y="106">No key of any kind.</text>
 <path class="ar" d="M190 180 C220 150 230 90 262 80" marker-end="url(#ah)"/><path class="ar" d="M190 230 L262 228" marker-end="url(#ah)"/>
 <path class="ar" d="M452 225 L540 225" marker-end="url(#ah)"/><text class="m" x="458" y="214">closing</text><path class="ar" d="M710 225 L742 225" marker-end="url(#ah)"/>
 <path class="nl" d="M452 175 C490 140 500 100 540 85"/><rect class="bx bad" x="462" y="116" width="66" height="26" rx="13"/><text x="472" y="134" style="font-weight:700;fill:var(--bad)">no link</text>
 <path class="nl" d="M360 290 L360 320"/></svg></div>`;
}
function sStart() {
  const hits = scanKeys();
  return `<div><h1>Behind the scenes</h1><p class="muted">The other half of the system: what the ombuds, mentors, Project Manager and Director see, what is stored, and the controls that keep it honest. Everything is fictional sample data held in this page only.</p></div>
  <div class="card"><h2>A five-minute demo path</h2><ol style="margin:.4rem 0 0;padding-left:1.2rem;display:grid;gap:.4rem">
   <li>On the visitor site, choose <a href="#book">Talk to someone</a>, use “Help me narrow it down”, and book an hour. There is no name, email or phone field. You get a private ticket link instead. Open the Privacy inspector to watch the counters and the network count stay put.</li>
   <li>Open the <a href="#staff-ombuds">Ombuds workspace</a>. Your booking is there as <b>contact-M</b> and <b>anonymous-user-N</b>. Close the matter in four short steps, using fixed choices only.</li>
   <li>In <a href="#staff-data">Data stores</a>, find the new contact, user and case row. Advance the demo clock by 35 days and watch the exact time and ticket disappear while the numbered rows stay.</li>
   <li>Back on the visitor site, open your ticket, skip ahead, and answer the ten-question survey. Then confirm in Data stores that no key links it to a booking.</li>
   <li>Open the <a href="#staff-annual">Annual report</a> and try to produce a figure from fewer than five cases.</li>
   <li>Try to read a conversation as the Director under <a href="#staff-access">Access and controls</a>.</li>
   <li>Run the live <a href="#staff-tests">acceptance tests</a>. To see it at volume, reload with <span class="mono">?scale=20000</span> on the address.</li></ol></div>
  <div><h2>How data moves</h2>${diagram()}</div>
  <div><h2>The five constraints, as checked in this prototype</h2><div class="grid g2">
   ${[
     [
       '1',
       'Nothing about the person or the topic is asked before the call',
       'Booking asks for the language and region (both optional to confirm), camera and trainee preferences, and how many will join. No name, email, phone number or topic.',
       'ok',
       'By design',
     ],
     [
       '2',
       'No identifying data at rest; matching in the browser',
       `Network requests sent by this page so far: ${NET}.`,
       NET === 0 ? 'ok' : 'bad',
       NET === 0 ? '0 requests' : 'Check',
     ],
     [
       '3',
       'No free-text field, with two exceptions',
       'Exceptions: the optional survey comment and the anonymous concerns form. Both refuse anything that looks like an email address or a phone number. There is no scheduling inbox any more.',
       'ok',
       '2 exceptions',
     ],
     [
       '4',
       'Nothing links a survey answer to a booking',
       `Scan of the survey store for any linking field: ${hits} found.`,
       hits === 0 ? 'ok' : 'bad',
       hits === 0 ? 'No key' : 'Key found',
     ],
     [
       '5',
       'No admin override, no break-glass, no superuser',
       'There is no such role to switch to. Try it under Access and controls.',
       'ok',
       'By design',
     ],
   ]
     .map(
       ([n, h, p, c, l]) =>
         `<div class="card"><div class="row between"><b>${n}. ${h}</b><span class="chip ${c}">${l}</span></div><p class="small muted" style="margin-top:.4rem">${p}</p></div>`
     )
     .join('')}</div></div>
  <div><h2>Who does what</h2><div class="scroll"><table class="t"><thead><tr><th>Role</th><th>Responsible for</th><th>Never sees</th></tr></thead><tbody>
   ${[
     [
       'Director',
       'Governance, ombuds selection, leadership relationships, the annual report',
       'What was said in any conversation',
     ],
     [
       'Project Manager',
       'Workspace setup, panel profiles, onboarding, the monthly rhythm, all site copy',
       'What was said in any conversation',
     ],
     ['Developer', 'The website, directory, booking flow, pathway, localisation', 'What was said in any conversation'],
     ['Ombuds', 'The conversations themselves, their own closing records', 'Any other ombuds’s records'],
     [
       'Mentor',
       'Practice reflections, wellbeing flags, the third-conversation consultation',
       'Case content, or who a matter concerns',
     ],
     ['concerns@ holder', 'Complaints about an ombuds', 'Everything else'],
   ]
     .map(r => `<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td></tr>`)
     .join('')}</tbody></table></div></div>`;
}

/* ---------- Ombuds workspace ---------- */
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const mine = () =>
  S.contacts
    .filter(c => c.ombuds === S.staff.asOmbuds && (c.state === 'booked' || c.state === 'held'))
    .sort((a, b) => a.slot - b.slot);
function sOmbuds() {
  const me = OM[S.staff.asOmbuds] || OMBUDS[0],
    open = mine(),
    now = nowD();
  const done = S.cases.filter(c => c.ombuds === me.id && c.closed > Date.now() - 30 * DAY).length;
  const cl = S.close && S.contacts.find(b => b.id === S.close.cid);
  const when = c =>
    fmtU(c.slot, me.off, 'en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  return `<div><h1>Ombuds workspace</h1><p class="muted">What an ombuds sees. Own calendar, own contacts, own closing records, nothing else. A contact is a number, never a name.</p></div>
  <div class="card row between"><div class="field" style="min-width:240px"><label for="asom">Signed in as</label><select id="asom" data-model="staff.asOmbuds" data-rerender data-focus="asom">${OMBUDS.map(o => `<option value="${o.id}" ${o.id === me.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
   <div class="row"><span class="chip brand">Tier: Ombuds</span><span class="chip">Limit ${me.limit}/month</span><span class="chip">${done} closed in 30 days</span><span class="chip ${open.some(c => c.slot <= now) ? 'warn' : ''}">${open.length} open</span></div></div>
  <div><h2>Open contacts</h2>${
    open.length
      ? `<div class="scroll"><table class="t"><thead><tr><th>Contact</th><th>Person</th><th>Case</th><th>When (your time)</th><th>Language</th><th>Region</th><th>Camera</th><th>Trainee</th><th>Joining</th><th>Connection</th><th></th></tr></thead><tbody>${open
          .map(c => {
            const u = userOf(c);
            return `<tr><td class="mono"><b>${c.id}</b></td><td class="mono">${u.id}</td><td class="mono">${c.caseNo}</td><td>${esc(when(c))} ${c.slot <= now ? '<span class="chip warn">to close</span>' : ''}</td><td>${esc(LANGS[u.lang] || u.lang)}</td><td>${u.region ? esc(REG[u.region].label) : '<span class="muted">not given</span>'}</td><td>${c.camOff ? '<span class="chip warn">off — stay on</span>' : 'on'}</td><td>${c.trainee === 'yes' ? 'may sit in' : 'no'}</td><td>${{ me: 'just them', one: 'one with them', few: 'a few' }[c.joining]}</td><td>${{ none: 'none', some: 'some', rather: 'not said' }[c.connection]}</td><td><button class="btn sm" data-act="openClose" data-id="${c.id}">Close this matter</button></td></tr>`;
          })
          .join('')}</tbody></table></div>`
      : `<div class="callout">No open contacts for ${esc(me.name)}. Book one on the visitor site with this person, or pick another ombuds above.</div>`
  }
  <p class="small muted" style="margin-top:.5rem">There is no name, email or phone column, because none was ever collected, and no “reason for booking”, because none was asked. The system cannot tell a returning visitor from a new one, so every contact is a new <b>anonymous-user-N</b>. If you recognise someone, say so when you close the matter.</p></div>
  <div class="card flat row between"><span><b>Try:</b> open another ombuds’s records</span><button class="btn sm danger" data-act="otherRec">Attempt</button></div>
  ${S.staff.otherMsg ? `<div class="callout bad"><b class="t">Denied</b>${S.staff.otherMsg}</div>` : ''}
  ${cl ? closeForm(cl, me) : ''}${S.closed ? `<div class="callout ok"><b class="t">Matter closed</b>${S.closed}</div>` : ''}`;
}
ACT.otherRec = () => {
  const r = tryAccess('Ombuds', 'other_records');
  S.staff.otherMsg = r.msg;
  render();
};

/* ---------- The closing form: four short steps, fixed choices only. Fields follow the data-collection document and the NASA tracker. ---------- */
const RISKQ = [
  ['r1', 'Is anyone unsafe?'],
  ['r2', 'Could this person lose something they cannot get back?'],
  ['r3', 'Does this look like a pattern rather than an incident?'],
  ['r4', 'Is anyone beyond the people on the call affected?'],
];
const riskOf = c => (c.r1 || c.r2 || c.r3 ? 'high' : c.r4 ? 'medium' : 'low');
const caseDays = c => {
  const d = Math.round((Date.parse(c.closedOn) - Date.parse(c.opened)) / DAY);
  return isNaN(d) ? null : d;
};
const CSTEPS = ['The case', 'What it was about', 'What you did', 'The conversations'];
ACT.openClose = a => {
  const k = S.contacts.find(x => x.id === a.dataset.id),
    u = userOf(k),
    now = nowD();
  S.close = {
    cid: k.id,
    step: 1,
    opened: iso(Math.min(k.slot, now)),
    closedOn: iso(now),
    reg: u.region || '',
    visitors: k.joining === 'me' ? '1' : k.joining === 'one' ? '2' : '3',
    vcat: '',
    r1: false,
    r2: false,
    r3: false,
    r4: false,
    issues: [],
    services: [],
    impacts: [],
    acc: {},
    took: 'yes',
    cam: k.camOff ? 'ombuds off' : 'both on',
    mm: 'no',
    mmo: 'handed on',
    direct: 'no',
    well: 'fine',
    mentor: 'not yet',
    hours: '1.5',
    nconv: '1',
    relink: '',
    _rl: '',
    destroy: false,
    err: '',
  };
  S.closed = null;
  render();
  const e = $('#closeform');
  if (e) e.scrollIntoView({ block: 'start' });
};
function fld(id, label, model, opts, cur, rer) {
  return `<div class="field"><label for="${id}" style="font-size:.85rem">${label}</label><select id="${id}" ${model ? `data-model="${model}"` : ''} ${rer ? `data-rerender data-focus="${id}"` : ''}>${opts
    .map(o => {
      const v = Array.isArray(o) ? o[0] : o,
        l = Array.isArray(o) ? o[1] : o;
      return `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
    })
    .join('')}</select></div>`;
}
const chk = (label, act, attrs, on, sub) =>
  `<label class="choice" style="padding:.5rem .8rem"><input type="checkbox" data-act="${act}" ${attrs} ${on ? 'checked' : ''}><span>${esc(label)}${sub ? `<br><span class="muted small">${sub}</span>` : ''}</span></label>`;
function relinkCands(k) {
  const now = nowD();
  return S.contacts.filter(
    x => x.ombuds === k.ombuds && x.id !== k.id && x.state === 'done' && x.last > now - 30 * DAY && x.slot
  );
}
function closeForm(k, me) {
  const c = S.close,
    u = userOf(k),
    st = c.step;
  if (c.relink !== c._rl) {
    c._rl = c.relink;
    if (c.relink) {
      const p = S.contacts.find(x => x.id === c.relink);
      if (p) {
        const same = S.contacts.filter(x => x.user === p.user && x.state === 'done');
        c.nconv = String(Math.min(6, same.length + 1));
        c.opened = iso(Math.min(...same.map(x => x.slot || Date.now()), k.slot));
      }
    } else {
      c.nconv = '1';
    }
  }
  const days = caseDays(c),
    risk = riskOf(c),
    cat = ix => CATS[ix];
  const head = `<div class="row between"><h2>Closing record · ${k.caseNo}</h2><span class="chip">${k.id} · ${u.id}</span></div>
   <ol class="stepsbar" aria-label="Closing steps" style="margin-bottom:.5rem">${CSTEPS.map((l, i) => `<li class="${i + 1 === st ? 'on' : i + 1 < st ? 'done' : ''}" ${i + 1 === st ? 'aria-current="step"' : ''}>${i + 1}. ${l}</li>`).join('')}</ol>
   <p class="small muted">Every field is a fixed choice. There is no notes field, so the record cannot become a case file. It identifies nobody.</p>`;
  let body = '';
  if (st === 1)
    body = `<div class="fieldrow"><div class="field"><label for="c-open" style="font-size:.85rem">Date opened</label><input id="c-open" type="date" data-model="close.opened" data-rerender data-focus="c-open" value="${c.opened}"></div>
    <div class="field"><label for="c-closed" style="font-size:.85rem">Date closed</label><input id="c-closed" type="date" data-model="close.closedOn" data-rerender data-focus="c-closed" value="${c.closedOn}"></div>
    <div class="field"><label style="font-size:.85rem">Case days</label><div class="chip ${days < 0 ? 'bad' : 'brand'}" style="padding:.55rem .8rem;font-size:1rem" id="c-days">${days == null ? '—' : days < 0 ? 'closed before opened' : days}</div></div></div>
    <div class="fieldrow">${fld('c-reg', 'Location', 'close.reg', [['', 'Choose…'], ...REGIONS.map(r => [r.id, r.label])], c.reg)}${fld('c-vis', 'Number of visitors', 'close.visitors', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], c.visitors)}</div>
    <fieldset class="fset"><legend class="legend" style="font-size:.85rem">Visitor category <span class="muted">(your judgement, never asked)</span></legend><div class="row" style="margin-top:.4rem">${VISITOR_CATS.map(v => `<label class="choice" style="padding:.45rem .8rem"><input type="radio" name="vc" value="${esc(v)}" data-model="close.vcat" data-rerender data-focus="vc-${esc(v)}" id="vc-${esc(v)}" ${c.vcat === v ? 'checked' : ''}><span>${esc(v)}</span></label>`).join('')}</div></fieldset>
    <fieldset class="fset"><legend class="legend" style="font-size:.85rem">Risk level — four yes/no questions, set at closing, never at intake</legend><div class="stack" style="margin-top:.3rem">${RISKQ.map(([x, l]) => `<label class="choice" style="padding:.5rem .8rem"><input type="checkbox" id="${x}" ${c[x] ? 'checked' : ''} data-model="close.${x}" data-rerender data-focus="${x}"><span>${l}</span></label>`).join('')}</div>
    <p class="small" style="margin-top:.4rem">Recorded as <span class="chip ${risk === 'high' ? 'bad' : risk === 'medium' ? 'warn' : 'ok'}">${risk}</span> <span class="muted">Any of the first three “yes” makes it high; otherwise a “yes” to the last makes it medium. <b>The rating triggers nothing</b>: no alert, no flag, no different handling.</span></p></fieldset>`;
  if (st === 2)
    body = `<div><b>Issue categories</b> <span class="muted small">— choose every sub-issue that came up, in any group. ${c.issues.length} chosen.</span></div>
    ${c.issues.length ? `<div class="row" style="gap:.35rem">${c.issues.map(x => `<button class="chip brand" data-act="togIssue" data-code="${x}" aria-label="Remove ${esc(ISSUE[x].sub)}">${esc(ISSUE[x].sub)} ✕</button>`).join('')}</div>` : ''}
    <div class="stack acc">${CATS.map(([g, subs], i) => {
      const n = c.issues.filter(x => ISSUE[x].cat === i).length,
        open = !!c.acc[i];
      return `<div class="accitem"><button class="acch" data-act="accTog" data-i="${i}" aria-expanded="${open}" id="acc-${i}"><span>${i + 1}. ${esc(g)}</span><span class="chip ${n ? 'brand' : ''}">${n ? n + ' chosen' : subs.length + ' options'}</span></button>
      ${open ? `<div class="accbody">${subs.map((sub, j) => chk(sub, 'togIssue', `data-code="${i}.${j}"`, c.issues.includes(i + '.' + j))).join('')}</div>` : ''}</div>`;
    }).join('')}</div>`;
  if (st === 3)
    body = `<fieldset class="fset"><legend class="legend" style="font-size:.95rem">Case resolution — what you did <span class="muted small">(choose any)</span></legend><div class="grid g2" style="margin-top:.4rem">${SERVICES.map((x, i) => chk(x, 'togSvc', `data-i="${i}"`, c.services.includes(x))).join('')}</div>${c.services.includes('Referred to the Child Protection Office') ? '<div class="callout warn" style="margin-top:.6rem"><b class="t">Child protection</b>This matter has to go to the ISKCON Child Protection Office, which is separate from this service. Follow its procedure.</div>' : ''}</fieldset>
    <div class="stack acc"><div class="accitem"><button class="acch" data-act="accTog" data-i="imp" aria-expanded="${!!c.acc.imp}" id="acc-imp"><span>Perceived or stated adverse impacts <span class="muted small">(optional, from the NASA tracker)</span></span><span class="chip ${c.impacts.length ? 'brand' : ''}">${c.impacts.length ? c.impacts.length + ' chosen' : 'none'}</span></button>
     ${c.acc.imp ? `<div class="accbody">${IMPACTS.map((x, i) => chk(x, 'togImp', `data-i="${i}"`, c.impacts.includes(x))).join('')}</div>` : ''}</div></div>`;
  if (st === 4) {
    const cands = relinkCands(k);
    body = `<div class="fieldrow">${fld('c-took', 'Did the call take place?', 'close.took', ['yes', 'no-show', 'cancelled late', 'technical failure'], c.took)}${fld('c-cam', 'Camera', 'close.cam', ['both on', 'ombuds off', 'both off', 'audio only'], c.cam)}${fld('c-dir', 'Gave direct contact', 'close.direct', ['no', 'open invitation', 'for one specific thing'], c.direct)}${fld('c-hrs', 'Hours spent on the case', 'close.hours', [0.5, 1, 1.5, 2, 3, 4, 6, 8], c.hours)}
    ${fld('c-mm', 'Topic mismatch', 'close.mm', ['no', 'excluded topic', 'undeclared connection'], c.mm, 1)}${c.mm !== 'no' ? fld('c-mmo', 'Mismatch outcome', 'close.mmo', ['handed on', 'held anyway', 'I stopped'], c.mmo) : ''}${fld('c-well', 'Your wellbeing (mentor only)', 'close.well', ['fine', 'heavy', 'at my limit'], c.well)}</div>
    <div class="card flat stack"><b>Have you spoken with this person before?</b><p class="small muted">The system cannot tell. Only you can. If you recognise them, choose the earlier contact and the two are joined as one anonymous user, and the number of conversations is worked out for you.</p>
     <div class="fieldrow">${fld('c-rl', 'Same person as', 'close.relink', [['', 'No, someone new'], ...cands.map(x => [x.id, `${x.id} · ${userOf(x).id} · ${dt(x.slot)}`])], c.relink, 1)}${fld('c-n', 'Conversations held with this person', 'close.nconv', [1, 2, 3, 4, 5, 6], c.nconv, 1)}</div></div>
    ${+c.nconv >= 3 ? `<div class="callout warn"><b class="t">Third conversation or later</b>From the third conversation with the same person, please speak to your mentor.${fld('c-men', 'Mentor consulted?', 'close.mentor', ['yes', 'will do', 'not yet'], c.mentor)}</div>` : ''}
    <div class="card flat"><b>What will be stored</b><table class="kept" style="margin-top:.4rem"><tbody><tr><td>Case</td><td class="y">${k.caseNo} · ${c.opened} to ${c.closedOn} (${days} day${days === 1 ? '' : 's'}) · ${esc(c.reg ? REG[c.reg].label : '—')} · ${c.visitors} visitor${c.visitors === '1' ? '' : 's'} · ${esc(c.vcat || '—')} · risk ${risk}</td></tr><tr><td>Issues</td><td class="y">${c.issues.length} in ${new Set(c.issues.map(x => ISSUE[x].cat)).size} group${new Set(c.issues.map(x => ISSUE[x].cat)).size === 1 ? '' : 's'}</td></tr><tr><td>What you did</td><td class="y">${c.services.length ? c.services.map(esc).join('; ') : '—'}${c.impacts.length ? ` · ${c.impacts.length} impact${c.impacts.length === 1 ? '' : 's'}` : ''}</td></tr><tr><td>Not stored</td><td class="n">Any link from this record to ${k.id} or ${u.id}. Your private notes.</td></tr></tbody></table></div>
    <label class="choice"><input type="checkbox" data-model="close.destroy" ${c.destroy ? 'checked' : ''}><span><b>My private notes on this matter are destroyed.</b> Required to close.</span></label>`;
  }
  const nav = `<div class="row" style="margin-top:.4rem">${st > 1 ? '<button class="btn" data-act="closeBack">‹ Back</button>' : ''}${st < 4 ? '<button class="btn primary" data-act="closeNext">Next ›</button>' : '<button class="btn primary" data-act="doClose">Close the matter</button>'}<button class="btn quiet" data-act="cancelClose">Cancel</button></div>`;
  return `<div class="card stack" id="closeform">${head}${body}${c.err ? `<div class="callout bad" role="alert">${c.err}</div>` : ''}${nav}</div>`;
}
const keepFocus = sel => {
  render();
  const e = $(sel);
  if (e) e.focus();
};
ACT.accTog = a => {
  const c = S.close,
    i = a.dataset.i;
  c.acc[i] = !c.acc[i];
  keepFocus('#acc-' + i);
};
ACT.togIssue = a => {
  const c = S.close,
    x = a.dataset.code,
    i = c.issues.indexOf(x);
  i < 0 ? c.issues.push(x) : c.issues.splice(i, 1);
  c.issues.sort((p, q) => p.localeCompare(q, undefined, { numeric: true }));
  c.err = '';
  keepFocus(a.tagName === 'INPUT' ? `input[data-code="${x}"]` : '#closeform');
};
ACT.togSvc = a => {
  const c = S.close,
    x = SERVICES[+a.dataset.i],
    i = c.services.indexOf(x);
  i < 0 ? c.services.push(x) : c.services.splice(i, 1);
  c.err = '';
  keepFocus(`[data-act="togSvc"][data-i="${a.dataset.i}"]`);
};
ACT.togImp = a => {
  const c = S.close,
    x = IMPACTS[+a.dataset.i],
    i = c.impacts.indexOf(x);
  i < 0 ? c.impacts.push(x) : c.impacts.splice(i, 1);
  keepFocus(`[data-act="togImp"][data-i="${a.dataset.i}"]`);
};
function stepMissing(c, st) {
  const m = [];
  if (st === 1) {
    if (caseDays(c) == null) m.push('both dates');
    else if (caseDays(c) < 0) m.push('a closing date on or after the opening date');
    if (!c.reg) m.push('the location');
    if (!c.vcat) m.push('the visitor category');
  }
  if (st === 2 && !c.issues.length) m.push('at least one issue');
  if (st === 3 && !c.services.length) m.push('what you did (at least one)');
  if (st === 4 && !c.destroy) m.push('confirmation that your private notes are destroyed');
  return m;
}
ACT.closeNext = () => {
  const c = S.close,
    m = stepMissing(c, c.step);
  if (m.length) {
    c.err = 'Please complete: ' + m.join(', ') + '.';
    render();
    return;
  }
  c.err = '';
  c.step++;
  render();
  const e = $('#closeform');
  if (e) e.scrollIntoView({ block: 'start' });
};
ACT.closeBack = () => {
  const c = S.close;
  c.err = '';
  c.step = Math.max(1, c.step - 1);
  render();
  const e = $('#closeform');
  if (e) e.scrollIntoView({ block: 'start' });
};
ACT.cancelClose = () => {
  S.close = null;
  render();
};
ACT.doClose = () => {
  const c = S.close,
    k = S.contacts.find(x => x.id === c.cid);
  for (let st = 1; st <= 4; st++) {
    const m = stepMissing(c, st);
    if (m.length) {
      c.step = st;
      c.err = 'Please complete: ' + m.join(', ') + '.';
      render();
      return;
    }
  }
  const risk = riskOf(c),
    u = userOf(k);
  const row = {
    n: k.caseNo,
    opened: Date.parse(c.opened),
    closed: Date.parse(c.closedOn),
    reg: c.reg,
    lang: u.lang,
    door: k.door,
    heard: k.heard,
    conn: k.connection,
    camOff: k.camOff,
    trainee: k.trainee,
    joining: k.joining,
    vcat: c.vcat,
    issues: [...c.issues],
    services: [...c.services],
    impacts: [...c.impacts],
    risk,
    nconv: +c.nconv,
    hours: +c.hours,
    ombuds: k.ombuds,
    visitors: +c.visitors,
    live: true,
  };
  S.cases.push(row);
  S.convs.push({
    ombuds: k.ombuds,
    seq: +c.nconv,
    date: nowD(),
    took: c.took,
    wellbeing: c.well,
    mismatch: c.mm,
    direct: c.direct,
    camera: c.cam,
    mentor: +c.nconv >= 3 ? c.mentor : null,
  });
  if (c.relink) {
    const p = S.contacts.find(x => x.id === c.relink);
    if (p && p.user !== k.user) {
      const old = k.user;
      k.user = p.user;
      S.users = S.users.filter(x => x.n !== old);
    }
  } // the ombuds recognised them: one anonymous user
  k.state = 'done';
  k.last = nowD();
  k.caseNo = null; // the contact keeps no pointer to the case row, and the case row none to the contact
  S.closed = `${row.n} is now a row of categories. ${k.id} keeps no link to it. The exact time and ticket are deleted 30 days from today. Risk was recorded as ${risk}, and nothing happened because of it. ${+c.nconv >= 3 ? 'The mentor prompt applied. ' : ''}See it in <a href="#staff-data" data-act="goCases">Data stores</a>.`;
  S.close = null;
  render();
  window.scrollTo(0, 0);
};
ACT.goCases = () => {
  S.staff.tab.data = 'cases';
};

/* ---------- Data stores ---------- */
const sortedBy = (key, arr, f, desc = true) => {
  const k = key + ':' + arr.length + ':' + S.staff.dayShift;
  if (!(sortedBy.c || (sortedBy.c = {}))[key] || sortedBy.c[key].k !== k || sortedBy.c[key].s !== S)
    sortedBy.c[key] = { k, s: S, v: [...arr].sort((x, y) => (desc ? f(y) - f(x) : f(x) - f(y))) };
  return sortedBy.c[key].v;
};
function sData() {
  const tab = S.staff.tab.data,
    tabs = [
      ['users', 'Anonymous users'],
      ['contacts', 'Contacts'],
      ['cases', 'Cases'],
      ['convs', 'Conversations'],
      ['survey', 'Survey'],
      ['counters', 'Counters'],
    ];
  const msg = S.staff.purgeMsg;
  S.staff.purgeMsg = null;
  let body = '';
  if (tab === 'users') {
    const rows = sortedBy('users', S.users, u => u.n),
      p = pager('users', rows.length);
    body = `<p class="small muted" style="max-width:68ch">One row per initiator, numbered by the database in the order they first made contact. <b>anonymous-user-N</b> holds only the region and language the visitor chose. The system cannot tell whether a contact is a returning visitor, so each new contact starts a new anonymous user. Only an ombuds, who is in the conversation, can say two are the same person.</p>${p.html}
   <div class="scroll"><table class="t"><thead><tr><th>user</th><th>region (chosen by visitor)</th><th>language</th></tr></thead><tbody>${rows
     .slice(p.from, p.to)
     .map(
       u =>
         `<tr><td class="mono">${u.id}</td><td>${u.region ? esc(REG[u.region].label) : '<span class="muted">not given</span>'}</td><td>${esc(LANGS[u.lang] || u.lang)}</td></tr>`
     )
     .join('')}</tbody></table></div>
   <div class="callout"><b class="t">What is not here</b>A name, an email address, a phone number, an IP address, a device identifier, or a cookie. There is no column that could hold one.</div>`;
  }
  if (tab === 'contacts') {
    const rows = sortedBy('contacts', S.contacts, c => c.m),
      p = pager('contacts', rows.length),
      now = nowD();
    body = `<div class="row between"><p class="small muted" style="max-width:62ch">One row per initiation of contact, numbered <b>contact-M</b>. Thirty days after the last conversation the nightly job deletes the exact time and the ticket (“generalised”). The numbered row stays. ${S.contacts.filter(c => c.state !== 'generalised').length} of ${S.contacts.length.toLocaleString('en-GB')} are not yet generalised.</p><button class="btn sm" data-act="purge">Run the nightly job now</button></div>${p.html}
   <div class="scroll"><table class="t"><thead><tr><th>contact</th><th>user</th><th>ombuds_id</th><th>week of</th><th>exact time</th><th>state</th><th>ticket</th><th>generalised on</th></tr></thead><tbody>${rows
     .slice(p.from, p.to)
     .map(c => {
       const del = c.last + 30 * DAY,
         left = Math.ceil((del - now) / DAY);
       return `<tr><td class="mono">${c.id}${c.slot && !c.seeded ? ' <span class="chip brand">yours</span>' : ''}</td><td class="mono">anonymous-user-${c.user}</td><td class="mono">${c.ombuds}</td><td>${dt(c.week)}</td><td>${c.slot ? esc(fmtL(c.slot, 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : '<span class="muted">deleted</span>'}</td><td>${c.state}</td><td>${c.tokenHash ? 'held by the visitor (hash only)' : '<span class="muted">deleted</span>'}</td><td>${c.state === 'generalised' ? '<span class="muted">done</span>' : `<span class="chip ${left <= 3 ? 'warn' : ''}">in ${left} day${left === 1 ? '' : 's'}</span>`}</td></tr>`;
     })
     .join('')}</tbody></table></div>`;
  }
  if (tab === 'cases') {
    const rows = sortedBy('cases', S.cases, c => c.closed),
      p = pager('cases', rows.length);
    body = `<div class="row between"><p class="small muted" style="max-width:62ch">One row per closed matter, with the fields of the closing form. Identifies nobody, and has no pointer to a contact or user. The sheet’s structure is protected.</p><button class="btn sm danger" data-act="addCol">Try to add a column</button></div>${S.staff.colMsg ? `<div class="callout bad"><b class="t">Rejected</b>${S.staff.colMsg}</div>` : ''}${p.html}
   <div class="scroll"><table class="t"><thead><tr><th>case_number</th><th>date_opened</th><th>date_closed</th><th class="num">case_days</th><th>location</th><th class="num">visitors</th><th>visitor_category</th><th>risk</th><th>issues</th><th>case_resolution</th><th class="num">impacts</th><th class="num">conv.</th><th>ombuds_id</th></tr></thead><tbody>${rows
     .slice(p.from, p.to)
     .map(
       c =>
         `<tr><td class="mono">${c.n}${c.live ? ' <span class="chip brand">new</span>' : ''}</td><td>${dt(c.opened)}</td><td>${dt(c.closed)}</td><td class="num">${Math.max(0, Math.round((c.closed - c.opened) / DAY))}</td><td>${esc(REG[c.reg].label)}</td><td class="num">${c.visitors}</td><td>${esc(c.vcat)}</td><td>${c.risk}</td><td>${c.issues.length}: ${esc(
           c.issues
             .slice(0, 2)
             .map(k => ISSUE[k].sub)
             .join('; ')
         )}${c.issues.length > 2 ? '…' : ''}</td><td>${esc(c.services.join('; '))}</td><td class="num">${(c.impacts || []).length}</td><td class="num">${c.nconv}</td><td class="mono">${c.ombuds}</td></tr>`
     )
     .join('')}</tbody></table></div>
   <p class="small muted">Note <span class="mono">ombuds_id</span> sits here for the capacity dashboard only. Reports read from a separate view that excludes it (see Annual report).</p>`;
  }
  if (tab === 'convs') {
    const rows = sortedBy('convs', S.convs, c => c.date),
      p = pager('convs', rows.length);
    body = `<p class="small muted">One row per call. <span class="chip warn">wellbeing_flag is for mentors only</span> and is shown here only to illustrate the table.</p>${p.html}<div class="scroll"><table class="t"><thead><tr><th>date</th><th>ombuds</th><th class="num">sequence</th><th>took_place</th><th>camera_state</th><th>topic_mismatch</th><th>direct_contact</th><th>mentor_consulted</th><th>wellbeing_flag</th></tr></thead><tbody>${rows
      .slice(p.from, p.to)
      .map(
        c =>
          `<tr><td>${dt(c.date)}</td><td class="mono">${c.ombuds}</td><td class="num">${c.seq}${c.seq === 3 ? ' <span class="chip warn">mentor prompt</span>' : ''}</td><td>${c.took}</td><td>${c.camera}</td><td>${c.mismatch}</td><td>${c.direct}</td><td>${c.mentor || '—'}</td><td>${c.wellbeing}</td></tr>`
      )
      .join('')}</tbody></table></div>`;
  }
  if (tab === 'survey') {
    const rows = sortedBy('survey', S.survey, r => r.week),
      p = pager('survey', rows.length),
      sh = k =>
        ({
          'Strongly disagree': 'SD',
          Disagree: 'D',
          Neutral: 'N',
          Agree: 'A',
          'Strongly agree': 'SA',
          Yes: 'Yes',
          No: 'No',
        })[k] ||
        k ||
        '—';
    body = `<div class="row between"><p class="small muted" style="max-width:62ch">The ten questions of the Ombuds Services Survey, one row per response. No key, no booking reference, no contact number. Timestamps rounded to the Monday of the week. ${S.survey.length.toLocaleString('en-GB')} rows. <span class="small">SD = strongly disagree, D = disagree, N = neutral, A = agree, SA = strongly agree.</span></p><button class="btn sm" data-act="keyScan">Search for any key matching a booking</button></div>${scanBanner()}${p.html}
   <div class="scroll"><table class="t"><thead><tr><th>week of</th>${SURVEY.map((q, i) => `<th title="${esc(q.t)}">Q${i + 1}</th>`).join('')}<th>Q10 comment</th></tr></thead><tbody>${rows
     .slice(p.from, p.to)
     .map(
       r =>
         `<tr><td>${dt(r.week)}</td>${SURVEY.map(q => `<td>${q.k === 'q9' ? esc((r.a.q9 || '—').slice(0, 22)) : sh(r.a[q.k])}</td>`).join('')}<td>${r.comment ? esc(r.comment) : '—'}</td></tr>`
     )
     .join('')}</tbody></table></div>`;
  }
  if (tab === 'counters') {
    const g = {};
    Object.entries(S.counters).forEach(([k, v]) => {
      const p = k.split('_')[0];
      (g[p] = g[p] || []).push([k, v]);
    });
    const names = {
      s: 'Funnel stages',
      door: 'Doors',
      conv: 'Bookings by door',
      conn: 'Connection check',
      q: 'Answers to the three questions (each its own counter)',
      site: 'Site language',
      path: 'Pathway endings',
    };
    body = `<p class="small muted">Increment-only tallies. There is never a row per session, and no counter ever combines two answers.</p><div class="grid g2">${Object.entries(
      g
    )
      .map(
        ([p, arr]) =>
          `<div class="card"><h3 style="font-size:1rem;font-family:var(--font-body)">${names[p] || p}</h3><table class="t"><tbody>${arr.map(([k, v]) => `<tr><td class="mono">${k}</td><td class="num">${v}</td></tr>`).join('')}</tbody></table></div>`
      )
      .join('')}</div>`;
  }
  return `<div><h1>Data stores</h1><p class="muted">Every table the system keeps, with the rules that stop them joining. Advance the demo clock from the left panel.</p></div>
  <div class="card row between"><div><b>Demo date:</b> ${esc(dt(nowD()))}${S.staff.dayShift ? ` (+${S.staff.dayShift} days)` : ''}${S.scale ? ` · <span class="chip warn">scale test: ${S.scale.toLocaleString('en-GB')} cases</span>` : ''}</div><div class="row"><button class="btn sm" data-act="clk" data-d="7">Advance 7 days</button><button class="btn sm" data-act="clk" data-d="35">Advance 35 days</button></div></div>
  ${msg ? `<div class="callout ok"><b class="t">Job result</b>${msg}</div>` : ''}
  <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="${tab === k ? 'on' : ''}" data-act="dtab" data-t="${k}">${l}</button>`).join('')}</div>${body}`;
}
ACT.dtab = a => {
  S.staff.tab.data = a.dataset.t;
  S.staff.colMsg = null;
  S.staff.scan = null;
  render();
};
const protectedSheet = {
  addColumn() {
    throw new Error('Protected range: the sheet’s structure cannot be changed. Only the closing form can add rows.');
  },
};
ACT.addCol = () => {
  try {
    protectedSheet.addColumn();
  } catch (e) {
    S.staff.colMsg = e.message;
  }
  render();
};
function scanBanner() {
  const s = S.staff.scan;
  return s == null
    ? ''
    : `<div class="callout ${s === 0 ? 'ok' : 'bad'}"><b class="t">Key search</b>Searched ${S.survey.length.toLocaleString('en-GB')} survey rows for a case number, contact, user, ticket, ombuds id, email, phone or name. Matches found: <b>${s}</b>. ${s === 0 ? 'None exists, so no answer can be traced to a booking.' : ''}</div>`;
}
ACT.keyScan = () => {
  S.staff.scan = scanKeys();
  render();
};

/* ---------- Capacity dashboard (3.5) ---------- */
function sCapacity() {
  const now = Date.now(),
    w30 = S.convs.filter(c => c.took === 'yes' && c.date > now - 30 * DAY && c.date <= now + DAY),
    w60 = S.convs.filter(c => c.took === 'yes' && c.date > now - 60 * DAY),
    w90 = S.convs.filter(c => c.date > now - 90 * DAY);
  const used = o => w30.filter(c => c.ombuds === o.id).length;
  const totalLimit = OMBUDS.reduce((a, o) => a + o.limit, 0),
    totalUsed = OMBUDS.reduce((a, o) => a + Math.min(used(o), o.limit), 0);
  const free = OMBUDS.map(o => freeWithin(o)).filter(x => x != null);
  const byLang = Object.keys(LANGS).map(l => {
    const v = OMBUDS.filter(o => o.langs.includes(l))
      .map(o => freeWithin(o))
      .filter(x => x != null);
    return [l, v.length ? Math.min(...v) : null, OMBUDS.filter(o => o.langs.includes(l)).length];
  });
  const zero = OMBUDS.filter(o => w60.filter(c => c.ombuds === o.id).length === 0);
  const mism = w90.filter(c => c.mismatch !== 'no').length,
    direct = w90.filter(c => c.direct !== 'no').length,
    long = w90.filter(c => c.seq >= 3),
    longOk = long.filter(c => c.mentor === 'yes').length;
  const flags = {
    heavy: w30.filter(c => c.wellbeing === 'heavy').length,
    limit: w30.filter(c => c.wellbeing === 'at my limit').length,
  };
  const recent = S.cases.filter(c => c.closed > now - 90 * DAY),
    camOff = recent.filter(c => c.camOff).length,
    noTrainee = recent.filter(c => c.trainee === 'no').length;
  const langCov = Object.keys(LANGS).map(l => [LANGS[l], OMBUDS.filter(o => o.langs.includes(l)).length]),
    regCov = REGIONS.map(r => [r.label, OMBUDS.filter(o => o.reg === r.id).length]);
  const gaps = [
    ...langCov.filter(x => x[1] <= 1).map(x => x[0] + ' (language)'),
    ...regCov.filter(x => x[1] === 0).map(x => x[0] + ' (nobody based there)'),
  ];
  return `<div><h1>Capacity dashboard</h1><p class="muted">Live. For the Director and mentors, fifteen minutes a month. Window: the last 30 days unless stated.</p></div>
  <div class="kpis"><div class="kpi"><b>${w30.length}</b><span>conversations held</span></div><div class="kpi"><b>${pct(totalUsed, totalLimit)}%</b><span>of monthly limits in use</span></div><div class="kpi"><b>${free.length ? Math.round(free.reduce((a, b) => a + b, 0) / free.length) : '—'}</b><span>average days to next free slot</span></div><div class="kpi"><b>${zero.length}</b><span>at zero for two months</span></div></div>
  <div class="callout warn"><b class="t">Known gap at launch</b>The monthly limit cannot be enforced automatically on Google Appointment Schedules, so it is watched here and managed by a person. Going over is expected occasionally. Each profile’s booking link is one editable field, so moving to a tool that can enforce it is a spreadsheet edit.</div>
  <div class="card"><h2>Each person against their own limit</h2><div class="bars">${OMBUDS.map(o => {
    const u = used(o);
    return bar(o.name, u, Math.max(o.limit, u), u > o.limit ? 'bad' : u === o.limit ? 'warn' : '', `${u}/${o.limit}`);
  }).join(
    ''
  )}</div>${zero.length ? `<p class="small" style="margin-top:.6rem"><span class="chip warn">At zero for two months</span> ${zero.map(o => esc(o.name)).join(', ')}</p>` : ''}</div>
  <div class="card"><h2>Days to next free slot, by language</h2><p class="small muted">A healthy overall figure can hide a three-week wait in one language.</p><div class="bars" style="margin-top:.5rem">${byLang.map(([l, d, n]) => bar(`${LANGS[l]} (${n} ${n === 1 ? 'person' : 'people'})`, d ?? 0, 35, d == null ? 'bad' : d > 14 ? 'warn' : 'ok', d == null ? 'none' : d + ' d')).join('')}</div></div>
  <div class="grid g2"><div class="card"><h2>Coverage gaps</h2><p class="small muted">Languages and regions with one person or none.</p><div class="row" style="margin-top:.6rem">${gaps.map(g => `<span class="chip warn">${esc(g)}</span>`).join('') || 'None'}</div></div>
   <div class="card"><h2>Exclusion coverage</h2><p class="small muted">How many of the panel will take each topic.</p><div class="bars" style="margin-top:.5rem">${TOPIC_EXCL.map(tp => bar(tp, OMBUDS.filter(o => !o.exT.includes(tp)).length, OMBUDS.length, '', `${OMBUDS.filter(o => !o.exT.includes(tp)).length}/${OMBUDS.length}`)).join('')}</div></div></div>
  <div class="kpis"><div class="kpi"><b>${w90.length ? pct(mism, w90.length) : 0}%</b><span>of calls with a topic mismatch or handoff (90 days)</span></div><div class="kpi"><b>${long.length ? pct(longOk, long.length) : 0}%</b><span>of third-or-later conversations with mentor consulted</span></div><div class="kpi"><b>${w90.length ? pct(direct, w90.length) : 0}%</b><span>of calls ending with direct contact given (off-system)</span></div><div class="kpi"><b>${flags.heavy + flags.limit}</b><span>wellbeing flags raised (${flags.limit} at limit)</span></div></div>
  <div class="grid g2"><div class="card"><h2>Anonymity uptake (90 days)</h2><div class="bars">${bar('Camera off', camOff, recent.length || 1, '', pct(camOff, recent.length) + '%')}${bar('Asked for no trainee', noTrainee, recent.length || 1, '', pct(noTrainee, recent.length) + '%')}</div></div>
   <div class="card"><h2>Times people could not find</h2><p>${Object.values(S.tally.unmet).reduce((a, b) => a + b, 0)} counted this session.</p><div class="small" style="margin-top:.3rem">${
     Object.entries(S.tally.unmet)
       .map(([k, v]) => `${esc(k)} ×${v}`)
       .join('; ') || 'None yet'
   }</div><p class="small muted" style="margin-top:.3rem">A direct measure of demand the booking system turned away. It comes from a fixed list on the booking page, with no email and nothing stored about the visitor.</p></div></div>
  <p class="small muted">Wellbeing flags are shown here as totals. By person, they are visible to mentors only. The specification lists them both on this dashboard and as “mentor only”; see open questions.</p>`;
}

/* ---------- Funnel review ---------- */
function sFunnel() {
  const c = S.counters,
    g = k => c[k] || 0,
    st = [
      ['Arrived', 's_arrive'],
      ['Chose a door', 's_door'],
      ['Chose a person', 's_pick'],
      ['Chose a time', 's_time'],
      ['Booked', 's_booked'],
    ];
  const langTot = Object.keys(LANGS).reduce((a, l) => a + g('q_lang_' + l), 0),
    panelTot = OMBUDS.length;
  const gTot = g('q_gen_m') + g('q_gen_f') + g('q_gen_np');
  return `<div><h1>Funnel review</h1><p class="muted">For the Project Manager. Weekly at launch, then monthly. Counts only. Live counters from this session are included.</p></div>
  <div class="card"><h2>Arrival to booking, stage by stage</h2><div class="bars">${st.map(([l, k], i) => bar(l, g(k), g('s_arrive'), '', `${g(k)}${i ? ` · ${pct(g(k), g(st[i - 1][1]))}%` : ''}`)).join('')}</div><p class="small muted" style="margin-top:.5rem">Percentages are stage-to-stage. The page records no session, so there is no way to look at an individual’s path.</p></div>
  <div class="card"><h2>Which door, and did it convert?</h2><div class="grid g2"><div>${bar('See everyone', g('conv_browse'), g('door_browse'), 'ok', `${pct(g('conv_browse'), g('door_browse'))}%`)}<p class="small muted">${g('door_browse')} chose it · ${g('conv_browse')} booked</p></div><div>${bar('Help me narrow it down', g('conv_narrow'), g('door_narrow'), 'ok', `${pct(g('conv_narrow'), g('door_narrow'))}%`)}<p class="small muted">${g('door_narrow')} chose it · ${g('conv_narrow')} booked</p></div></div><p class="small" style="margin-top:.5rem">At six months the Director uses this to decide whether the guided questionnaire earns its place. The prototype shows both rates and makes no recommendation.</p></div>
  <div class="grid g2"><div class="card"><h2>Connection check</h2><div class="bars">${bar('No connection', g('conn_none'), g('conn_none') + g('conn_some') + g('conn_rather'))}${bar('Some connection', g('conn_some'), g('conn_none') + g('conn_some') + g('conn_rather'), 'warn')}${bar('Would rather not say', g('conn_rather'), g('conn_none') + g('conn_some') + g('conn_rather'))}</div><p class="small muted" style="margin-top:.5rem">Of those who said “some”, ${g('conn_changed')} chose a different person. What the connection was is never recorded.</p></div>
   <div class="card"><h2>Pathway endings reached</h2><div class="bars">${Object.keys(ENDINGS)
     .map(k => bar(ENDINGS[k][0], g('path_' + k), Math.max(...Object.keys(ENDINGS).map(x => g('path_' + x))) || 1))
     .join('')}</div></div></div>
  <div class="card"><h2>What people asked for, against what the panel can serve</h2><p class="small muted">Language asked for (share of all answers) beside the share of the panel that speaks it. A large gap is a recruitment signal.</p><div class="bars" style="margin-top:.5rem">${Object.keys(
    LANGS
  )
    .map(l => {
      const a = pct(g('q_lang_' + l), langTot),
        p = pct(OMBUDS.filter(o => o.langs.includes(l)).length, panelTot);
      return `<div class="bar2" style="grid-template-columns:minmax(70px,120px) minmax(0,1fr) auto"><span>${LANGS[l]}</span><div class="tr"><i class="${a - p > 10 ? 'warn' : ''}" style="width:${a}%"></i></div><span class="v" style="text-align:left;white-space:nowrap">asked ${a}% · panel ${p}%</span></div>`;
    })
    .join('')}</div>
   <p class="small" style="margin-top:.7rem">Gender preference asked for: man ${pct(g('q_gen_m'), gTot)}%, woman ${pct(g('q_gen_f'), gTot)}%, no preference ${pct(g('q_gen_np'), gTot)}%. Panel: ${OMBUDS.filter(o => o.g === 'm').length} men, ${OMBUDS.filter(o => o.g === 'f').length} women.</p></div>`;
}

/* ---------- Annual report (3.5, 4.5) ---------- */
function sAnnual() {
  const cs = closedWin(),
    total = cs.length;
  const byCat = publish(CATS.map((c, i) => [c[0], cs.filter(x => hasCat(x, i)).length])),
    highBy = n =>
      cs.filter(
        x =>
          hasCat(
            x,
            CATS.findIndex(c => c[0] === n)
          ) && x.risk === 'high'
      ).length;
  const byVc = publish(VISITOR_CATS.map(v => [v, cs.filter(x => x.vcat === v).length]));
  const byReg = publish(REP_REGIONS.map(r => [r, cs.filter(x => REG[x.reg].rep === r).length]));
  const byHandled = publish(SERVICES.map(h => [h, cs.filter(x => x.services.includes(h)).length])),
    byHeard = publish(HEARD.map(h => [h, cs.filter(x => x.heard === h).length]));
  const sv = S.survey,
    svp = (k, vs) => {
      const ans = sv.filter(r => r.a[k]);
      return pct(ans.filter(r => [].concat(vs).includes(r.a[k])).length, ans.length);
    };
  const q = S.staff.qrvw,
    res = S.staff.qres;
  const cells = CATS.map((c, i) => REP_REGIONS.map(r => cs.filter(x => hasCat(x, i) && REG[x.reg].rep === r).length));
  const sec = (title, rows, max, extra) =>
    `<div class="card"><h2>${title}</h2><div class="bars">${rows.map(r => bar(r[0] + (r[2] ? ' *' : ''), r[1], max, '', extra ? extra(r) : r[1])).join('')}</div></div>`;
  return `<div><h1>Annual report</h1><p class="muted">To the GBC, once a year. Built only from the report view, which has no ombuds_id, no exact dates and no operational regions. Window: the last 12 months.</p></div>
  <div class="callout"><b class="t">The suppression rule</b>Nothing below five cases is published. No cross-tabulation that drops below five. Small groups roll up into larger ones (marked *). This is a formula in the source data, not a step someone performs. The report states its own limitation: the regions under most strain and least served are exactly the ones it is least able to describe.</div>
  <div class="kpis"><div class="kpi"><b>${total}</b><span>cases closed</span></div><div class="kpi"><b>${byReg.length}</b><span>reporting regions published</span></div><div class="kpi"><b>${new Set(cs.map(c => c.lang)).size}</b><span>languages used</span></div><div class="kpi"><b>${svp('q2', 'Yes')}%</b><span>trust the ombuds to keep confidence (survey)</span></div></div>
  <div class="card"><h2>By issue category, with high-risk count alongside</h2><p class="small muted">A case that touched several categories counts once in each, so these add up to more than the number of cases. Volume and severity point in different directions.</p><div class="bars" style="margin-top:.5rem">${byCat
    .map(r => {
      const h = r[2] ? null : highBy(r[0]);
      return bar(
        r[0] + (r[2] ? ' *' : ''),
        r[1],
        byCat[0][1],
        '',
        `${r[1]}${h != null ? ` · ${h >= 5 ? h + ' high' : 'high withheld'}` : ''}`
      );
    })
    .join('')}</div></div>
  <div class="grid g2">${sec('By visitor category', byVc, byVc[0]?.[1] || 1)}${sec('By reporting region', byReg, byReg[0]?.[1] || 1)}</div>
  <div class="grid g2">${sec('How cases were handled', byHandled, byHandled[0]?.[1] || 1)}${sec('How people heard of us (trust measured by spread)', byHeard, byHeard[0]?.[1] || 1)}</div>
  <div class="card"><h2>Outcomes from the anonymous survey (percentages only)</h2><p class="small muted">${sv.length.toLocaleString('en-GB')} responses to the Ombuds Services Survey. Agree includes strongly agree.</p><div class="bars" style="margin-top:.5rem">${bar('Appointment in a timely manner (Q1, yes)', svp('q1', 'Yes'), 100, 'ok', svp('q1', 'Yes') + '%')}${bar('Trust the ombuds to keep confidence (Q2, yes)', svp('q2', 'Yes'), 100, 'ok', svp('q2', 'Yes') + '%')}${bar('Comfortable and treated with respect (Q3)', svp('q3', ['Agree', 'Strongly agree']), 100, 'ok', svp('q3', ['Agree', 'Strongly agree']) + '%')}${bar('Carefully listened to and understood (Q4)', svp('q4', ['Agree', 'Strongly agree']), 100, 'ok', svp('q4', ['Agree', 'Strongly agree']) + '%')}${bar('Would come back or refer others (Q5)', svp('q5', ['Agree', 'Strongly agree']), 100, 'ok', svp('q5', ['Agree', 'Strongly agree']) + '%')}${bar('Learned approaches for the future (Q6)', svp('q6', ['Agree', 'Strongly agree']), 100, 'ok', svp('q6', ['Agree', 'Strongly agree']) + '%')}${bar('Better able to manage the concern (Q7)', svp('q7', ['Agree', 'Strongly agree']), 100, 'ok', svp('q7', ['Agree', 'Strongly agree']) + '%')}${bar('Helped to identify and evaluate options (Q8)', svp('q8', ['Agree', 'Strongly agree']), 100, 'ok', svp('q8', ['Agree', 'Strongly agree']) + '%')}</div>
   <h3 style="margin-top:.9rem;font-size:1rem;font-family:var(--font-body)">What people would have done without the ombuds (Q9)</h3><div class="bars" style="margin-top:.4rem">${SURVEY[8].o.map(o => bar(o, svp('q9', o), 100, '', svp('q9', o) + '%')).join('')}</div></div>
  <div class="card"><h2>Cross-tabulation: issue category by reporting region</h2><p class="small muted">Cells below five are withheld (·). The rule applies to cross-tabs, not only to single cells, because two broad categories combined can identify someone neither identifies alone.</p>
   <div class="scroll" style="margin-top:.5rem"><table class="t matrix"><thead><tr><th>Category</th>${REP_REGIONS.map(r => `<th class="num">${r}</th>`).join('')}</tr></thead><tbody>${CATS.map((c, i) => `<tr><td>${c[0]}</td>${cells[i].map(n => `<td class="num">${n >= 5 ? n : '<span class="muted">·</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
  <div class="card stack"><h2>Ask the report layer for a figure</h2><p class="small muted">Try to produce a figure from fewer than five cases. Leave a box on “any” for broader questions.</p>
   <div class="fieldrow">${fld('qr-c', 'Issue category', 'staff.qrvw.cat', [['', 'Any'], ...CATS.map((c, i) => [i, c[0]])], q.cat)}${fld('qr-r', 'Reporting region', 'staff.qrvw.reg', [['', 'Any'], ...REP_REGIONS], q.reg)}${fld('qr-v', 'Visitor category', 'staff.qrvw.vc', [['', 'Any'], ...VISITOR_CATS], q.vc)}</div>
   <div class="row"><button class="btn primary sm" data-act="runQ">Run query</button><button class="btn sm" data-act="smallQ">Pick a combination I expect to be small</button></div>
   ${res ? `<div class="callout ${res.withheld ? 'bad' : 'ok'}"><b class="t">${res.withheld ? 'Withheld' : 'Result'}</b>${res.withheld ? 'This combination covers fewer than five cases, so the report layer will not return a figure. There is no override.' : `${res.count} cases.`}</div>` : ''}</div>
  <div class="card"><h2>What the report view leaves out</h2><div class="scroll"><table class="t"><thead><tr><th>Field</th><th>In the report view?</th><th>Why</th></tr></thead><tbody>
   <tr><td class="mono">ombuds_id</td><td><span class="chip bad">excluded</span></td><td>ombuds_id + region + subcategory + date will, in a thin region, narrow to one person</td></tr>
   <tr><td class="mono">date_closed</td><td><span class="chip bad">year only</span></td><td>exact dates re-identify in low-volume regions</td></tr>
   <tr><td class="mono">region_operational</td><td><span class="chip bad">replaced</span></td><td>only region_reporting (6 values) appears in the annual report</td></tr>
   <tr><td class="mono">visitors_count &gt; 1</td><td><span class="chip warn">high suppression risk</span></td><td>a multi-visitor row in a small region with a specific subcategory is effectively a description</td></tr></tbody></table></div></div>
  <div class="card"><h2>What the report can never say</h2><p class="small muted">Printed in the report itself. A service that volunteers what it cannot tell you is more believable about what it can.</p><ul style="margin:.4rem 0 0">${['Which temples or leaders generate cases', 'Whether a matter was resolved', 'Whether a concern was justified', 'Feedback on a named ombuds', 'Any list of people who contacted the service', 'Whether a particular referral was taken up'].map(x => `<li>${x}</li>`).join('')}</ul></div>`;
}
ACT.runQ = () => {
  S.staff.qres = queryReport(S.staff.qrvw);
  render();
};
ACT.smallQ = () => {
  const cs = closedWin();
  let best = null;
  CATS.forEach((c, i) =>
    REP_REGIONS.forEach(r => {
      const n = cs.filter(x => hasCat(x, i) && REG[x.reg].rep === r).length;
      if (n > 0 && n < 5 && !best) best = [i, r];
    })
  );
  if (best) S.staff.qrvw = { cat: String(best[0]), reg: best[1], vc: '' };
  S.staff.qres = queryReport(S.staff.qrvw);
  render();
};

/* ---------- Inboxes (1.7) ---------- */
function sInbox() {
  const cc = S.inboxes.conc,
    T_ = S.tally;
  const msg = m =>
    m.gone
      ? `<div class="card flat small muted"><b>${esc(m.from)}</b> — message deleted. One category recorded.</div>`
      : `<div class="card stack"><div class="small muted">From ${esc(m.from)}${m.cat ? ` · chosen category: ${esc(m.cat)}` : ''}</div><p>“${esc(m.text)}”</p>
   <div class="fieldrow">${fld('cc-' + m.id, 'Category', '', CCAT, m.cat || CCAT[0])}</div>
   <div class="row"><button class="btn sm primary" data-act="resConc" data-id="${m.id}">Log category — delete the message</button></div></div>`;
  return `<div><h1>Concerns and unmet requests</h1><p class="muted">The only places a visitor can write in their own words, and the place their reasons for not finding a time are counted. There is no email inbox, so no email addresses arrive.</p></div>
  <div class="callout"><b class="t">Why the scheduling inbox is gone</b>It was the riskiest surface in the service: free text, and an email address with every message. Now “I can’t find a time” on the booking page records a reason from a fixed list and shows who else has an earlier time. Nothing is stored about the visitor, so there is nothing to delete. The cost is that we cannot write back to anyone.</div>
  <div class="card"><h2>Why people could not find a time</h2><div class="bars" style="margin-top:.4rem">${WHY.map(w => bar(w, T_.unmet[w] || 0, Math.max(1, ...Object.values(T_.unmet)), 'warn')).join('')}</div><p class="small muted" style="margin-top:.4rem">This session only. The live counters are in Data stores → Counters once saved.</p></div>
  <div class="card stack"><h2>Anonymous concerns form</h2><p class="small muted">Held by one named person who is not a mentor and does not report to the Director. The form refuses anything that looks like an email address or phone number. Recorded as a count and a category only. What works without evidence is patterns: one complaint proves nothing; three about the same person from people who have never met is its own kind of evidence.</p>${cc.map(msg).join('')}
   <div class="small"><b>Survives:</b> ${
     Object.entries(T_.conc)
       .map(([k, v]) => `${esc(k)} ×${v}`)
       .join('; ') || 'nothing yet'
   }</div></div>`;
}
ACT.resConc = a => {
  const id = a.dataset.id,
    m = S.inboxes.conc.find(x => x.id === id);
  T_inc(S.tally.conc, $('#cc-' + id).value);
  m.gone = true;
  m.text = null;
  render();
};
function T_inc(o, k) {
  o[k] = (o[k] || 0) + 1;
}

/* ---------- Access and controls ---------- */
function sAccess() {
  const sel = S.staff.tryAct,
    res = S.staff.result,
    checks = S.checks;
  const stale = S.contacts.filter(c => due(c, nowD())).length,
    waiting = S.inboxes.conc.filter(m => !m.gone).length;
  const items = [
    ['Every group membership matches someone’s current role', null],
    ['Recording still switched off, verified on an account that is not mine', null],
    ['No AI meeting assistant has appeared on any account', null],
    ['Slot length, gap, minimum notice and horizon identical on every calendar', null],
    [
      'Exact times and tickets older than 30 days confirmed deleted',
      stale === 0 ? 'live: none older than 30 days' : `live: ${stale} overdue`,
    ],
    [
      'The concerns form holds no message that has been logged',
      waiting === 0 ? 'live: inbox empty' : `live: ${waiting} message${waiting === 1 ? '' : 's'} waiting`,
    ],
    ['Everyone who has left is fully offboarded', null],
  ];
  return `<div><h1>Access and controls</h1><p class="muted">Who can do what, the organisation-wide settings, and the quarterly review that keeps them true.</p></div>
  <div class="card"><h2>Try an action as a role</h2><p class="small muted">Click any cell. Allowed actions say so; blocked ones explain why.</p>
   <div class="scroll" style="margin-top:.6rem"><table class="t matrix"><thead><tr><th>Action</th>${ROLES.map(r => `<th>${r}</th>`).join('')}</tr></thead><tbody>${ACTIONS.map(
     a =>
       `<tr><td>${a.label}</td>${ROLES.map(r => {
         const ok = a.allow.includes(r);
         return `<td><button class="${sel && sel[0] === r && sel[1] === a.id ? 'sel' : ''}" data-act="tryA" data-r="${esc(r)}" data-a="${a.id}" aria-label="${r}: ${a.label}"><span class="${ok ? 'y' : 'n'}">${ok ? '✓' : '✕'}</span></button></td>`;
       }).join('')}</tr>`
   ).join('')}</tbody></table></div>
   ${res ? `<div class="callout ${res.ok ? 'ok' : 'bad'}" style="margin-top:.8rem"><b class="t">${esc(sel[0])} → ${ACTIONS.find(a => a.id === sel[1]).label}</b>${esc(res.msg)}</div>` : ''}</div>
  <div class="grid g2"><div class="card"><h2>Organisation-wide settings</h2><table class="t"><tbody>${[
    ['Meeting recording', 'Disabled for every account, including the Director’s'],
    ['AI meeting assistants', 'Blocked by policy'],
    ['“Anyone with the link” sharing', 'Off at domain level'],
    ['Personal drive for work files', 'Disabled'],
    ['Two-step sign-in', 'Required (security keys for Director and PM)'],
    ['External sharing of Operations drive', 'Blocked'],
  ]
    .map(r => `<tr><td>${r[0]}</td><td><span class="chip ok">${r[1]}</span></td></tr>`)
    .join('')}</tbody></table></div>
   <div class="card"><h2>Calendars, set once for everyone</h2><table class="t"><tbody>${[
     ['Slot length', '60 minutes'],
     ['Gap after each', '20 minutes'],
     ['Minimum notice', '48 hours'],
     ['Maximum horizon', '5 weeks'],
     ['Video link', 'Generated per booking'],
     ['Monthly limit', '2, 3, 4 or 6 (default 3)'],
     ['Availability display', '“Usually free within N days”'],
     ['Visitor identity', 'None collected. A private ticket link per booking.'],
   ]
     .map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`)
     .join('')}</tbody></table></div></div>
  <div class="card"><h2>Quarterly access review</h2><div class="stack" style="margin-top:.5rem">${items.map(([l, live], i) => `<label class="choice" style="padding:.5rem .8rem"><input type="checkbox" ${checks[i] ? 'checked' : ''} data-act="togCheck" data-i="${i}"><span>${l}${live ? ` <span class="chip ${live.includes('none') || live.includes('empty') ? 'ok' : 'warn'}">${live}</span>` : ''}</span></label>`).join('')}</div></div>
  <div class="card"><h2>Retention</h2><div class="scroll"><table class="t"><thead><tr><th>What</th><th>Kept for</th><th>How</th></tr></thead><tbody>${[
    [
      'Exact time and ticket on a contact',
      '30 days after the last conversation',
      'Automated nightly job. contact-M and anonymous-user-N stay as numbers.',
    ],
    [
      'Region and language on an anonymous user',
      'Indefinite',
      'Not identifying on its own; reports never show it below five',
    ],
    ['Practice discussion messages', '90 days', 'Workspace retention rule'],
    ['Regional group and new-joiner messages', '1 year', 'Workspace retention rule'],
    ['Concerns form messages', 'Until logged as a category', 'Manual'],
    ['Survey comments', 'Until the annual review', 'Manual'],
    ['Ombuds private notes', 'Until the matter closes', 'Theirs to destroy; confirmed on the closing form'],
    ['Category rows, counters, survey answers', 'Indefinite', 'They identify nobody'],
  ]
    .map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`)
    .join('')}</tbody></table></div></div>`;
}
ACT.tryA = a => {
  S.staff.tryAct = [a.dataset.r, a.dataset.a];
  S.staff.result = tryAccess(a.dataset.r, a.dataset.a);
  render();
};
ACT.togCheck = a => {
  S.checks[a.dataset.i] = a.checked;
};

/* ---------- Acceptance tests (6.2) ---------- */
const TESTS = [
  [
    1,
    'Attempt to add a column to the records sheet',
    'Fails — structure protected',
    () => {
      try {
        protectedSheet.addColumn();
        return { pass: false, detail: 'A column was added.' };
      } catch (e) {
        return { pass: true, detail: e.message };
      }
    },
  ],
  [
    2,
    'Attempt to produce a figure below five cases in the report layer',
    'Not possible',
    () => {
      const cs = closedWin();
      let found = null;
      CATS.forEach((c, i) =>
        REP_REGIONS.forEach(r => {
          const n = cs.filter(x => hasCat(x, i) && REG[x.reg].rep === r).length;
          if (!found && n > 0 && n < 5) found = [i, r];
        })
      );
      if (!found)
        return { pass: true, detail: 'No small cell exists in the data; all queries return counts of five or more.' };
      const r = queryReport({ cat: String(found[0]), reg: found[1], vc: '' });
      return {
        pass: r.withheld === true && r.count === undefined,
        detail: `Asked for ${CATS[found[0]][0]} in ${found[1]}: ${r.withheld ? 'withheld, no figure returned' : 'a figure was returned'}.`,
      };
    },
  ],
  [
    3,
    'Open the booking page on a five-year-old Android over 3G',
    'Loads in under two seconds',
    null,
    'Needs a real device and a real network.',
  ],
  [
    4,
    'Complete a booking with JavaScript disabled',
    'Completable, or degrades legibly',
    null,
    'The prototype is a single-page app. The real build is static pages that work without script.',
  ],
  [
    5,
    'Start a video call from a non-administrator account',
    'Recording unavailable',
    null,
    'A Workspace admin setting, checked on a real account.',
  ],
  [
    6,
    'Check network requests while answering the three questions',
    'No request leaves the browser',
    () => {
      const b = NET;
      const l = matchList({ lang: 'en', region: 'inE', gender: 'f' });
      const html = l.map(o => profileCard(o, true)).join('');
      return {
        pass: NET - b === 0,
        detail: `Matched ${l.length} people (${html.length} characters of profile markup). Network requests sent during matching: ${NET - b}.`,
      };
    },
  ],
  [
    7,
    'Search the survey store for any key matching a booking',
    'None exists',
    () => {
      const n = scanKeys();
      return { pass: n === 0, detail: `Searched ${S.survey.length} rows. Linking fields found: ${n}.` };
    },
  ],
  [
    8,
    'Run the 30-day job against test data',
    'Exact time and ticket gone, numbered row and case row intact',
    () => {
      const t0 = {
          m: -1,
          id: 'contact-test',
          user: -1,
          ombuds: 'o1',
          slot: nowD() - 31 * DAY,
          last: nowD() - 31 * DAY,
          tokenHash: 'abc',
          state: 'booked',
          caseNo: 'TEST',
        },
        tcase = { n: 'TEST', issues: ['0.0'] };
      const after = purgeFn([t0, ...S.contacts], nowD()),
        cases = [...S.cases, tcase],
        g = after.find(c => c.id === 'contact-test');
      return {
        pass:
          !!g &&
          g.slot === null &&
          g.tokenHash === null &&
          g.caseNo === null &&
          g.id === 'contact-test' &&
          cases.includes(tcase),
        detail:
          'A contact whose last conversation was 31 days ago lost its exact time, ticket and case pointer. The numbered row remained, and so did the case row for the same matter.',
      };
    },
  ],
  [
    9,
    'Switch to Russian and walk the whole booking flow',
    'No English leaks, no layout breaks, month names localised',
    null,
    'In the prototype only headline strings are translated. Month names do localise. Full coverage is a build task.',
  ],
  [
    10,
    'Screen-reader pass on the booking flow',
    'Completable end to end',
    null,
    'Needs a person with a screen reader.',
  ],
  [
    11,
    'Three test bookings including a cancellation and a reschedule',
    'All succeed',
    null,
    'The prototype books but does not yet cancel or move a booking.',
  ],
  [
    12,
    'Attempt to view another ombuds’s records as an ombuds',
    'Denied',
    () => {
      const r = tryAccess('Ombuds', 'other_records');
      return { pass: !r.ok, detail: r.msg };
    },
  ],
  [
    13,
    'Attempt to view conversation content as the Director',
    'No such view exists',
    () => {
      const r = tryAccess('Director', 'read_conv');
      return { pass: !r.ok, detail: r.msg };
    },
  ],
];
function sTests() {
  const T_ = S.staff.tests,
    run = TESTS.filter(x => x[3]).length,
    passed = Object.values(T_).filter(x => x.pass).length;
  return `<div><h1>Acceptance tests</h1><p class="muted">Nothing goes live until every one of these passes. ${run} of 13 can be run against this prototype. The other ${13 - run} need a real device, a real account or the production build.</p></div>
  <div class="row"><button class="btn primary" data-act="runAll">Run all ${run} live tests</button><span class="chip ${passed === run && run ? 'ok' : ''}">${passed} of ${run} passing</span></div>
  <div class="card">${TESTS.map(([n, name, exp, fn, why]) => {
    const r = T_[n];
    return `<div class="testrow"><span class="no">${n}</span><div><b>${name}</b><div class="small muted">Expected: ${exp}</div>${r ? `<div class="small" style="margin-top:.25rem">${esc(r.detail)}</div>` : ''}${!fn ? `<div class="small muted" style="margin-top:.25rem">${why}</div>` : ''}</div>
    <div class="row">${fn ? `<button class="btn sm" data-act="runT" data-n="${n}">Run</button>` : ''}<span class="chip ${r ? (r.pass ? 'ok' : 'bad') : fn ? '' : 'warn'}">${r ? (r.pass ? 'Pass' : 'Fail') : fn ? 'Not run' : 'Manual'}</span></div></div>`;
  }).join('')}</div>`;
}
ACT.runT = a => {
  const x = TESTS.find(t => t[0] === +a.dataset.n);
  S.staff.tests[x[0]] = x[3]();
  render();
};
ACT.runAll = () => {
  TESTS.filter(x => x[3]).forEach(x => (S.staff.tests[x[0]] = x[3]()));
  render();
};

/* ---------- Build and open questions (6.1, 2.5, 6.3) ---------- */
function sBuild() {
  const rel = S.release,
    cur = rel.ver.en,
    stale = Object.entries(rel.ver)
      .filter(([k, v]) => v !== cur)
      .map(x => x[0]),
    owners = {
      en: 'Language owner A',
      hi: 'Language owner B',
      bn: 'Language owner C',
      es: 'Language owner D',
      ru: 'Language owner E',
    };
  const plan = [
    [
      'Weeks 1–3',
      'Governance decisions settled and written down. One organisational email address replacing both Gmails. Begin collecting profiles.',
      'Not started',
    ],
    [
      'Weeks 2–5',
      'Profiles continue. Site copy finalised in English.',
      'Static site: pages, layout, templates, English first',
    ],
    [
      'Weeks 4–6',
      'Workspace: accounts, groups, spaces with retention, drives, domain settings, calendars',
      'Directory and matching: sheet-to-JSON build, browser-side filtering',
    ],
    [
      'Weeks 5–7',
      'Records spreadsheet with locked dropdowns. First cohort onboarding sittings.',
      'Booking flow: questions, connection check, calendar, consent, confirmation',
    ],
    [
      'Weeks 6–8',
      'Spaces populated, existing panel folded in. Referrer page and cards. Translation begins.',
      'Self-guided pathway. Localisation plumbing. Remaining four languages.',
    ],
    [
      'Weeks 8–10',
      'Quiet launch: fifteen trusted people told, asked to refer not publicise',
      'Testing, fixes, handover documentation',
    ],
    ['Week 12', '—', 'The other-party page, deliberately after launch'],
    ['Month 6', 'The two-doors decision', 'Light maintenance'],
    ['Month 12', 'First annual report', 'Handover written properly'],
  ];
  const qs = [
    [
      'Child protection: settled',
      'Resolved by the final specification: “Child protection” is not an issue category. “Referred to the Child Protection Office” is a way a case was handled (the eighth option), and choosing it shows a notice. Facilities and environment is now category 7. Historical rows would need a mapping if old data is ever imported.',
    ],
    [
      'Locations: thirteen listed, fourteen stated',
      'The final specification says there are fourteen operational locations but lists thirteen. The prototype uses the thirteen listed. If a fourteenth is named, it is one line in the reference data. The six reporting regions roll up from these.',
    ],
    [
      'Duplicates in the issue list',
      '“Training” appears twice under Service and volunteer issues, and “Scriptural interpretation” and “Interpretation of scripture” both appear under Spiritual standards. The prototype lists each once.',
    ],
    [
      'Case resolution list was cut off',
      'The document ends mid-line at “Listening (no option chosen”. The prototype reads it as “Listening (no option chosen)”.',
    ],
    [
      'The three-week survey is gone',
      'Without an email address there is no way to reach a visitor three weeks later, and the Ombuds Services Survey covers the same ground. It is asked once, from the ticket page, after the conversation. If a later survey matters, the visitor’s ticket page can offer it again, still anonymously.',
    ],
    [
      'Who sees the survey link?',
      'The survey is on the visitor’s ticket page, so only a visitor who kept the ticket link will ever see it. Expect a lower response rate than by email. The alternative, a link on the home page, would let anyone answer.',
    ],
    [
      'Returning visitors',
      'The system cannot tell, by design, so each contact is a new anonymous user. An ombuds can join two when closing, but only within 30 days, while the earlier contact still has an exact time to recognise it by. Decide whether that window is right.',
    ],
    [
      'Region and language are kept on the anonymous user',
      'The brief allows basic information such as region. Combined with the ombuds and the week, a rare region and language could point to one person in a small group. That is why the exact time goes at 30 days and reports never show a group below five.',
    ],
    [
      'Two versions of the confidentiality promise',
      'Section 4.1 and the homepage copy in 5.1 word the one exception differently (“informing the appropriate ISKCON authority” versus “has to go to the ISKCON Child Protection Office”). This is exactly the text that must be version-locked, so one must be chosen. The prototype uses 5.1.',
    ],
    [
      '“Who I speak with” needs the visitor’s gender',
      'The three questions ask which gender of ombuds the visitor prefers, not the visitor’s own gender, so the “speaks with” exclusion cannot filter anything yet. It is shown on profiles and not applied.',
    ],
    [
      'Risk level has a fourth input',
      'The text asks three questions, then says “no to all three and nobody beyond them affected” is low. The prototype adds that as a fourth yes/no.',
    ],
    [
      'Wellbeing flags: mentor only, or on the dashboard?',
      'The conversations table marks wellbeing_flag as mentor only; the capacity dashboard (Director and mentors) lists wellbeing flags. The prototype shows totals only.',
    ],
    [
      'Who is the “one named administrator”?',
      'The Operations drive is open to the Director and one named administrator, which the specification does not name. The prototype assumes the Project Manager.',
    ],
    [
      'Fields the new documents do not mention',
      'The earlier form asked about the call duration, whether terms and options were stated, how the matter ended, and what the visitor was pointed toward. None is in the new document and no report used them, so the prototype no longer asks. They are easy to add back.',
    ],
  ];
  return `<div><h1>Build and open questions</h1><p class="muted">The developer’s view: the plan, the release gate on consent copy, and the places where the specification disagrees with itself.</p></div>
  <div class="card"><h2>Release gate: consent copy is version-locked across five languages</h2><p class="small muted">The promise, its one limit, the trainee consent and the anonymity guidance are flagged as a group. A release is impossible if any of the five is stale, otherwise some visitors would consent to a different statement from others.</p>
   <div class="scroll" style="margin-top:.6rem"><table class="t"><thead><tr><th>Language</th><th>Language owner</th><th class="num">Consent group version</th><th>Status</th><th></th></tr></thead><tbody>${UI_LANGS.map(([k, n]) => `<tr><td>${n}</td><td>${owners[k]}</td><td class="num">v${rel.ver[k]}</td><td><span class="chip ${rel.ver[k] === cur ? 'ok' : 'bad'}">${rel.ver[k] === cur ? 'current' : 'stale'}</span></td><td>${k === 'en' ? '<button class="btn sm" data-act="editEn">Change one word in the English</button>' : rel.ver[k] !== cur ? `<button class="btn sm" data-act="retr" data-l="${k}">Mark re-translated</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
   <div class="row" style="margin-top:.7rem"><button class="btn primary" data-act="release" ${stale.length ? 'disabled' : ''}>Release</button>${stale.length ? `<span class="chip bad">Blocked: ${stale.length} translation${stale.length > 1 ? 's' : ''} stale</span>` : '<span class="chip ok">All five in step</span>'}</div>${rel.done ? `<div class="callout ok" style="margin-top:.7rem"><b class="t">Released</b>Consent group v${rel.done} is live in all five languages.</div>` : ''}</div>
  <div class="card"><h2>Build sequence</h2><p class="small muted">The Project Manager starts first. Roughly three weeks of governance decisions and profile gathering gate everything the Developer does.</p><div class="gantt" style="margin-top:.6rem"><div class="hh">When</div><div class="hh">Project Manager</div><div class="hh">Developer</div>${plan.map(r => `<div><b>${r[0]}</b></div><div>${r[1]}</div><div>${r[2]}</div>`).join('')}</div></div>
  <div class="grid g2"><div class="card"><h2>Languages and scripts</h2><p class="small">English, Hindi, Bengali, Spanish, Russian. Four writing systems: Latin, Devanāgarī, Bengali, Cyrillic. Five static builds, language in the URL path, every string externalised from the first commit, Noto families for body text, 15% allowance for Russian expansion, dates and month names localised, five sets of email templates.</p><p class="small muted" style="margin-top:.5rem">Prototype: one page with a language switch, system fonts, and headline strings only.</p></div>
   <div class="card"><h2>Handover</h2><ul class="small" style="padding-left:1.1rem;margin:0"><li>Every recurring process documented well enough to pick up cold, especially the spreadsheet-to-website step and the dashboard setup.</li><li>A readme and handover document for the codebase, for a volunteer who is not you.</li><li>A named successor for each role, who has run the monthly routine at least once a quarter.</li><li>All credentials and access transferred on a checklist, the same day.</li></ul></div></div>
  <div class="card"><h2>Places the specification disagrees with itself</h2><p class="small muted">Found while building the prototype. Each needs a decision before the real build.</p><ol style="margin:.5rem 0 0;padding-left:1.2rem;display:grid;gap:.6rem">${qs.map(([h, b]) => `<li><b>${h}.</b> ${b}</li>`).join('')}</ol></div>
  <div class="card"><h2>Decisions needed for ombuds onboarding</h2><p class="small muted">Raised while building the onboarding screens.</p><ol style="margin:.5rem 0 0;padding-left:1.2rem;display:grid;gap:.6rem">${[
    [
      'Do skills and background ever filter?',
      'Today they are shown on the profile and not applied, because filtering on them means asking what the matter is about. A softer option: the visitor sees a “people who have handled something like this” note afterwards, never before.',
    ],
    [
      'Who holds legal names, and for how long?',
      'The prototype shows them to the Project Manager and Director only, and never to the visitor site. The real build needs a retention rule and a place to keep them that is separate from the public profile data.',
    ],
    [
      'Does every profile change need approval?',
      'The prototype sends visible changes to the Project Manager and applies availability and the monthly limit at once. The alternative is to publish edits straight away and review afterwards.',
    ],
    [
      'How does the private link prove who is opening it?',
      'The prototype has no login. The real build needs a one-time link that becomes a signed-in session, with a way to recover it. That is real authentication, which the spec does not describe.',
    ],
    [
      'Daylight saving',
      'Availability here uses fixed time offsets. A real calendar needs named time zones, or ombuds in the US and Europe will be an hour out for half the year.',
    ],
  ]
    .map(([h, b]) => `<li><b>${h}</b> ${b}</li>`)
    .join('')}</ol></div>
  <div class="card"><h2>What this prototype does not do</h2><p class="small">It is a single HTML page with simulated data. It has no real calendar, no real video, no real email (and, by design, no way to send one), no persistence between visits, and no server. It demonstrates behaviour and rules, not the production architecture (static site builds, Google Workspace configuration, scheduled purge job, protected sheet).</p></div>`;
}
ACT.editEn = () => {
  S.release.ver.en++;
  S.release.done = null;
  render();
};
ACT.retr = a => {
  S.release.ver[a.dataset.l] = S.release.ver.en;
  render();
};
ACT.release = () => {
  S.release.done = S.release.ver.en;
  render();
};
