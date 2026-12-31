# Round 3: five approaches for the keep rule

Written before any round 3 test was run. Development data is now three sets: `benchmarks/results`,
`benchmarks/keep/set-1` and `benchmarks/keep/set-2` (held-out set 2 from round 2). With the fixed
replay, the starting rule catches 597 of 883 wrong texts and flags 134 of 2,675 correct ones (116 of
those flags come from older checks). Human translations: 8 of 1,400 flagged.

## 1. The verb before a quote says it is a title

`Our founder wrote "Why Small Shops Win" for the spring issue` is flagged in all 16 answers. The quote
is the name of an article, which a translator translates. Round 2 already lets through a quote after
"titled", "headed", "labelled" and "read". Verbs of writing and publishing ("wrote", "writes",
"written", "published") name a work too. Not "called" or "named": `a tag called "urgent"` or `a
folder named "Invoices"` names data the user typed, which stays. The typed search term (`No files
match "invoice"`) follows "match", so it is untouched.

## 2. Commands with no "run" or "type" before them

Three shapes, each from English grammar or command syntax, not from the suites:
- a long flag (`--release`) with the lowercase words right before it, up to a function word: `with
  cargo build --release` keeps `cargo build --release`;
- a text that starts with a lowercase word, which English does only for code: `terraform plan shows`
  keeps the lowercase words before the verb. Human DGT fragments also start in lowercase ("in the
  adaptation text", "which are registered"), so it needs two words or more and a verb ending in "s"
  right after them;
- lowercase words after a colon that end the text with no full stop: `Start the local server: yarn
  dev`. Interface labels such as `Status: not started` share this shape, so "not" joins the function
  words and the risk goes in the log.

## 3. Small code shapes

- An HTTP header name: hyphenated capitalised parts with a single capital first (`X-Request-Id`).
- A short key name after "press": `Press Esc`. Long names such as "Enter" or "Space" are often
  translated ("Eingabetaste"), so only names of three letters or fewer.
- Capitals and a status code, `HTTP 429`. DGT writes `EUR 41000000` and `LOV 1993-06-11 100`, and
  human translators write "41 000 000 EUR", so the capitals word must not be a currency and the
  number must be three digits exactly.

## 4. A command after "with" or "using"

`Install the client with pip install tallyhq, then restart` has no flag and no cue verb. Three or
more lowercase words after "with" or "using" that run to a comma or the end of the text, with no
function word, could be a command. "with fresh local produce." has the same shape, so this one is
tried last and judged hardest on the human set.

## 5. Deletion pass over three sets

Set 2 is new development data. Parts of the rule that helped round 2 may do nothing on it, or may
now hurt. Remove each part in turn and keep the removal when no number gets worse.
