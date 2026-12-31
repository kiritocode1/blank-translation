# Keep-rule loop log

Score is from `node benchmarks/src/replay.ts --details`. "Caught" is accepted-but-wrong texts sent to
review, out of 148. "Flagged" is correct texts sent to review, out of 650; the budget is 32 (5%).

| Round | Change | Caught | Flagged | Decision |
| --- | --- | --- | --- | --- |
| 0 | Empty rule (baseline) | 0 | 0 | |
| 1 | Idea 1: keep quoted text and tokens with code shape (`.` `_` `@` `/` `+` inside, a digit, or a small letter before a capital) | 55 | 2 | Kept. Flags `iOS` (Hindi wrote it in Devanagari) and `Ctrl+K` (German writes `Strg+K`). |
| 2 | Idea 2, raw: add runs of capitalised words that do not start a sentence | 104 | 187 | Dropped, over budget. Flags Agreement, Terms, VAT, Germany, and "He"/"They" because plural cases are joined without a full stop. Used as the base for rounds 3 to 5. |
| 3 | Break runs at anything but one space; skip one-letter words and English function words (pronouns etc.) | 104 | 157 | Dropped, over budget. Removes "He", "They", "C" (from 21°C), and joined runs like "Berlin Germany". |
| 4 | Skip all-caps acronyms and words with digits in runs; a run after a determiner, possessive or "of" is a title | 84 | 42 | Dropped, over budget. Removes Agreement, Terms, Privacy Policy, VAT, GDPR, Local Court. Lost 20 catches that only came from translated titles by chance. |
| 5 | Idea 3: drop runs that are a country, capital or large city (new `places.ts`, general list) | 84 | 18 | Kept. Beats round 1 (55 / 2). Left: "Article" (15), iOS, Android, Electronics, Ctrl. |
| 6 | Idea 5, command half: a lowercase word with no vowel (a tool name like `npm`) plus the lowercase word after it is kept as one command | 99 | 27 | Changed in round 7 before deciding: it also caught the ordinal endings "st nd rd th" of a plural (9 texts). |
| 7 | Same, but the tool name needs three letters or more | 99 | 18 | Kept. +15 catches (`npm install`), no new false alarm. |
| 8 | Idea 4, matching half: a kept word must not be glued to more letters ("Linear" is not in "Lineare"), except in Korean, Chinese, Japanese and Thai, which attach particles | 101 | 19 | Kept. +2 catches. New false alarm: Polish "Androida", a declension the benchmark's own matcher also rejects. |
| 9 | A sentence-start word followed by ", " and a name is the first item of a list of names ("Notion, Slack and Linear") | 105 | 19 | Kept. +4 catches, no new false alarm. |
| 10 | Probe: in matching, treat Korean like a spaced script, as the benchmark's matcher does | 108 | 20 | Dropped despite passing the score test. It only matches a benchmark quirk: correct Korean attaches a particle to a name ("docs.acme.dev에"), so human Korean translations would be flagged. |
| 11 | Code shape also covers a version number with two dots or more (`2.4.1`) | 106 | 19 | Kept. +1 catch (Russian "2-0"). |
| 12 | Deletion pass, one part at a time (see the table below) | 106 | 19 | Removed the "no digits in a name" clause: no change without it. Every other part lowers catches or raises false alarms when removed, except the colon as a sentence end (kept on purpose, see below). |
| 13 | Drop "of" from the title words | 110 | 32 | Dropped. The 4 new catches come from flagging "Service" in "Terms of Service", a title a translator should translate; those texts are wrong for a legal term. 32 is also the edge of the budget. |

Deletion pass, round 12. Each line removes one part from the round 11 rule.

| Part removed | Caught | Flagged |
| --- | --- | --- |
| Quoted text | 104 | 19 |
| All of the code shape | 77 | 19 |
| Code shape: a digit | 104 | 19 |
| Code shape: small letter before a capital | 104 | 19 |
| Code shape: marks `. _ @ / +` | 92 | 19 |
| Code shape: version number | 105 | 19 |
| Capitalised names | 72 | 2 |
| Commands | 90 | 19 |
| Commands: the argument word | 93 | 19 |
| First item of a list of names | 102 | 19 |
| Title words before a name | 115 | 109 |
| Place list | 106 | 43 |
| Function words | 106 | 36 |
| No digits in a name | 106 | 19 (removed) |
| Acronyms skipped | 110 | 37 |
| Edge matching | 105 | 18 |
| Colon ends a sentence | 106 | 19 |

The colon stays although removing it changes nothing here. Interface text often has a label before a
colon ("Tip: Press Ctrl+K"), and without it the word after the colon counts as inside a sentence,
which would flag "Press". This is a false alarm the development set has no example of.
| 14 | One capitalised word followed by a number is a numbered part ("Article 6"), so translatable | 103 | 4 | Dropped: catches fall by 3, because "Friedrichstraße 123" has the same shape. |
| 15 | Idea 4: compare with case and accents folded | 106 | 17 | Dropped. The 2 fewer alarms are French "l'article" in lowercase. Case folding also accepts a brand turned into a common word (French "notion" for Notion), the very error the rule is for, so the gain would not hold. |
| 16 | Compare with accents folded only | 106 | 19 | Dropped: no change. |
| 17 | Probe for human translations: in a non-Latin target with no Latin text left, do not flag a lost capitalised name (a news translation transliterates person names) | 84 | 18 | Dropped: 22 fewer catches. The risk it addresses stays open, see below. |

Stopped after round 17: rounds 13 to 17 brought no gain, which is the early stop of the brief.

Open risk. Human translations into Russian, Arabic, Hindi, Chinese, Japanese and Korean write person
and place names in their own script ("Меркель"). The rule keeps any capitalised name inside a sentence
that is not on the place list, so news sentences with person names will be flagged in those
languages. The development set has no such text, so this was not measured.


## After the loop: tests showed false alarms the replay had no example of

| Round | Change | Caught | Flagged | Decision |
| --- | --- | --- | --- | --- |
| 18 | Remove links and email addresses from both texts before looking for kept words. The code shape took `acme.example/articles/481302` out of a localized link, which the link check already sends to review. | 106 | 19 | Kept. Fixes one existing test. |
| 19 | Wiring, approved by the plan owner: `checkTranslation` now calls `checkKept` once per plural or select case pair (the pairs `checkMeaning` gets, with the case added to the detail), and passes `input.sourceLocale ?? 'en'`. Names and commands run only for an English source; quotes and code shapes for any. | before 106 / 19, after 106 / 19 | | Kept. Five existing tests failed before it: the first word of a second select case ("Use", "See", "Open") read as a name inside a sentence, and a German source had every noun flagged. All pass after it. |
| 20 | Deletion check after round 19: function words in the name test | 106 | 19 | Removed from the name test: no change, because pronouns at a case join ("He", "They") no longer occur. Kept in the command test, where removing them gives 21 false alarms. |

Average time: 0.015 ms per text over the 1,024 saved answers, 20 passes, after round 20.
