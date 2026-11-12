'use strict';
/* Organisation-wide options that the Project Manager can switch, kept in one small table.
   Each option lists its values; a value marked available:false is shown but cannot be chosen until that feature is built.
   Add a new option here and it appears in the Options tab with no other change. */
const DEFS = {
  survey_variant: {
    label: 'Survey after the conversation',
    help: 'Which survey visitors are asked to complete. Both are anonymous and never linked to a booking.',
    def: 'ten',
    values: {
      ten: {
        label: 'Ten-question Ombuds Services Survey',
        help: 'One survey, asked once from the visitor’s ticket page after the conversation.',
        available: true,
      },
      spec: {
        label: 'Specification surveys: 4 questions after the call, 15 three weeks later',
        help: 'The end-of-call survey and the three-week survey described in the build specification. Selectable as soon as both question lists are filled in (server/forms.json).',
        available: 'forms',
      },
    },
  },
  mentor_tiers: {
    label: 'Mentor and trainee tiers',
    help: 'Adds the Trainee and Mentor roles, mentor assignment at onboarding, and mentor-only views (mentee conversation counts, wellbeing flags). Mentors never see case content.',
    def: 'off',
    values: {
      off: {
        label: 'Off: ombuds, Project Manager and Director only',
        help: 'The service behaves exactly as it does today.',
        available: true,
      },
      on: {
        label: 'On: add the Trainee and Mentor tiers',
        help: 'Trainees (no bookings, never shown to visitors) and mentors (an ombuds who sees only counts and flags for their mentees, never case content). Adds mentor assignment at onboarding. Switching it off again hides all of this and keeps the data.',
        available: true,
      },
    },
  },
};

function makeSettings(db, opts = {}) {
  const isAvailable = v => (v.available === 'forms' ? !!(opts.specReady && opts.specReady()) : !!v.available);
  const getRow = db.prepare('SELECT v FROM settings WHERE k=?'),
    put = db.prepare(
      'INSERT INTO settings(k,v,updated) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated=excluded.updated'
    );
  const get = k => {
    const r = getRow.get(k);
    return r && DEFS[k] && DEFS[k].values[r.v] ? r.v : DEFS[k] ? DEFS[k].def : null;
  };
  return {
    get,
    all: () => Object.fromEntries(Object.keys(DEFS).map(k => [k, get(k)])),
    describe: () =>
      Object.entries(DEFS).map(([key, d]) => ({
        key,
        label: d.label,
        help: d.help,
        value: get(key),
        values: Object.entries(d.values).map(([v, x]) => ({
          value: v,
          label: x.label,
          help: x.help,
          available: isAvailable(x),
          waiting: !isAvailable(x) && x.available === 'forms' ? 'Waiting for the survey questions' : '',
        })),
      })),
    set(k, v) {
      const d = DEFS[k];
      if (!d) return { error: 'That option does not exist.' };
      if (!d.values[v]) return { error: 'That choice does not exist.' };
      if (!isAvailable(d.values[v])) return { error: 'That choice is not available yet.' };
      put.run(k, v, Date.now());
      return { ok: true };
    },
  };
}
module.exports = { makeSettings, DEFS };
