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
