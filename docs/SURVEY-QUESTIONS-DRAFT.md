# The 19 survey questions: a draft for the sponsor to approve

**Status: DRAFT. Not active, not on the live site.** The specification fixes the *sizes* of the two surveys (4 questions after the call, 15 three weeks later, plus one optional comment) and what they must feed. It never lists the questions, and the companion document that would ("Forms and reports") was not among the files provided. So this draft was **derived**, not copied. Please read it as a proposal.

## What was searched, and what was found
| Source | What it gave |
|---|---|
| Build specification (the DOCX) | The sizes (3.1: `survey_endofcall` 4 fields, `survey_threeweek` 15 fields plus an optional comment); what the surveys feed: the capacity dashboard ("anonymity uptake, immediate feedback, call quality", 3.5), the annual report ("confidentiality confidence", "outcomes from the anonymous survey, percentages only", "trust measured by spread", 3.5), the connection check (4.7), the two-doors decision (1.9); the limits (no free text except one comment, nothing that links to a booking, timestamps to the week) |
| v1 design document | Names the two tables (`surveyEnd`, `surveyThree`) with "fixed answers"; no question text |
| v2 design document | The **Ombuds Services Survey**: 10 questions "from your Google Form" (9 fixed questions and one optional comment). Reused here, unchanged, as questions 1 to 9 of the three-week survey |
| Data-collection document, NASA tracker | Case-record fields only. No survey, and no list of the five "how it ended" choices |
| A Google Form link | **None found** in any project file |

## The limits the questions must respect (from the spec)
- Fixed choices only. The one free-text box is the optional comment at the end of the three-week survey, added automatically.
- Nothing that could identify a person, a community, a temple or a booking.
- **Nothing about a named ombuds**: the annual report "can never say" feedback on a named ombuds.
- **Nothing that claims a matter was "resolved"**: the report can never say that either. Questions ask about the visitor's own experience and next step.
- Nothing about what the matter was about (the whole service is built so that is never asked).
- Short: the after-call survey is "about thirty seconds".

## After the call (4 questions)
**E1. How did the video call work for you?**  
*Choices:* No problems · Small problems, but we managed · It did not work well  
*Source:* Spec 3.5, capacity dashboard: "call quality"  
*Why:* Tells the Director whether the video link is a problem, without asking the ombuds to report on themselves.

**E2. I felt comfortable talking, and I was treated with respect.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* Spec 3.5, capacity dashboard: "immediate feedback"; wording from the Ombuds Services Survey (question 3)  
*Why:* The one thing to know straight after the call.

