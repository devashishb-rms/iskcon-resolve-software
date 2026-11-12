'use strict';
/* Conversation records and closing a matter. */
const A = require('../../availability');
const D = require('../../db');
const { HttpError, bad } = require('../shared');

module.exports = function register(kit) {
  const {
    ref,
    q,
    stateOf,
    route,
    endedList,
    convOK,
    ISSUE_CODES,
    SERVICE_SET,
    IMPACT_SET,
    VCAT_SET,
    requireOmbuds,
    myContact,
    caseClosed,
    convCount,
    db,
  } = kit;

  route('GET', '/api/me/records', req => {
    const u = requireOmbuds(req);
    const rows = q(
      "SELECT c.*, a.region AS a_region, a.lang AS a_lang FROM contacts c JOIN anon_users a ON a.n=c.user_n WHERE c.ombuds_id=? AND c.case_no IS NOT NULL AND c.state IN ('booked','held','done','generalised') ORDER BY c.m"
    ).all(u.id);
    const byCase = {};
    rows.forEach(c => {
      if (!caseClosed(c.case_no)) (byCase[c.case_no] = byCase[c.case_no] || []).push(c);
    });
    const toRecord = [],
      openCases = [];
    for (const [caseNo, cs] of Object.entries(byCase)) {
      const n = convCount(caseNo),
        pending = cs.filter(c => !c.recorded && (stateOf(c) === 'held' || c.state === 'generalised'));
      pending.forEach((c, i) =>
        toRecord.push({
          id: 'contact-' + c.m,
          userId: 'anonymous-user-' + c.user_n,
          caseNo,
          slot: c.slot,
          older: c.state === 'generalised',
          seq: n + 1 + i,
          mentorPrompt: n + 1 + i >= 3,
          lang: c.a_lang,
          region: c.a_region,
        })
      );
      openCases.push({
        caseNo,
        conversations: n,
        contacts: cs.map(c => ({
          id: 'contact-' + c.m,
          userId: 'anonymous-user-' + c.user_n,
          slot: c.slot,
          state: c.state === 'generalised' ? 'older' : stateOf(c),
          recorded: !!c.recorded,
        })),
        canClose: n > 0,
        region: cs[0].a_region,
        lang: cs[0].a_lang,
      });
    }
    return {
      toRecord,
      openCases,
      closedCount: q('SELECT COUNT(*) n FROM cases WHERE ombuds_id=?').get(u.id).n,
      endedAs: endedList(),
    };
  });

  route('POST', '/api/me/conversation', (req, b) => {
    const u = requireOmbuds(req),
      c = myContact(u, b.contact);
    if (!c) throw new HttpError(404, 'We cannot find that conversation.', 'notfound');
    if (c.recorded) throw bad('That conversation has already been recorded.');
    if (!(stateOf(c) === 'held' || c.state === 'generalised')) throw bad('That conversation has not happened yet.');
    if (!c.case_no || caseClosed(c.case_no)) throw bad('That matter is already closed.');
    const seq = convCount(c.case_no) + 1,
      took = convOK('took_place', b.took_place) ? b.took_place : null;
    if (!took) throw bad('Please say whether the conversation took place.');
    const f = {
      took_place: took,
      duration_band: null,
      terms_stated_early: null,
      options_set_out: null,
      camera_state: null,
      pointed_toward: '[]',
      topic_mismatch: null,
      mismatch_outcome: null,
      gave_direct_contact: null,
      mentor_consulted: null,
      wellbeing_flag: null,
    };
    if (took === 'yes') {
      // a no-show, a late cancellation or a technical failure records only that
      for (const k of [
        'duration_band',
        'terms_stated_early',
        'options_set_out',
        'camera_state',
        'topic_mismatch',
        'gave_direct_contact',
        'wellbeing_flag',
      ]) {
        if (!convOK(k, b[k])) throw bad('Please answer every question.');
        f[k] = b[k];
      }
      const pt = Array.isArray(b.pointed_toward) ? [...new Set(b.pointed_toward)] : [];
      if (!pt.every(v => convOK('pointed_toward', v))) throw bad('One of those choices is not valid.');
      f.pointed_toward = JSON.stringify(pt);
      f.mismatch_outcome =
        f.topic_mismatch === 'no'
          ? 'n/a'
          : convOK('mismatch_outcome', b.mismatch_outcome) && b.mismatch_outcome !== 'n/a'
            ? b.mismatch_outcome
            : null;
      if (f.mismatch_outcome === null) throw bad('Please say what happened after the mismatch.');
      if (seq >= 3) {
        if (!convOK('mentor_consulted', b.mentor_consulted))
          throw bad('From the third conversation, please say whether you have spoken to your mentor.');
        f.mentor_consulted = b.mentor_consulted;
      }
    }
    db.exec('BEGIN');
    try {
      q(`INSERT INTO conversations(case_number,seq,ombuds_id,week,took_place,duration_band,terms_stated_early,options_set_out,camera_state,pointed_toward,topic_mismatch,mismatch_outcome,gave_direct_contact,mentor_consulted,wellbeing_flag)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        c.case_no,
        seq,
        u.id,
        D.weekOf(Date.now()),
        f.took_place,
        f.duration_band,
        f.terms_stated_early,
        f.options_set_out,
        f.camera_state,
        f.pointed_toward,
        f.topic_mismatch,
        f.mismatch_outcome,
        f.gave_direct_contact,
        f.mentor_consulted,
        f.wellbeing_flag
      );
      q("UPDATE contacts SET recorded=1, state=CASE WHEN state='generalised' THEN state ELSE 'done' END WHERE m=?").run(
        c.m
      );
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { ok: true, seq, mentorPrompt: seq >= 3 };
  });

  /* "This is someone I have spoken with before": the new contact joins the earlier, still-open matter. The system cannot tell by itself; only the ombuds can. */
  route('POST', '/api/me/link', (req, b) => {
    const u = requireOmbuds(req),
      a = myContact(u, b.contact),
      t = myContact(u, b.sameAs);
    if (!a || !t) throw new HttpError(404, 'We cannot find that conversation.', 'notfound');
    if (a.m === t.m || a.case_no === t.case_no) throw bad('Those are already the same matter.');
    if (a.recorded) throw bad('That conversation has already been recorded.');
    if (!t.case_no || caseClosed(t.case_no)) throw bad('That earlier matter is already closed.');
    q('UPDATE contacts SET user_n=?, case_no=? WHERE m=?').run(t.user_n, t.case_no, a.m);
    return { ok: true, caseNo: t.case_no };
  });

  route('POST', '/api/me/close', (req, b) => {
    const u = requireOmbuds(req),
      caseNo = String(b.case || '');
    const cs = q(
      'SELECT c.*, a.region AS a_region, a.lang AS a_lang FROM contacts c JOIN anon_users a ON a.n=c.user_n WHERE c.ombuds_id=? AND c.case_no=? ORDER BY c.m'
    ).all(u.id, caseNo);
    if (!cs.length) throw new HttpError(404, 'We cannot find that matter.', 'notfound');
    if (caseClosed(caseNo)) throw bad('That matter is already closed.');
    const held = convCount(caseNo);
    if (held < 1) throw bad('Please record at least one conversation before closing the matter.');
    if (b.notes_destroyed !== true) throw bad('Please confirm that your private notes have been destroyed.');
    const vcat =
      b.visitor_category === '' || b.visitor_category == null
        ? null
        : VCAT_SET.has(b.visitor_category)
          ? b.visitor_category
          : (() => {
              throw bad('That visitor category is not valid.');
            })();
    const issues = Array.isArray(b.issues) ? [...new Set(b.issues)] : [];
    if (!issues.length || !issues.every(x => ISSUE_CODES.has(x)))
      throw bad('Please choose at least one issue, from the lists.');
    const handled = Array.isArray(b.handled_as) ? [...new Set(b.handled_as)] : [];
    if (!handled.length || !handled.every(x => SERVICE_SET.has(x)))
      throw bad('Please choose at least one way the matter was handled.');
    const impacts = Array.isArray(b.impacts) ? [...new Set(b.impacts)] : [];
    if (!impacts.every(x => IMPACT_SET.has(x))) throw bad('One of those impacts is not valid.');
    let ended = null;
    const EL = endedList();
    if (EL.length) {
      ended = String(b.ended_as || '');
      if (!EL.some(x => x[0] === ended)) throw bad('Please say how the matter ended.');
    }
    const r = Array.isArray(b.risk) ? b.risk.map(x => x === true) : [];
    if (r.length !== 4) throw bad('Please answer the four risk questions.');
    const risk = r[0] || r[1] || r[2] ? 'high' : r[3] ? 'medium' : 'low'; // recorded for the annual report only: it triggers nothing
    const hours = Number(b.hours_spent);
    if (!(hours >= 0 && hours <= 60) || Math.round(hours * 2) !== hours * 2)
      throw bad('Hours must be between 0 and 60, in half hours.');
    const vc = Math.floor(Number(b.visitors_count));
    if (!(vc >= 1 && vc <= 20)) throw bad('Please say how many visitors there were.');
    const first = cs[0],
      reg = ref.REGIONS.find(x => x.id === first.a_region),
      now = Date.now();
    const opened = Math.min(...cs.filter(c => c.slot).map(c => c.slot), now),
      rank = { me: 0, one: 1, few: 2 };
    const joining = cs.map(c => c.joining || 'me').sort((x, y) => (rank[y] || 0) - (rank[x] || 0))[0];
    q(`INSERT INTO cases(case_number,ombuds_id,date_opened,date_closed,case_days,region_operational,region_reporting,language,heard_from,door,connection_answer,trainee_consent,camera_off,visitors_joining,visitors_count,visitor_category,issues,risk_level,conversations_held,hours_spent,handled_as,ended_as,impacts)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      caseNo,
      u.id,
      opened,
      now,
      Math.max(0, Math.round((now - opened) / A.DAY)),
      first.a_region || '',
      reg ? reg.rep : '',
      first.a_lang || '',
      first.heard || '',
      first.door || '',
      first.connection || '',
      cs.some(c => c.trainee === 'yes') ? 'yes' : 'no',
      cs.some(c => c.cam_off) ? 1 : 0,
      joining,
      vc,
      vcat,
      JSON.stringify(issues),
      risk,
      held,
      hours,
      JSON.stringify(handled),
      ended,
      JSON.stringify(impacts)
    );
    // the matter is closed: the contacts lose their link to it (and, with the 30-day purge, everything else)
    q('UPDATE contacts SET case_no=NULL WHERE case_no=? AND ombuds_id=?').run(caseNo, u.id);
    return { ok: true, caseNumber: caseNo, risk };
  });
};
