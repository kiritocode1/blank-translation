# Keep-rule loop, round 3 log

Score is from `node benchmarks/src/replay.ts --with benchmarks/keep/set-1 --with benchmarks/keep/set-2
--human 100 --details`, run through `.plannotator/keep-loop/score-3.ts`, which also lists the texts
that changed against the last kept run. The replay now scores every saved translation, so "flagged"
includes flags from older checks (116 of the 134 at the start). Only the change between rounds is the
keep rule's. "Caught" is wrong texts sent to review out of 883, "flagged" is correct texts sent to
review out of 2,675, "human" is human translations with a `name-lost` issue out of 1,400 (the shared
FLORES and DGT cache, `~/Library/Caches/blank-translation/bench`).

| Round | Change | Caught | Flagged | Human | Decision |
| --- | --- | --- | --- | --- | --- |
| 0 | Round 2's rule, scored with the fixed replay over three sets | 597 | 134 | 8 | |
| 1 | Idea 1: a verb of writing before a quote ("wrote", "writes", "written", "published") makes it the title of a work, which is translated | 597 | 118 | 8 | Kept. 16 fewer correct texts flagged (`wrote "Why Small Shops Win"`, every answer), no catch lost. |
| 2 | Idea 2a: a long option (`--release`) with the lowercase words right before it, up to the last function word, is a command (`with cargo build --release`) | 613 | 118 | 8 | Kept. +16 catches, nothing new flagged. |
| 3 | Idea 2b: a text that starts with two or more lowercase words, none a function word, then a verb ending in "s", starts with a command (`terraform plan shows`) | 629 | 118 | 8 | Kept. +16 catches, nothing new flagged. The rule keeps no word in any of the 65 human sources that start in lowercase (DGT fragments such as "in the adaptation text", lowercase FLORES). |
| 4 | Idea 2c: two or more lowercase words after a colon that end the text with no full stop, none a function word, are a command (`Start the local server: yarn dev`); the clause before the colon needs three words or more | 644 | 118 | 8 | Kept. +15 catches, nothing new flagged. Without the three-word clause the numbers are the same, but it keeps the value of a label (`Sort by: newest first`); no development text has that shape, so the limit is there on purpose. Risk: it fires on one development text only. |
| 5 | Idea 3a: one capital and two capitalised parts or more joined by hyphens is a header name (`X-Request-Id`); two parts ("T-Shirt", "X-Ray") are not | 657 | 118 | 8 | Kept. +13 catches (the translations wrote `X-Request-ID`), nothing new flagged. |
| 6 | Idea 3b: a capitalised word of three letters after "press" is a key name (`Press Esc`) | 661 | 118 | 8 | Dropped on generality. +4 catches, nothing flagged in the data, but three-letter button names have the same shape ("Press Yes", "Press Add", "Press Pay") and are translated, and keyboards label keys by language (French "Échap"; the German "Strg" for Ctrl already makes the development text `Ctrl+K` a false alarm). A list holding only "Esc" would be a word list from the suite. |
| 7 | Idea 4: three or more lowercase words after "with" or "using" that run to a comma or the end, none a function word, are a command (`with pip install tallyhq,`) | 671 | 118 | 19 | Dropped. +14 catches, but 11 more human false alarms: "using red cabbage juice" (FLORES) and "with self-contained electric motor" (DGT) have the same shape. |
| 8 | A Windows path with a drive letter (`C:\ProgramData\Tidewell\logs`) is one shape; the token grammar split it at each backslash | 659 | 118 | 8 | Kept. +2 catches (translations that cut the path short), nothing new flagged. Measured against round 5, since rounds 6 and 7 were dropped. |
| 9 | Matching checks the start of a word again, so `rk_test_` is not found inside `erk_test_` (round 2 removed this check when it changed no number) | 660 | 118 | 8 | Kept. +1 catch, nothing new flagged. |
| 10 | A handle or hashtag keeps its mark (`@harborline_ops`, `#DeskTour`); before, only the name after the mark was kept, so `#harborline_ops` passed | 661 | 118 | 8 | Kept. +1 catch, nothing new flagged; no human source has a handle or hashtag. |
| 11 | Deletion pass (table below). Removed: `@` as a mark inside a code token, which the handle shape of round 10 now covers | 661 | 118 | 8 | Kept: same numbers and the same kept words on every development and human source. |