**E3. At the start, your ombuds explained how the conversation works and what they can and cannot do.**  
*Choices:* Yes · Partly · No  
*Source:* Spec 3.1, conversations table: terms_stated_early (the ombuds' own answer to the same thing)  
*Why:* Lets the organisation compare the ombuds' report with the visitor's experience, with no names attached.

**E4. How did you book?**  
*Choices:* With my own name and email · With a name or an email address I made up for this · Without giving a name or an email address · I would rather not say  
*Source:* Spec 3.5, capacity dashboard: "anonymity uptake"; spec 4.4  
*Why:* Measures how many people use the anonymity options without storing anyone's name.

## Three weeks later (15 questions, then one optional comment)
**T1. I received an appointment with the Ombuds in a timely manner**  
*Choices:* Yes · No  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 1, unchanged  
*Why:* Timeliness of the first appointment.

**T2. I trust the Ombuds to maintain confidentiality.**  
*Choices:* Yes · No  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 2, unchanged  
*Why:* "Confidentiality confidence" for the annual report (spec 3.5).

**T3. I felt comfortable discussing my issue with the Ombuds and was treated with respect.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 3, unchanged  
*Why:* Respect and comfort.

**T4. The Ombuds carefully listened to and understood my concerns.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 4, unchanged  
*Why:* Being heard.

**T5. I would come back to the Ombuds and/or refer others for assistance.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 5, unchanged  
*Why:* Trust, and whether people would refer others.

**T6. Because of my interactions with the Ombuds, I developed skills and/or learned approaches that might help me resolve future concerns.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 6, unchanged  
*Why:* Learning for the future.

**T7. I was better able to manage my concern following the discussion with the Ombuds.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 7, unchanged  
*Why:* Effect on the person's own ability to cope (not whether anything was "resolved", which the report can never say).

**T8. The Ombuds helped me clearly identify and evaluate options to address my concerns.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 8, unchanged  
*Why:* Whether the conversation made options clearer.

**T9. If you had not used the Ombuds Program for your concern, what other action would you have taken?**  
*Choices:* Not have done anything / continue to struggle · Dealt with it on my own · Filed a complaint or formal grievance · Change position within our organization · Find another job · Other  
*Source:* The Ombuds Services Survey (the Google Form this project's first versions were built from), question 9, unchanged  
*Why:* What would have happened without the service.

**T10. Since the conversation, I have taken a next step, or decided on one.**  
*Choices:* Yes, I have taken a step · I have decided on one but have not taken it yet · I am still thinking · No  
*Source:* Spec 3.5, annual report: "outcomes from the anonymous survey"; spec 5.2 ("most people leave with a clearer sense of their options and take a few weeks to think")  
*Why:* Asks about the visitor's next step, never whether the matter was resolved.

**T11. Which of these is closest to the route you are taking or considering?**  
*Choices:* Time to think · Raising it myself · Mediation · Arbitration · Something outside ISKCON · Pastoral support · None of these yet  
*Source:* Spec 3.1, conversations table: pointed_toward (same six routes)  
*Why:* Compares where the conversation pointed with where people actually go, in aggregate.

**T12. It was easy to find and book a conversation.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* Spec 3.5, funnel review  
*Why:* Complements the funnel counters with the visitor's own view.

**T13. The way I was helped to choose my ombuds worked well for me.**  
*Choices:* Strongly disagree · Disagree · Neutral · Agree · Strongly agree  
*Source:* Spec 1.9 ("the two-doors decision") and 5.3  
*Why:* Feeds the six-month decision on whether the guided questions earn their place.

**T14. Did you know your ombuds, or have any connection with them?**  
*Choices:* No connection · Some connection · I would rather not say  
*Source:* Spec 4.7: the visitor's connection check is the third layer of conflict-of-interest protection  
*Why:* Shows how well the connection check at booking works.

**T15. Have you recommended this service to anyone since?**  
*Choices:* Yes, to one person · Yes, to more than one person · Not yet, but I would · No  
*Source:* Spec 3.5, annual report: "trust measured by spread: how many different people referred"  
*Why:* Counts referrals without asking anything that could identify a community.

*Then, automatically:* "Please consider adding some additional feedback or comments. Often, this is where we learn the most from our Visitors." (optional, kept until the annual review, then deleted).

## What I deliberately did **not** ask
Which ombuds; whether the matter was resolved; what it was about; the visitor's region, age or gender (small numbers can identify someone, spec 4.5); anything about the other party.

## Points for the sponsor to decide
1. **Wording.** Every question is a proposal. The nine Google Form questions are the organisation's own words; the other ten are mine.
2. **Four or three?** The spec's tables say 4 fields after the call, but its morning-after email says "three quick questions". This draft has 4, and the email text I wrote says "a few quick questions" so it is true either way.
3. **Translation.** All questions need human translation into the four other languages, like the other published wording.
4. **Do you want the nine Google Form questions repeated in the three-week survey?** They are the part with a track record, and they give year-on-year comparability. If the sponsor prefers entirely new questions, replace `t1` to `t9`.

## Not found at all: the five "how it ended" choices
The spec names the field (`ended_as`, five values) and the closing form is ready for it, but no document lists the five choices. They cannot be responsibly derived from the sources. This one needs the sponsor.

## To use this draft
1. The sponsor reviews and edits the wording (the draft file is `server/forms.draft.json`; each question has `source` and `why` notes that the server ignores).
2. Copy the `endofcall` and `threeweek` lists into `server/forms.json`.
3. `npm run check-forms`, then deploy. The "Specification surveys" option in **Admin > Options** becomes selectable; the Project Manager switches it on when ready.
