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
