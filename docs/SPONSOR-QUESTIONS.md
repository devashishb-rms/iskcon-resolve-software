# Open questions for the sponsors

Prepared 9 Dec 2026. Each question says why it matters and what we will do if the sponsors have no preference ("default"), so they can answer with a simple yes or a change. Grouped by how much they block.

## A. Blocks launch (we cannot finish without an answer)

| # | Question | Why it matters | Default if no preference |
|---|---|---|---|
| A1 | **What are the five values for "how did the matter end"** (`ended_as`)? The specification says "enum(5)" and never lists them. Is there a companion "Forms and reports" document (spec 6.4)? | The closing form cannot ask this question, and the annual report cannot show outcomes, until the five values exist. | The closing form stays without the question. |
| A2 | **Which survey runs at launch**: the ten-question Ombuds Services Survey, or the specification's two surveys (4 end-of-call and 15 three-week questions)? The drafted 19 questions are approved on our side; do they match the sponsors' own form? | Both are built and switchable by the Administrator (Admin > Options). The sponsors choose, and confirm the wording. | The ten-question survey stays active. |
| A3 | **The domain and the two mailboxes.** The specification uses `iskconresolve.org`, `schedule@` and `concerns@`. Who owns the domain and the Google Workspace? Who reads each mailbox, and what are the auto-reply texts (spec 5.5)? Which address should emails to visitors come from? | Today the site runs on a temporary address (`13-211-69-125.sslip.io`) and sends mail from a personal Gmail account. There are no inboxes to show on the Contact page, and email authentication cannot be set up without the domain. | Keep the temporary address and the in-app "I can't find a time" route; no mailbox addresses shown. |
| A4 | **Legal text.** The draft Privacy Policy and Terms of Service need: the legal entity and address, a privacy contact, the minimum age, retention periods for the anonymised records (cases, surveys, counters), governing law and courts, the liability wording, and any disclosures the law requires. Who reviews them? | These pages are live as drafts with bracketed gaps. They should not be treated as final until a lawyer has read them. | Pages stay marked "Draft for review". |
| A5 | **Who are the real ombuds, and when do we launch?** Twelve sample profiles are still live and bookable. | Visitors can book people who do not exist, so the sample profiles must be removed before the link is shared. | Samples stay until told otherwise. |

### A1 in detail: the five "how did the matter end" values (`ended_as`)

**What the specification says.** One line in the data tables: `handled_as / ended_as`, `enum(7) / enum(5)`, filled in on the closing form. It never lists the five values. Elsewhere it says (a) the annual report **can never say "whether a matter was resolved"**, and (b) when the booking email is deleted, "only two categories survive: why they could not book, and how it was resolved".
**What the build does.** The closing form is live. When five values are supplied it shows them as a single choice and requires one before a matter can close; the annual report counts them under the "nothing below five" rule. Today the list is empty, so the question is not asked and `ended_as` is blank on every closed case.

**Questions for the sponsors**

1. **What are the five values?** Please give the exact wording of each, in the order to show them. (A short id for each is added by us.)
2. **Do they describe how the conversations ended, or whether the problem was resolved?** The report must never claim a matter was resolved, so the values should describe the *route taken at the close* ("visitor decided to…", "referred to…", "no further contact"), not the success of it. Is that the intent? If the sponsors do mean outcomes, how do they square that with the report's own "can never say" list?
3. **Is there a value for "we do not know"?** Most matters end without the ombuds learning what happened (the visitor simply does not return). Must one of the five be "unknown / no further contact", or should the ombuds be allowed to leave it blank?
4. **Single choice or several?** `enum(5)` suggests exactly one. Please confirm.
5. **Required or optional?** If required, an ombuds cannot close a matter without choosing one. If optional, some cases will be blank. Which?
6. **How does it differ from "how the case was handled"** (`handled_as`: listening, information, coaching, shuttle diplomacy, facilitated dialogue, referral, formal process, referred to the Child Protection Office)? Should "referred" or "formal process" also appear as an ending, or must the five avoid repeating those?
7. **Does it appear in the annual report, and next to what?** Alone, or cross-tabulated with category, region or handled-as? Any cross-tab below five cases is withheld.
8. **The specification's table says `handled_as` has seven values but lists eight** (the eighth is the Child Protection Office referral added in the VV edits). Please confirm eight is right, and that `ended_as` is still five after the VV edits.
9. **Translations.** The five labels need Hindi, Bengali, Spanish and Russian versions approved by each language owner. Who supplies them?
10. **Cases already closed.** Matters closed before the values exist have no value. Is blank acceptable, or should we ask ombuds to go back and fill them in?

