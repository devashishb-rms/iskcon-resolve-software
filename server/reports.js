'use strict';
/* The three reports (spec 3.5). Counts only: nothing here can show what was said, or who anyone is.
   - capacity(): for the Director (and, later, mentors). Per-ombuds figures are for capacity only, so they never leave this view.
   - funnel():   for the Project Manager. Anonymous counters.
   - annual():   for the GBC. Reads the view annual_cases, which has NO ombuds_id, NO exact dates and only the six reporting regions,
                 and every figure goes through publish(): nothing below five is ever returned (not as 0, 1... but as "withheld"), including cross-tabs.
   The suppression is a formula in this file, not a step someone remembers. */
const A = require('./availability');

const MIN = 5; // nothing below five cases is published
const WITHHELD = null; // what a suppressed figure becomes; the screen says "fewer than five"

/* The view the annual report reads. Exact dates become a year; the operational region becomes the reporting region; the ombuds is gone. */
const ANNUAL_VIEW = `
CREATE VIEW IF NOT EXISTS annual_cases AS
  SELECT CAST(strftime('%Y', date_closed/1000, 'unixepoch') AS INTEGER) AS year, region_reporting, language, heard_from, door, connection_answer, trainee_consent, camera_off,
         visitors_joining, visitors_count, visitor_category, issues, risk_level, conversations_held, hours_spent, handled_as, ended_as, impacts
  FROM cases`;

/* One figure: a count, or WITHHELD when it is below five. */
const publishN = n => (n >= MIN ? n : WITHHELD);
/* A list of [label, count]: figures below five are folded into one "other" line, and that line is itself withheld unless it reaches five.
   A single small group is also withheld, so a withheld line cannot be worked out by subtraction from the total. */
function publishList(pairs) {
  const big = pairs.filter(([, n]) => n >= MIN),
    small = pairs.filter(([, n]) => n > 0 && n < MIN),
    restN = small.reduce((a, [, n]) => a + n, 0);
  const out = big.map(([l, n]) => ({ label: l, n }));
  if (restN)
    out.push({
      label: 'Other (combined)',
      n: restN >= MIN && small.length > 1 ? restN : WITHHELD,
      combined: small.length,
    });
  return out;
}

function annual(db, ref, year) {
  const rows = db.prepare('SELECT * FROM annual_cases WHERE year=?').all(year),
    total = rows.length,
    J = s => {
      try {
        return JSON.parse(s) || [];
      } catch (e) {
        return [];
      }
    };
  const tally = (f, universe) => {
    const m = {};
    rows.forEach(r =>
      [].concat(f(r)).forEach(k => {
        if (k !== '' && k != null) m[k] = (m[k] || 0) + 1;
      })
    );
    return universe ? universe.map(k => [k, m[k] || 0]) : Object.entries(m);
  };
  const out = { year, cases: publishN(total), minimum: MIN, available: total >= MIN };
  if (total < MIN) {
    out.note = `Fewer than ${MIN} cases were closed in ${year}, so nothing is published for it. This is a rule, not a gap.`;
    return out;
  }
  const high = {};
  rows.forEach(r => {
    if (r.risk_level === 'high')
      J(r.issues).forEach(c => {
        const g = ref.ISSUES.find(i => i.code === c);
        if (g) high[g.cat] = (high[g.cat] || 0) + 1;
      });
  });
  const byCat = ref.CATS.map(([name], i) => {
    let n = 0;
    rows.forEach(r => {
      if (J(r.issues).some(c => (ref.ISSUES.find(x => x.code === c) || {}).cat === i)) n++;
    });
    return { label: name, n: publishN(n), high: n >= MIN ? publishN(high[i] || 0) : WITHHELD };
  });
  out.byCategory = byCat;
  out.byVisitorCategory = publishList(tally(r => r.visitor_category || '', ref.VISITOR_CATS));
  out.byRegion = publishList(tally(r => r.region_reporting || '').map(([k, n]) => [k, n]));
  out.handledAs = publishList(tally(r => J(r.handled_as), ref.SERVICES));
  out.languages = publishList(tally(r => r.language || '').map(([k, n]) => [ref.LANGS[k] || k, n]));
  out.heardFrom = publishList(tally(r => r.heard_from || ''));
  out.doors = publishList(tally(r => r.door || ''));
  const conv = tally(r => String(Math.min(r.conversations_held, 6) + (r.conversations_held >= 6 ? '+' : '')));
  out.conversations = publishList(conv);
  out.hoursTotal = Math.round(rows.reduce((a, r) => a + r.hours_spent, 0) * 2) / 2;
  const multi = rows.filter(r => r.visitors_count > 1).length;
  out.multiVisitor = publishN(multi); // multi-visitor rows are the riskiest to describe: suppression stays on
  out.limitation =
    'The regions under most strain and least served are exactly the ones this report is least able to describe: small numbers are withheld, and small regions are combined.';
  out.cannotSay = [
    'Which temples or leaders generate cases',
    'Whether a matter was resolved',
    'Whether a concern was justified',
    'Feedback on a named ombuds',
    'Any list of people who contacted the service',
    'Whether a particular referral was taken up',
  ];
  return out;
}