Deletion pass, round 11. Each line removes one part from the round 10 rule. Total caught out of 883,
flagged out of 2,675, human out of 1,400; round 10 is 661, 118, 8.

| Part removed | Caught | Flagged | Human | Outcome |
| --- | --- | --- | --- | --- |
| Quotes | 577 | 118 | 4 | stays |
| Typed quote: ends in punctuation | 661 | 135 | 38 | stays |
| Mention: articles / "as" / "term, word, so-called" | 661 | 118 | 28 / 18 / 12 | each stays |
| Mention: "headed, labelled, marked, titled" / "read" / ", or" | 661 | 118 | 9 / 10 / 17 | each stays |
| Mention: verbs of writing | 661 | 134 | 8 | stays |
| Code: version number | 660 | 118 | 8 | stays |
| Code: date exception / slash words and units exception | 661 | 118 | 10 / 11 | each stays |
| Code: marks `_ / +` | 627 | 117 | 8 | stays |
| Code: mark `@` | 661 | 118 | 8 | removed, with `@` in the token grammar |
| Code: dotted name / its parts of two characters | 650 / 661 | 118 / 183 | 8 / 22 | each stays |
| Code: small letter before a capital / three letters for it | 618 / 661 | 117 / 118 | 7 / 10 | each stays |
| Code: capitals, hyphen, digits / header name | 657 / 648 | 118 | 8 | each stays |
| Code: letters and digits mixed / decade or unit exception | 637 / 661 | 118 / 141 | 7 / 20 | each stays |
| Document number keeps only numbers | 661 | 118 | 91 | stays |
| Camel name: next word / words before | 656 / 660 | 118 | 8 | each stays |
| Shapes: keys / slash command / port / extension / Windows path / handle | 644 / 635 / 649 / 655 / 659 / 660 | 118 | 8 | each stays |
| Commands after "run" or "type" / the verb "type" | 562 / 644 | 118 | 8 | each stays |
| Command after "run": two words or more | 661 | 118 | 8 | stays on purpose: "Run reports weekly" would keep "reports" |
| Long option / the words before it | 645 / 658 | 118 | 8 | each stays |
| Command after a colon | 646 | 118 | 8 | stays |
| Colon: three words before | 661 | 118 | 8 | stays on purpose (round 4) |
| Command that starts the text | 645 | 118 | 8 | stays |
| Typed word: capitals after "type" / "starts with" | 658 / 659 | 118 | 8 | each stays |
| Links and emails removed first | 661 | 118 | 8 | stays: two link tests fail without it (round 2) |
| NFC normalization | 661 | 118 | 8 | stays on purpose (round 2) |
| Matching: start edge / end edge | 660 / 657 | 118 | 8 | each stays |
| Matching: particles glued in Korean, Chinese, Japanese, Thai | 691 | 178 | 8 | stays |
| 12 | Cleanup: a code token right after `@` or `#` is skipped, since the handle shape keeps it with its mark; a dropped handle gave two issues (`harborline_ops` and `@harborline_ops`) | 661 | 118 | 8 | Kept: same numbers, one issue per handle. |
| 13 | Speed: the long-option pattern runs only on a text with `--`, and the colon pattern only on a text with a colon | 661 | 118 | 8 | Kept: same numbers. Over the 3,558 saved answers of the three sets, 20 passes (`time-3.ts`), the rule took 0.017 to 0.023 ms per text before this change and 0.013 ms after, the same as round 2's rule on the same answers (0.012 to 0.014 ms). |
