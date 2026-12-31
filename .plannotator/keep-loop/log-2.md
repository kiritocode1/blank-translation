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
| 8 | Deletion pass (table below). Removed: the four-word limit on a typed quote, "then"/"and" as a clause start for commands and typed words, the verb "execute", the lookbehind before a lone file extension, and the start-edge test in matching | 243 | 2 | 18 | Kept: same numbers, simpler rule, all 514 package tests pass. |

Deletion pass, round 8. Each line removes one part from the round 7 rule.

| Part removed | Caught | Flagged | Human | Outcome |
| --- | --- | --- | --- | --- |
| Quotes | 210 | 2 | 11 | stays |
| Typed quote: four-word limit | 243 | 2 | 18 | removed |
| Typed quote: ends in punctuation | 243 | 2 | 18 | stays: with the limit gone it is the only test, and removing both gives human 48 |
| Mention words before a quote | 243 | 2 | 59 | stays |
| Mention: "as" / "term, word, so-called" / ", or" / articles | 243 | 2 | 28 / 20 / 27 / 38 | each stays |
| Code: version number | 242 | 2 | 16 | stays (see round 9) |
| Code: marks `_ @ / +` | 226 | 1 | 16 | stays |
| Code: dotted name | 228 | 2 | 18 | stays |
| Code: small letter before a capital | 225 | 1 | 15 | stays |
| Code: letters and digits mixed | 234 | 2 | 17 | stays |
| Code: decade or unit exception | 243 | 2 | 30 | stays |
| Document number keeps only numbers | 243 | 2 | 101 | stays |
| Shapes: keys / slash command / port / extension | 226 / 228 / 231 / 241 | 2 | 18 | each stays |
| Commands | 178 | 2 | 18 | stays |
| Command: verb "type" | 226 | 2 | 18 | stays |
| Command: verb "execute" | 243 | 2 | 18 | removed |
| Command and typed word: "then"/"and" start a clause | 243 | 2 | 18 | removed |
| Command: must start a clause | 243 | 2 | 18 | stays on purpose: without it, "You can run multiple projects" reads "multiple projects" as a command |
| Typed word: capitals after "type" / "starts with" | 240 / 241 | 2 | 18 | each stays |
| Typed word: no article after "starts with" | 243 | 2 | 18 | stays on purpose: "must start with a letter" would keep "a" |
| Slash command: not after a letter | 243 | 2 | 18 | stays on purpose: "read/write access" would keep "/write" |
| Extension: not after a letter or dot | 243 | 2 | 18 | removed |
| Links and emails removed first | 243 | 2 | 18 | stays: two existing link tests fail without it |
| Variable marks removed | 243 | 2 | 18 | removed after the pass: the first test run was wrong (links were also removed then); alone, all tests pass, and the mark already keeps the words on its two sides apart |
| NFC normalization | 243 | 2 | 18 | stays on purpose: all tests pass without it, but a name pasted with decomposed accents would no longer match |
| Matching: start edge | 243 | 2 | 18 | removed |
| Matching: end edge | 239 | 2 | 18 | stays |
| Matching: particles glued in Korean, Chinese, Japanese, Thai | 260 | 29 | 20 | stays |
| Dotted name: parts of two characters | 243 | 2 | 31 | stays |
| 9 | A dotted date with a four-digit year (`18.12.2003`) is not a version number | 243 | 2 | 16 | Kept. 2 fewer human false alarms (German DGT writes "18. Dezember 2003"), no catch lost. |
| 10 | Plain words joined by a slash (`and/or`, `km/h`) are not code | 243 | 2 | 14 | Kept. 2 fewer human false alarms, no catch lost. |
| 11 | A small letter before a capital counts as code only from three letters, so a unit such as `pH` or `kW` is not | 243 | 2 | 12 | Kept. 2 fewer human false alarms, no catch lost. |
| 12 | Capitals, a hyphen and three digits or more (`A-48213`) are an ID | 244 | 2 | 12 | Kept. +1 catch. Three digits so that "COVID-19" or "F-16" in news is not read as an ID. |
| 13 | A capitalised word with letters English does not use (`Friedrichstraße`) is a foreign proper name | 246 | 2 | 12 | Dropped on generality: +2 catches from one address text, but accented place names in English text ("Zürich", "Montréal") are rewritten by translators, so it would flag correct translations of unseen texts. |
| 14 | Idea 5, a brand guess: a capitalised first word before a verb ending in "s" ("Stripe processes"), only for Latin-script targets | 248 | 52 | 54 | Dropped. An imperative and a plural noun look the same ("Send returns", "Payment terms"), and news sentences start with names and adjectives ("Israel", "Domestic"). |
| 15 | A quote after "headed", "labelled", "marked" or "titled" names an interface label, which must match the translated interface | 244 | 2 | 11 | Kept. 1 fewer human false alarm (`the column headed "reserved for the administration"`), no catch lost. |
| 16 | A unit with a slash and an optional power (`g/m2`, `m/s2`) is not code | 244 | 2 | 10 | Kept. 1 fewer human false alarm, no catch lost. |
| 17 | "read" before a quote names displayed text too (`shall read "..."`, `Read "Getting started" first`) | 244 | 2 | 8 | Kept. 2 fewer human false alarms, no catch lost. |
| 18 | A capitalised word right after a name with a small letter before a capital belongs to it (`iCloud Drive`, `GitHub Actions`) | 249 | 2 | 8 | Kept. +5 catches (the translations kept "iCloud" and translated "Drive"), nothing new flagged. |
| 19 | Capitalised words right before such a name, inside a sentence, belong to it too (`to Acme Logistics GmbH`); a sentence-start verb ("Open WhatsApp") does not | 250 | 2 | 8 | Kept. +1 catch (Japanese transliterated "Acme Logistics"), nothing new flagged. |
| 20 | Fix found by a new focused test: a command word may not end in a full stop, so "run docker compose up again." stops at "again" instead of keeping "up again." | 250 | 2 | 8 | Kept as a correctness fix; same numbers. Before it, a correct translation of such a sentence would have been flagged; the development set hid this because every saved answer for that text was wrong. |