function surveyOutcomes(db) {
  const rows = db
      .prepare("SELECT a FROM survey WHERE kind='ten'")
      .all()
      .map(r => {
        try {
          return JSON.parse(r.a);
        } catch (e) {
          return {};
        }
      }),
    n = rows.length;
  if (n < MIN) return { responses: publishN(n), available: false };
  const pct = (k, yes) => {
    const v = rows.map(r => r[k]).filter(Boolean),
      c = v.filter(x => yes.includes(x)).length;
    return v.length >= MIN ? Math.round((100 * c) / v.length) : WITHHELD;
  };
  return {
    responses: n,
    available: true,
    trustConfidentiality: pct('q2', ['Yes']),
    timelyAppointment: pct('q1', ['Yes']),
    wouldReturn: pct('q5', ['Agree', 'Strongly agree']),
    treatedWithRespect: pct('q3', ['Agree', 'Strongly agree']),
  };
}

function funnel(db) {
  const c = Object.fromEntries(
      db
        .prepare('SELECT k, v FROM counters')
        .all()
        .map(r => [r.k, r.v])
    ),
    g = k => c[k] || 0,
    pre = p =>
      Object.entries(c)
        .filter(([k]) => k.startsWith(p))
        .map(([k, v]) => [k.slice(p.length), v]);
  const stages = [
    ['Arrived', g('s_arrive')],
    ['Chose a route', g('s_door')],
    ['Answered the questions', g('s_q')],
    ['Picked a person', g('s_pick')],
    ['Picked a time', g('s_time')],
    ['Booked', g('s_booked')],
  ];
  const doors = ['browse', 'narrow'].map(d => ({
    door: d,
    chosen: g('door_' + d),
    booked: g('conv_' + d),
    rate: g('door_' + d) ? Math.round((100 * g('conv_' + d)) / g('door_' + d)) : null,
  }));
  return {
    stages: stages.map(([label, n], i) => ({
      label,
      n,
      ofPrevious: i && stages[i - 1][1] ? Math.round((100 * n) / stages[i - 1][1]) : null,
    })),
    doors,
    assigned: g('s_assign'),
    cancelled: g('s_cancel'),
    connection: pre('conn_'),
    pathwayEndings: pre('path_').sort(),
    unmet: pre('unmet_'),
    asked: {
      language: pre('q_lang_'),
      region: pre('q_reg_'),
      gender: pre('q_gen_'),
      concern: pre('q_cat_'),
      first: pre('q_first_'),
    },
    note: 'Counts only. Each answer is its own tally: the combination of answers is never stored, and nothing here can be traced to a person.',
  };
}