**A starting list for the sponsors to react to** (ours, not from the specification; please edit freely):
1. The visitor left with a clearer view of their options and no further step planned
2. The visitor decided to approach the other person or people directly
3. The visitor decided to pursue a formal process
4. The visitor was pointed to help outside ISKCON
5. No further contact (outcome unknown)

## B. Needs a sponsor decision (we have a working default)

| # | Question | Default |
|---|---|---|
| B1 | **Trainee and Mentor tiers: on or off at launch?** Both are built, optional, and off. | Off. |
| B2 | **Approve before publishing, or publish first?** When an ombuds writes or changes a profile, does the Administrator approve it before visitors see it? | Approve first. |
| B3 | **How long are legal names kept?** They are visible only to the Administrator. | Until the person leaves, then deleted. |
| B4 | **Locations: the specification says fourteen but lists thirteen.** Which one is missing? | The thirteen listed. |
| B5 | **Does the ombuds also need the video link by email or calendar invite?** The sponsor summary says the site sends Meet links to both people. Today the visitor gets it on their ticket (and by email if they gave an address), and the ombuds sees it in their workspace, with no email or calendar invite. | Workspace view only. |
| B6 | **Second step for administrator sign-in.** Today it exists only with Google sign-in. Passwords have no second step. Should the Administrator and Director be required to use Google sign-in (with their own 2-step verification)? | Recommended: yes, required for those two roles. |
| B7 | **Who may see the capacity dashboard?** The specification says the Director and mentors. The mentor view is not built. | Director and Administrator only. |
| B8 | **Where the data lives.** Hosting is in Sydney, Australia, for visitors worldwide. Is that acceptable to the GBC and to the data-protection rules of the main visitor regions? | Sydney. |
| B9 | **Waiver of "works without JavaScript"** (acceptance test 4). The owner waived it. Do the sponsors accept that? | Waived, and recorded. |
| B10 | **Web server log.** The server's own log keeps visitors' IP addresses for about ten days (security and fault-finding), and the privacy page says so. Do the sponsors accept that, given the confidentiality promise? | Kept ten days, disclosed. |

## C. Needs sign-off on wording

| # | Item |
|---|---|
| C1 | **Home page wording differs from specification Part 5.** The heading is now "Somewhere to share and understand." and the text says "confidentially". The sponsors own the approved copy. |
| C2 | **Serve as Ombuds.** The specification has no recruitment copy, so we wrote the journey, the "what it asks of you" text and the Offer to serve form. Please approve or edit. |
| C3 | **Part 5 line-by-line.** The English text was adapted to the anonymous model. A full comparison against Part 5 has not been done; who signs it off? |
| C4 | **Urgent help, Stories (four composites) and the page for the other party.** Please confirm the contact details and wording are current. |
| C5 | **The child-protection exception.** Confirm the exact wording and the route to the ISKCON Child Protection Office. |

## D. People and process

| # | Question |
|---|---|
| D1 | **Who are the Administrator(s), the Director, and the concerns@ holder?** The anonymous concerns form says the message "reaches one named person who is not your ombuds's mentor and does not report to our director"; who is that person? |
| D2 | **Language owners.** One named person for each of English, Hindi, Bengali, Spanish and Russian, who reads the text "as a devotee would". Who provides and approves the human translations of the confidentiality text, and by when? |
| D3 | **Which languages do ombuds work in?** Visitors can choose five interface languages, but ombuds may list eight (adding Portuguese, Tamil, Gujarati). Is that the intended list? |
| D4 | **Named successor and operating budget.** Who runs the monthly routine and holds the credentials (server, AWS, Google, domain, code, encryption key)? Who pays for hosting and the domain? |
| D5 | **Independent security review.** Is there a budget and a date for it? One is advised before launch. |
| D6 | **Reporting.** What format and timing does the GBC expect for the annual report? Is "nothing below five" the right threshold? |

## E. Where the specification has not been met yet (for awareness)

Five languages (only about 34 strings are in the translation files), the manual screen-reader pass, a speed test on a real old Android phone over 3G, the Director's yearly conflict cross-check view, and the Russian walkthrough. See `docs/GAP-ANALYSIS.md`.