## End of round 2

Stopped after round 20: the misses left are brands written as plain words, `pip install` after
"with", legal terms and Korean particles, and no general rule for them held on both sets and the
human texts (rounds 5b, 13, 14).

| | Start | End |
| --- | --- | --- |
| Wrong texts caught, both sets | 127 of 417 | 250 of 417 |
| Development set (`benchmarks/results`) | 55 of 148, 2 of 650 flagged | 73 of 148, 2 of 650 flagged |
| `benchmarks/keep/set-1` | 72 of 269, 0 of 874 flagged | 177 of 269, 0 of 874 flagged |
| Correct texts flagged, both sets | 2 of 1,524 | 2 of 1,524 |
| Human translations flagged | 142 of 1,400 | 8 of 1,400 |

21 rounds (counting 5b), 17 kept: 13 gains, the round 8 deletion pass and its follow-up, and two
correctness fixes (rounds 6 and 20). Average time: 0.024 ms per text over the 1,941 accepted answers
of both sets, 20 passes (`.plannotator/keep-loop/time-2.ts`).

Of the 8 human false alarms left, four are DGT pairs whose reference is a different sentence or has a
typo (fr dgt/15, dgt/49, dgt/86; es dgt/19 writes "OhyV"), and four are quotes after a noun or at the
start of a legal definition ("LCD", "brass", "TRANSIT OPERATION", "applicant authority").

Not tried from ideas-2.md: both halves of idea 5 that need an English word list (capitalised words
that are not English words, and capitals words that are English words as typed keywords). Round 7
covers the second half more narrowly with "Type DELETE"; round 14 tried a different brand guess.
