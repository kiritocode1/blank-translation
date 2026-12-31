# Round 2: five approaches for the keep rule

Written before any round 2 test was run. The starting rule keeps short typed quotes and code-shaped
tokens. Score at the start: 127 of 417 wrong texts caught, 2 of 1,524 correct texts flagged, 142 of
1,400 human translations flagged.

## 1. A wider and stricter token grammar

Keep more shapes that no language writes differently, and stop keeping shapes that human
translators do change. Wider: keyboard symbols such as `⌘⇧D`, a slash command at the start of a
word (`/remind`), a host with a port (`localhost:5173`), a file extension written alone (`.png`),
and handles or tags that start with `#` or `@`. Stricter: an official document number such as
`2007/98/EC`, where the letters are an abbreviation that each language writes its own way (CE, EG,
WE), so only the digits and slashes must stay; a date written with dots (`18.12.2003`), which is not
a version number; two plain words joined by a slash (`and/or`); and a two-letter mixed-case unit such
as `pH`. This changes only which tokens count as code, so it cannot add the month and weekday false
alarms that sank round 1.

## 2. A command after an imperative verb

Interface text introduces a command with a verb at the start of a clause: "Run npm install", "If it
fails, run docker compose up again", "On a Mac, type brew upgrade x". The lowercase words after such
a verb, up to punctuation or an English function word ("to", "again", "then", "in"), are one
command, kept as a phrase and matched with case. Case matters: wrong translations write "Brew Upgrade
Quillcast" or "Git push", correct ones keep the lowercase original. Name guesses are not needed, so
"docker compose up" is found even though every word has vowels. The verbs come from English grammar
(run, type, enter, execute), not from the suites.

## 3. The words around a quote decide if it is typed text

A quote in interface text is usually what the user typed or must type: `results for "x"`, `type "x"`.
A quote in prose is usually a scare quote or a mention of a term, which a translator translates: `the
"invisible team"`, `referred to as "political chatter"`, `the term "Community dimension"`, `the
Giza Plateau, or "Giza Necropolis"`. The word before the opening quote tells them apart: an article,
"as", "term", "word" or ", or" means a mention. This only removes keeps, so it can lower human false
alarms without touching the code-shape catches.

## 4. Evidence from the target: a kept word drags its neighbours

When a lowercase source word appears unchanged, in Latin letters, inside a translation into another
language, the translator treated it as code ("pip", "npm", "docker"). Then the lowercase words next
to it in the source that are not function words belong to the same command and must be there too:
"pip instalar tallyhq" kept "pip" and "tallyhq" but translated "install". This needs no cue verb, but
a shared English word such as "terminal" or "app" kept by chance could start a false phrase, so it
only applies to words that are not in a common English word list.

## 5. Capitalised words that are not English words, judged by the target script

A capitalised word whose lowercase form is not a common English word (Dropbox, Basecamp, Merkel) is a
name. Brands stay in Latin letters in every language, but person and place names are rewritten in
Cyrillic, Arabic, Devanagari and the CJK scripts by human translators. So keep such a word only when
the target is in Latin script, and only if it is not a country or capital. The same word list gives a
second signal: an all-capitals word that IS an English word (`DELETE`, `CONFIRM`) is a keyword the user
types, while an acronym (`NATO`, `VAT`) is not a word and may be translated. It needs a general word
list under 20 KB with its source stated, and it risks the round 1 failure, so it is tried last and
judged hardest on the human set.
