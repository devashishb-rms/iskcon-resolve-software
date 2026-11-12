# ISKCON Resolve: where the build stands against the specification (13 Nov 2026)

**Read this first. The long analysis further down was written on 12 Nov and is kept for its reasoning; this section is the current status.**
Against `ISKCON-Resolve-build-specification with VV edits.docx`, scope: the booking service and records (Part 1, the Google Workspace set-up, is out of scope by decision).

## Done and tested
- **Part 0, constraints:** no identifying data, matching in the browser, no free text on visitor forms, surveys never linked to bookings, no admin override. Roles Ombuds, Project Manager, Director, plus the optional Trainee and Mentor tiers.
- **Part 2, the website:** all nine pages (Home, Talk to someone, How it works, Think it through, Stories with the four composites and the page for the other party, Serve as Ombuds, Contact, Urgent help, Privacy); the booking flow, three questions, three exclusions, directory and matching, self-guided pathway; "assign me an ombuds"; camera-off, trainee consent and connection check; plain-subject-line option; Google Meet links; 18 px text and zoom allowed. Built mobile-first and responsive.
- **Part 3, data and reports:** `cases` and `conversations`, the live closing form, the three unlinked stores, the 9 issue categories, 8 "handled as" options, 30-day retention, and the capacity dashboard, funnel review and annual report with the "nothing below five" rule enforced in the query.
- **Part 4, confidentiality:** the promise and its one limit, what is kept at each step, the technical controls, conflict-of-interest layers 1 and 3, and anonymity offered (any name, a new address, camera off, plain subject).
- **Emails (5.4):** confirmation, "moved", morning-after and three-week, with the plain-subject option, sent only if the visitor gives an address. English only.
- **Ombuds onboarding:** invitation, six-part wizard, review and approval, photograph, acknowledgements, yearly exclusions, and (13 Nov) the public "Offer to serve" form with the journey on the Serve page. Offboarding checklist and quarterly access review.
- **Acceptance tests:** 1, 2, 6, 7, 8, 11, 12 and 13 are covered by automated tests. Test 12 (an ombuds cannot see another's records) and test 13 (the Director cannot read a conversation) should each get a dedicated test named after them.

## Still open: needs a decision or an input from you or the sponsor
1. **Five values for "how did the matter end"** (`ended_as`). They are in no document. Until supplied, the closing form cannot ask the question.
2. **Real domain.** The spec names `iskconresolve.org` and the inboxes `schedule@` and `concerns@`. Without a domain there are no inboxes, no auto-replies (5.5) and no addresses to show on the Contact page, and email authentication cannot be set up.
3. **14 locations.** The spec says fourteen but lists thirteen; the build has the thirteen listed (your decision).
4. **Wording changed by the owner.** The home heading and "confidentially" differ from the specification's Part 5 text (an owner decision; recorded here so the spec and the site are not mistaken for each other).
5. **Policy questions** (approve before publishing, or publish first; how long legal names are kept) and the **legal pages** (drafts, with bracketed decisions).
6. **Real ombuds** to replace the sample profiles.

## Still open: work not yet done
1. **Five languages (Part 2.5), the largest gap.** The framework exists (locale files, translator import/export, stale detection, a release lock for consent copy) but only about 34 strings are in it. Still to do: move the remaining visitor text, the four emails, and the forms into the locale files; five sets of email templates and five versions of each form; language in the URL; Noto fonts for four scripts; a Russian layout pass (about 15% longer text); localised dates everywhere; and a named language owner per language, with human translation of the consent copy. Acceptance test 9 (Russian walkthrough) cannot pass until then. Ombuds biographies must stay untranslated.
2. **Accessibility by hand (2.6, test 10).** Automated checks pass in light and dark. Still to do: a keyboard pass, a screen-reader pass on the booking flow, 200% zoom.
3. **Speed on a real old phone (2.6, test 3).** Measured earlier on emulated 3G (about 0.8 s to first content); not on a real device, and the pages have grown since. Needs a re-measure.
4. **Works without JavaScript (2.6, test 4).** Waived by the owner. The specification lists it, so it should be a recorded exception, not a silent one.
5. **Director's cross-check of declared ties (4.7, layer 2).** The Director can see each ombuds' exclusions in the panel; there is no dedicated yearly cross-check view.
6. **Part 5 copy, line by line.** The English text was adapted to the anonymous model and then restyled; a full comparison against Part 5 has not been done.
7. **Handover (6.3).** A handover guide exists; a named successor has not yet run the monthly routine, and credential transfer has not happened.

## Out of scope by decision, or not software
Google Workspace spaces, shared drives, organisation settings, calendars, the two mailboxes themselves (Part 1), and acceptance test 5 (recording off) which is a Workspace setting.


---

# ISKCON Resolve: gap analysis and effort estimate

Against: `ISKCON-Resolve-build-specification with VV edits.docx` (parts 0 to 6) and the sponsor's plain-language summary.
Scope decided: **the booking service and records only**. Part 1 (Google Workspace setup: spaces, drives, org settings, mailboxes) is out of scope, except where the software itself must support it.
Compared with: the working version deployed on 12 Nov 2026 (branch `live-sqlite-onboarding`).

## 1. The one decision that shapes everything

**The spec and the sponsor assume visitors give a name and a contact; the current build deliberately collects neither.**

| | Spec (VV edits) and sponsor | Current build (v2 "anonymous model") |
|---|---|---|
| At booking | "A name, possibly invented. A contact." Plain subject line option | Nothing to type. No name, no email, no phone |
| After booking | Confirmation **email** + calendar invite + Meet link; **morning-after email**; **three-week survey email**; contact details deleted at 30 days | Private **ticket link** (kept by the visitor) with calendar file and video link; survey reached from the ticket; exact time and ticket deleted at 30 days |
| Sponsor summary | "The site sends both the visitor and the ombuds a Google Meet link" | Visitor sees it on the ticket page; ombuds in their workspace |
| Return visit | "Return bookings work through the email, not an account" | New booking; tell the ombuds you came before |

Both honour the five constraints, and the spec says "the site holds no personal data at rest" while also holding a contact for 30 days. **I need you (or the sponsor) to choose:**

- **A. Anonymous tickets only (current).** Strongest confidentiality, least to build, but nothing is ever emailed to a visitor.
- **B. Spec model: optional name + email, emails sent, deleted at 30 days.** Matches the spec and sponsor wording. Needs an email service (AWS SES), the three email templates in five languages, a contact table with the 30-day purge, and "plain subject line" handling.
- **C. Both (recommended).** Keep the ticket link as the primary, no-data path. Add an *optional* "email me my ticket" box (any name, any address). If given: confirmation, morning-after and three-week emails go out; contact is deleted at 30 days. If skipped: exactly today's behaviour. This satisfies the sponsor ("send both a link") without forcing anyone to disclose anything. Costs about the same as B.

The effort table below assumes **C**. If A, drop workstream 1 (saves ~6 days). If B, same cost as C.

## 2. Requirement-by-requirement status

Legend: ✅ done and tested · 🟡 partly · ❌ not done · ⛔ out of scope (Workspace) · ❓ needs a decision

### Part 0: constraints and roles
| Requirement | Status | Note |
|---|---|---|
| No topic asked before the call | 🟡 | The new optional "kind of concern" question is a deliberate, approved exception: ranks only, never filters, not stored with a booking |
| No identifying data; matching in the browser | ✅ | Zero network requests during matching (tested). No IP stored |
| No free text on visitor forms (except survey comment, complaints) | ✅ | |
| Nothing links a survey to a booking; week-rounded | ✅ | Tested at API and database level |
| No admin override; nobody reads a conversation | ✅ | No such route exists; tested |
| Roles: Director, Project Manager, Developer, Ombuds, Mentor, concerns@ holder | 🟡 | Have pm, director, ombuds. **No mentor or trainee role** |

### Part 1: internal setup (⛔ mostly out of scope; software-side pieces only)
| Requirement | Status | Note |
|---|---|---|
| Four permission tiers (Trainee, Ombuds, Mentor, Director) | ✅ built 13 Nov, optional (Admin > Options) | Trainee and Mentor tiers, mentor view of counts and flags only, "who can see what" screen. Practice reflections stay in the mentors' shared drive |
| Two-step sign-in for ombuds | ✅ by decision | Provided by Google sign-in (their Google account's 2-step). Password sign-in stays available without a second step, by the user's choice |
| Calendar rules: 60 + 20 min, 48 h, 5 weeks, per-booking video link, monthly limit | ✅ | Limit is *enforced* (better than the spec's Google known gap) |
| "Usually free within N days", never a live grid | ✅ | |
| schedule@ / concerns@ inboxes | ⛔/🟡 | Mailboxes are Workspace. Site has the "can't find a time" counter (no text) and an anonymous concerns form. Add the two addresses and auto-reply text to the Contact page |
| Onboarding in one sitting (photo, bio, region, tz, languages, limit, exclusions, mentor, 3 acknowledgements) | 🟡 | Have all except **photograph, mentor assignment, the three signed acknowledgements** |
| Rhythm of reports and the quarterly access-review checklist | ❌ | Needs the live reports (see Part 3) plus a checklist screen |
| Offboarding (withdraw profile first, honour bookings, notes destroyed, close account) | ✅ built 13 Nov | Enforced checklist in Admin > The panel |

### Part 2: the web interface
| Requirement | Status | Note |
|---|---|---|
| Site map (9 pages), 5-item nav, first item the only button | ✅ | |
| Booking steps 1 to 5 (language, two doors, three questions, pick, time) | ✅ | Plus new optional intake questions |
| Step 6 details and consent: name, contact, camera, plain subject, trainee consent | ❓🟡 | Camera, trainee, joining, connection check ✅. Name/contact/plain subject: decision in section 1 |
| Step 7 confirmation email, calendar invite, video link | 🟡 | Calendar file and video link ✅ (on ticket). Email ❓ |
| Step 9 end-of-call form, morning-after email, three-week survey | ❌ | Survey exists but as the **10-question** Ombuds Services Survey; the spec wants an **end-of-call survey (4 fields)** and a **three-week survey (15 fields + optional comment)**. ❓ confirm which |
| Exclusions behave as specified (gender and region filter; topics shown only) | ✅ | |
| Directory: rotation, "usually free within N days" | ✅ | |
| Directory source: spreadsheet to JSON | ✅ (replaced) | Replaced on purpose by the admin onboarding and database |
| "Assign me an ombuds" | ❌ | In the sponsor summary, not in the spec. Auto-pick the best fit with a free slot soonest, with a "choose someone else" escape |
| Self-guided pathway (counters only, no text box) | ✅ | Compare wording and ~15 nodes with spec 2.4 |
| **Five languages**: every string externalised, five locales with language in the URL, 4 scripts, text expansion, localised dates, five email sets, version-locked consent strings | ❌🟡 | Only headline strings translated; the "release blocked if consent copy is stale" gate exists in the demo only. This is a major workstream |
| Fonts for four scripts (Noto) | 🟡 | Font stacks listed; not bundled or tested per script |
| WCAG 2.2 AA; screen-reader pass; 200% zoom | 🟡 | Good base (focus, labels, 44 px targets, live regions). **No audit yet** |
| Under 2 s on 3G | ❓ | About 230 KB of script, probably fine. **Not measured** |
| **Works without JavaScript** | ⚪ waived | The app is a client-side app and needs JS. The spec says every step must be completable or degrade legibly. Needs a server-rendered fallback for at least the core booking path |
| 18 px text, pinch-zoom allowed | ✅ | Tested |
| What not to build: no case management, no returning-visitor view, no AI, no visitor login, no identifying analytics | ✅ | Honoured |

### Part 3: data and reports
| Requirement | Status | Note |
|---|---|---|
| `cases` and `conversations` tables, closing form (live) | ❌ | Exists in the demo only. Live version needs tables, the 4-step closing form, mentor prompt at conversation 3, wellbeing flag (mentor-only), notes-destroyed confirmation |
| Three unlinked stores (end-of-call survey, three-week survey, counters) | 🟡 | Counters ✅, one survey ✅. Second survey ❌ |
| Issue categories | ✅ done 12 Nov | Spec has **9 categories ending in "Other"**, child protection removed (becomes a resolution "referred to the Child Protection Office"). Build still has the old nine (child protection as #7, no Other). Update |
| 14 operational locations and 6 reporting regions | ✅ done 12 Nov: the 13 listed (the spec says 14; the user chose the 13 listed), 6 reporting regions | Build has 13 regions and different reporting groups (e.g. adds Russia, China, Far East; spec has North/South America, Middle East, Australasia, Russia & Central Asia, Asia). Update and map |
| Visitor categories (6), handled-as (8 incl. Child Protection referral), risk level (3-question rule, triggers nothing) | 🟡 | Lists done (8 "handled as" options). Risk rule in the demo; building the live closing form is backlog item 6 |
| Retention: contacts 30 days, others indefinite | ✅ | Purge job tested. Extend to the optional contact table |
| Capacity dashboard, funnel review, annual report (suppression below five, "what the report can never say") | ❌ | Demo-only. Live versions need real queries, a **report view that excludes ombuds_id and exact dates**, and suppression enforced in the query, not on screen |

### Part 4: confidentiality
| Requirement | Status | Note |
|---|---|---|
| Promise copy, one limit, version-locked in five languages | 🟡 | English ✅. Lock across five ❌ |
| What is kept at each step | ✅ | Table matches the build today; update if option B or C is chosen |
| Three layers of conflict-of-interest (declared exclusions, Director cross-check, visitor connection check) | 🟡 | Layers 1 and 3 ✅. Director cross-check needs a panel list with declared ties |
| Re-identification mitigations (week-rounded surveys, suppression on cross-tabs, multi-visitor rows high-risk) | 🟡 | Week rounding ✅. Query-level suppression ❌ |
| Technical controls checklist | 🟡 | No visitor database: ⚠ see note below. No admin override ✅. No key between surveys and bookings ✅. Auto-delete at 30 days ✅ |

**Note on "no visitor database":** the spec says the site holds no visitor database, yet it also needs bookings held until the call. You chose a database deliberately; what we hold is a numbered booking row with a hashed ticket and no identity. This is a conscious departure from the spec's wording, not from its intent. It should be stated in the handover.

### Part 5: all the text
| Requirement | Status |
|---|---|
| English copy for every page | 🟡 Mostly present, adapted to the anonymous model. Needs a line-by-line pass against part 5 (homepage anonymity section, emails, referrers, other-party page, mediation and arbitration page) |
| Emails (confirmation, morning-after, three-week, schedule@ auto-reply) | ❌ (decision 1) |
| Five-language versions of all of it | ❌ |

### Part 6: acceptance tests (13)
| # | Test | Today |
|---|---|---|
| 1 | Records structure protected | ✅ fixed schema, no free text columns |
| 2 | No figure below five in reports | ❌ live reports missing |
| 3 | Loads under 2 s on old Android, 3G | ❓ unmeasured |
| 4 | Complete a booking with JavaScript off | ⚪ waived by the user |
| 5 | Recording unavailable | ⛔ Workspace/Meet setting |
| 6 | No network request while answering questions | ✅ automated |
| 7 | No key between survey store and bookings | ✅ automated |
| 8 | 30-day purge keeps the category row | ✅ automated (extend to case rows) |
| 9 | Russian walkthrough, no English, no layout breaks | ❌ |
| 10 | Screen-reader pass | ❌ |
| 11 | Three bookings incl. cancel and reschedule | ✅ automated |
| 12 | An ombuds cannot view another's records | 🟡 enforced by design; add an explicit test |
| 13 | Director cannot view conversation content | ✅ no such view; add an explicit test |

### Part 6.3: handover
README and handover guide for a volunteer developer: ❌ (current README describes the old prototype). Recurring-process documentation, credential transfer checklist: ❌.

## 3. Effort estimate

Units are **working days for one experienced developer** (my own pace is faster on code, slower where you must supply content or decisions). Accuracy is roughly ±40%. Assumes decision 1 = option C.

| # | Workstream | Days | Depends on |
|---|---|---|---|
| 1 | Optional visitor contact + emails (SES, 3 templates, plain subject, 30-day contact purge, bounce-safe) | 5 to 7 | Decision 1; SES set-up by you |
| 2 | Full localisation: externalise ~all strings, five locales + URL paths, fonts, expansion, localised dates, consent-copy release gate, Russian walkthrough | 9 to 13 | Translations from your language owners |
| 3 | ~~No-JavaScript booking path~~ **dropped by the user (not a launch requirement)**. Keep only: measure and tune the 3G load time on a real old Android, and keep the existing "this needs JavaScript" message | 1 to 2 | |
| 4 | Accessibility: automated scan in build, keyboard pass, screen-reader test, 200% zoom fixes | 3 to 5 | A person with a screen reader for the final pass |
| 5 | Live records: cases and conversations, closing form, mentor prompt, risk rule, wellbeing flag, "same visitor" linking | 8 to 11 | Taxonomy update (#9) |
| 6 | Live reports: capacity dashboard, funnel review, annual report with query-level suppression, safe report views, "cannot say" list | 7 to 10 | #5 |
| 7 | Roles: mentor and trainee tiers **built but optional** (off until the sponsor switches them on), mentee views, access matrix screen, quarterly access-review checklist, offboarding flow. Includes the shared "options" settings table and the Project Manager's Options tab that also holds the survey switch | 6 to 8 | |
| 8 | Onboarding additions: photograph upload, acknowledgements, mentor assignment, annual exclusion declaration. **Two-step sign-in = Google sign-in only (decided); no TOTP** | 3 to 5 | Google Cloud set-up by you |
| 9 | Taxonomy updates: 14 locations and 6 reporting regions, 9 categories with "Other", Child Protection resolution, data mapping | 1 to 2 | Confirm the three spec questions (duplicates, child protection, criminal activity) |
| 10 | Surveys per spec (end-of-call 4 fields, three-week 15 fields) | 2 to 3 | Decision 2; the exact 19 questions |
| 11 | "Assign me an ombuds" path | 1 to 2 | |
| 12 | Copy alignment with part 5, contact page addresses, auto-reply text | 2 to 3 | Final copy from the sponsor |
| 13 | Google Meet links and Google sign-in set up and tested end to end | 2 | Your Google Cloud steps |
| 14 | Hardening and operations: restore-tested backups, monitoring, a real domain, log hygiene, rate-limit review, penetration-style review | 3 to 5 | |
| 15 | Handover: README, codebase handover guide, process notes, credential checklist, the remaining acceptance tests | 3 to 4 | |
| | **Total** | **~56 to 84 days** | about 11 to 17 weeks for one developer; fewer calendar weeks if two people split #2/#3 from #5 to #8 |

**What I can realistically do per working session:** one to two workstreams of this table. So roughly **8 to 12 sessions**, with the human-dependent items (translations, SES, Google steps, screen-reader test, sponsor copy) running in parallel on your side.

### Suggested order (each step ships and is tested)
1. Decisions in section 1, plus the taxonomy update (#9). Quick, unblocks everything.
2. #5 live records, then #6 live reports. These are the core "records" half of the service.
3. #1 emails (if option B or C), #10 surveys, #11 assign-me.
4. #7 roles, #8 onboarding additions.
5. #3 no-JS and performance, #4 accessibility.
6. #2 localisation, started early for strings but finished last, once copy is frozen.
7. #12 copy, #13 Google, #14 hardening, #15 handover.

## 4. Questions for you
(The spec is final: the sponsor's call with the ombuds expert has happened and reconfirmed it, so nothing below waits on further spec changes.)
1. **Visitor identity (section 1): A, B or C?**
2. ~~Surveys~~ **Decided:** build both and make it a switch for the sponsor (see STATUS-AND-BACKLOG.md). Still needed: the spec's 19 questions.
3. **Taxonomy:** adopt the spec's 14 locations and 9 categories? Confirm the three points in spec 3.2.
4. ~~No-JavaScript~~ **Decided: not a launch requirement.** Acceptance test 4 (complete a booking with JavaScript off) is therefore waived by the user; the page shows a clear message instead.
5. ~~Mentor and trainee tiers~~ **Decided:** build them as an optional feature, switched off by default; the sponsor decides when to turn them on.
6. ~~Two-step sign-in~~ **Decided:** Google sign-in only; no TOTP for password users.