function capacity(db, ref, o) {
  // o: { panel(live ombuds with .slots), settings, role }
  const now = Date.now(),
    monthStart = (() => {
      const d = new Date(now);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    })(),
    monthEnd = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 1);
  const weekOf = ms => {
    const x = new Date(ms);
    x.setUTCHours(0, 0, 0, 0);
    x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
    return x.getTime();
  };
  const conv = db.prepare('SELECT * FROM conversations').all(),
    recentWeeks = weekOf(now - 60 * A.DAY);
  const people = o.panel.map(p => {
    const booked = db
      .prepare(
        "SELECT COUNT(*) n FROM contacts WHERE ombuds_id=? AND state IN ('booked','held','done') AND slot >= ? AND slot < ?"
      )
      .get(p.id, monthStart, monthEnd).n;
    const mine = conv.filter(x => x.ombuds_id === p.id),
      recent = mine.filter(x => x.week >= recentWeeks).length;
    const recentBookings = db
      .prepare("SELECT COUNT(*) n FROM contacts WHERE ombuds_id=? AND state IN ('booked','held','done') AND slot >= ?")
      .get(p.id, now - 60 * A.DAY).n;
    const row = {
      id: p.id,
      name: p.name,
      limit: p.limit,
      bookedThisMonth: booked,
      share: p.limit ? Math.round((100 * booked) / p.limit) : null,
      nextFreeDays: p.slots.length ? Math.max(0, Math.ceil((p.slots[0] - now) / A.DAY)) : null,
      idleTwoMonths: recent === 0 && recentBookings === 0,
    };
    if (o.role === 'director') {
      const f = mine.filter(x => x.week >= weekOf(now - 90 * A.DAY));
      row.wellbeing = {
        heavy: f.filter(x => x.wellbeing_flag === 'heavy').length,
        limit: f.filter(x => x.wellbeing_flag === 'at my limit').length,
      };
    }
    return row;
  });
  const days = langs => {
    const best = {};
    o.panel.forEach(p =>
      p.langs.forEach(l => {
        const d = p.slots.length ? Math.ceil((p.slots[0] - now) / A.DAY) : null;
        if (d != null && (best[l] == null || d < best[l])) best[l] = d;
      })
    );
    return Object.keys(ref.LANGS).map(l => ({
      lang: ref.LANGS[l],
      days: best[l] == null ? null : Math.max(0, best[l]),
    }));
  };
  const langCount = Object.fromEntries(
    Object.keys(ref.LANGS).map(l => [l, o.panel.filter(p => p.langs.includes(l)).length])
  );
  const regionServe = ref.REGIONS.map(r => ({
    id: r.id,
    label: r.label,
    serving: o.panel.filter(p => !p.exR.includes(r.id)).length,
    based: o.panel.filter(p => p.reg === r.id).length,
  }));
  const topics = [
    'Sexual harassment/assault',
    'Initiation-related concerns/blocking initiation',
    'GBC/Regional/Temple authority issues',
    'Financial dealings',
    'Criminal activity',
  ].map(t => ({ topic: t, willTake: o.panel.filter(p => !p.exT.includes(t)).length, of: o.panel.length }));
  const took = conv.filter(x => x.took_place === 'yes'),
    cnt = (arr, k, v) => arr.filter(x => x[k] === v).length;
  const longer = conv.filter(x => x.seq >= 3 && x.took_place === 'yes');
  return {
    month: {
      held: conv.filter(x => x.week >= weekOf(monthStart)).length,
      booked: people.reduce((a, p) => a + p.bookedThisMonth, 0),
      limits: people.reduce((a, p) => a + p.limit, 0),
    },
    people,
    daysByLanguage: days(),
    languageGaps: Object.entries(langCount)
      .filter(([, n]) => n <= 1)
      .map(([l, n]) => ({ lang: ref.LANGS[l], people: n })),
    regionGaps: regionServe.filter(r => r.serving <= 1).map(r => ({ region: r.label, serving: r.serving })),
    topics,
    mismatches: {
      excludedTopic: cnt(took, 'topic_mismatch', 'excluded topic'),
      undeclaredConnection: cnt(took, 'topic_mismatch', 'undeclared connection'),
      handedOn: cnt(took, 'mismatch_outcome', 'handed on'),
      heldAnyway: cnt(took, 'mismatch_outcome', 'held anyway'),
    },
    longerMatters: {
      conversations: longer.length,
      mentorYes: cnt(longer, 'mentor_consulted', 'yes'),
      mentorWillDo: cnt(longer, 'mentor_consulted', 'will do'),
      mentorNotYet: cnt(longer, 'mentor_consulted', 'not yet'),
    },
    offSystemContact: {
      none: cnt(took, 'gave_direct_contact', 'no'),
      openInvitation: cnt(took, 'gave_direct_contact', 'open invitation'),
      oneThing: cnt(took, 'gave_direct_contact', 'one specific thing'),
    },
    callQuality: {
      took: took.length,
      technicalFailure: cnt(conv, 'took_place', 'technical failure'),
      noShow: cnt(conv, 'took_place', 'no-show'),
      cancelledLate: cnt(conv, 'took_place', 'cancelled late'),
    },
    survey: surveyOutcomes(db),
  };
}

module.exports = { ANNUAL_VIEW, annual, funnel, capacity, surveyOutcomes, publishN, publishList, MIN };
