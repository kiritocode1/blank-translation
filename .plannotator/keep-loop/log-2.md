# Keep-rule loop, round 2 log

Score is from `node benchmarks/src/replay.ts --with benchmarks/keep/set-1 --human 100 --details`
(run with `--data-cache /tmp/bt-data`, a fresh download of the same FLORES and DGT sample, so the
shared cache folder is never read; the baseline numbers are identical). "Caught" is wrong texts
sent to review out of 417, "flagged" is correct texts sent to review out of 1,524 (budget 76),
"human" is human translations with a `name-lost` issue out of 1,400.

| Round | Change | Caught | Flagged | Human | Decision |
| --- | --- | --- | --- | --- | --- |
| 0 | Starting rule: typed quotes and code shapes | 127 | 2 | 142 | |
| 1 | Idea 1, wider: keyboard symbols (`⌘⇧D`), a slash command at a word start (`/remind`), host with port (`localhost:5173`), a lone file extension (`.png`) | 173 | 2 | 142 | Kept. +46 catches, nothing new flagged. |
| 2 | Idea 1, stricter: an official document number such as `2007/98/EC` keeps only its numbers and slashes, since each language writes its own abbreviation (WE, EWG, CE) | 173 | 2 | 59 | Kept. 83 fewer human false alarms, no catch lost. |
| 3 | Idea 3: a quote right after an article, "as", "term", "word", "so-called" or ", or" is a mention or scare quote, so translatable | 173 | 2 | 18 | Kept. 41 fewer human false alarms (four FLORES sentences in ten languages and two DGT terms). Risk: `Type the word "yes"` is now let through; no development text has that shape. |
| 4 | Idea 2: after "run", "type" or "execute" at the start of a clause, two or more lowercase words up to the first function word are a command, matched with case | 238 | 2 | 18 | Kept. +65 catches (npm, git, docker, brew), nothing new flagged. Risk: "Run weekly reports" would be read as a command; no development text has that shape. |
| 5 | Idea 4: when the translation kept one lowercase source word as written, the run of lowercase words around it, between function words, must be kept whole | 249 | 49 | 108 | Dropped. French, Spanish and Polish share words with English ("simple", "situation", "total"), so ordinary phrases were dragged in. |
| 5b | Same, only in a translation mostly in a non-Latin script, and only a plain lowercase word of three letters or more can start it | 243 | 2 | 19 | Dropped. +5 catches (pip install), but one more human false alarm: a Korean news translation kept the Hindi words "chhappan bhog bhajan" in Latin letters. The brief does not allow a rise in human false alarms. |
| 6 | Fix: the command pattern used the `i` flag, under which `\p{Ll}` also matches capitals, so "Type Docker Compose" would have counted as a command | 238 | 2 | 18 | Kept as a correctness fix; no number changes. |
| 7 | A word in capitals after "type" at a clause start (`Type DELETE`), and the word after "starts with" or "begin with" (`begin with AKIA`) | 243 | 2 | 18 | Kept. +5 catches, nothing new flagged. The Korean misses of the same texts are the benchmark matcher rejecting a particle after the word. |
