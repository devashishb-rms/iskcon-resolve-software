'use strict';
/* The four emails (spec part 5.4). Plain text only. They carry the minimum: time, name, link, what to expect.
   Never anything about why someone booked: the service never knows. English now; the shape allows one block per locale. */
const BLOCKS = {
  en: {
    confirmSubject: 'Your appointment',
    confirmSubjectOpen: 'Your ISKCON Resolve conversation',
    movedSubject: 'Your appointment has moved',
    movedSubjectOpen: 'Your ISKCON Resolve conversation has moved',
    morningSubject: 'Following up',
    morningSubjectOpen: 'Yesterday’s conversation',
    threeSubject: 'A few questions',
    threeSubjectOpen: 'Three weeks on: did it help?',
  },
};
const L = lang => BLOCKS[lang] || BLOCKS.en;

const fmt = (ms, off, opts) =>
  new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'UTC' }, opts)).format(new Date(ms + off * 60000));
function fmtZone(ms, tz, opts) {
  try {
    return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: tz || 'UTC' }, opts)).format(new Date(ms));
  } catch (e) {
    return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'UTC' }, opts)).format(new Date(ms)) + ' UTC';
  }
}
const DAYFMT = { weekday: 'long', day: 'numeric', month: 'long' },
  TIMEFMT = { hour: 'numeric', minute: '2-digit', hour12: true };
const first = n =>
  String(n || '')
    .replace(/^HG\s+/i, '')
    .split(' ')[0]; // the honorific is not a first name
const pron = g => (g === 'f' ? { s: 'she', S: 'She', o: 'her' } : { s: 'he', S: 'He', o: 'him' });
const KEEP = 'If you used an address made just for this, keep it. It is the only way back to this conversation.';
const URGENT = o =>
  `This is not an emergency service. If you need help now, these are the people who can give it: ${o}/#urgent`;
/* If a scheduling mailbox exists (SCHEDULE_EMAIL), say so; otherwise point to the in-app route, which keeps what people write to a fixed list. */
const SCHEDULE_NOTE = o =>
  process.env.SCHEDULE_EMAIL
    ? `If you need a different time and nothing suits, write to ${process.env.SCHEDULE_EMAIL}.`
    : `If you need a different time and nothing suits, choose "I can't find a time" on the booking page: ${o}/#book`;

/* d: { name, plain, tz, ui_lang, origin, ticketUrl, meetUrl, slot, ombuds:{id,name,g,off} } */
function confirm(d) {
  const p = pron(d.ombuds.g),
    o = d.origin,
    l = L(d.ui_lang);
  return {
    subject: d.plain ? l.confirmSubject : l.confirmSubjectOpen,
    text: [
      d.name ? `Dear ${d.name},` : 'Hello,',
      '',
      `You are booked for ${fmtZone(d.slot, d.tz, DAYFMT)}, ${fmtZone(d.slot, d.tz, TIMEFMT)} your time.`,
      `You will be speaking with ${d.ombuds.name}. It will be ${fmt(d.slot, d.ombuds.off, TIMEFMT)} where ${p.s} is.`,
      '',
      'Join with the link below at the time. Nothing to install.',
      d.meetUrl,
      '',
      'What will happen',
      `${p.S} will spend the first few minutes explaining how this works and what ${p.s} can and cannot do. Then the time is yours. You do not need to have prepared anything, and you do not need to start at the beginning.`,
      `In the last ten minutes ${p.s} will set out the options you have, so you leave with something concrete even if nothing is resolved.`,
      '',
      'Afterwards',
      'We will send one email the next morning with two links: a few quick questions about how it went, and a direct route back to the same person if you would like to speak again. Nothing about what was discussed, just the two links.',
      '',
      'If you change your mind',
      'Cancel or move it using the link below. You do not have to give a reason, and nobody will ask.',
      d.ticketUrl,
      SCHEDULE_NOTE(o),
      '',
      `If things get worse before ${fmtZone(d.slot, d.tz, { weekday: 'long' })}`,
      URGENT(o),
      '',
      KEEP,
      '',
    ].join('\n'),
  };
}
function moved(d) {
  const p = pron(d.ombuds.g),
    l = L(d.ui_lang);
  return {
    subject: d.plain ? l.movedSubject : l.movedSubjectOpen,
    text: [
      d.name ? `Dear ${d.name},` : 'Hello,',
      '',
      `Your conversation with ${d.ombuds.name} has moved. It is now ${fmtZone(d.slot, d.tz, DAYFMT)}, ${fmtZone(d.slot, d.tz, TIMEFMT)} your time (${fmt(d.slot, d.ombuds.off, TIMEFMT)} where ${p.s} is).`,
      '',
      'The video link is unchanged:',
      d.meetUrl,
      '',
      'Your ticket, to cancel or move it again:',
      d.ticketUrl,
      '',
      KEEP,
      '',
    ].join('\n'),
  };
}
function morning(d) {
  const l = L(d.ui_lang),
    o = d.origin;
  return {
    subject: d.plain ? l.morningSubject : l.morningSubjectOpen,
    text: [
      'Two things, and then we will leave you alone.',
      '',
      `Yesterday you spoke with ${d.ombuds.name}. We hope it was useful.`,
      '',
      'If you have a moment: a few quick questions about how it went. Nothing to type, about thirty seconds, and we cannot tell which answers are yours.',
      `${o}/#survey`,
      '',
      `If you would like to speak with ${first(d.ombuds.name)} again, their calendar is here. You will not have to explain anything twice, and you can come back as often as is useful.`,
      `${o}/#again/${d.ombuds.id}`,
      '',
      'Keep this email if you used an address made just for this: it is the only way back to your ombuds.',
      '',
    ].join('\n'),
  };
}
function threeweek(d) {
  const l = L(d.ui_lang),
    o = d.origin;
  return {
    subject: d.plain ? l.threeSubject : l.threeSubjectOpen,
    text: [
      'Three weeks on: did it help?',
      '',
      'A short set of questions, no text boxes except one optional comment at the end, and we cannot tell which answers are yours. It is the only way we learn whether this service is worth running.',
      '',
      `${o}/#survey3`,
      '',
      'This is the last email we will send. Your contact details are deleted thirty days after your last conversation.',
      '',
    ].join('\n'),
  };
}

module.exports = { confirm, moved, morning, threeweek };
