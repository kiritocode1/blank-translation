# Five approaches for the keep rule

Written before any round was run.

## 1. Shape of the token

Keep a token only when its shape says no translator could write it in another language: it has a
dot, underscore, slash, `@` or `+` between letters (`docs.acme.dev`, `report_2026.pdf`, `sk_live_`),
it mixes digits and letters (`DE123456789`, `A-48213`), or it has a capital after a small letter
(`GitHub`, `iOS`). Capitalised plain words are never kept. This gives few false alarms but misses
every brand that is written like an ordinary word, such as a name made of one capitalised word.

## 2. Capitalised words inside a sentence, with exclusions by grammar

Keep a capitalised word that does not start a sentence, as the probe does, then let the translator
change it when the English grammar says it is a common noun used as a title: it follows a determiner
or possessive ("this Agreement", "our Terms of Service", "the Local Court"), it is joined to other
capitalised words by "of" ("Federal Republic of Germany"), or it is written in capitals only, as an
acronym with local forms (VAT, GDPR). A brand usually stands bare ("Connect Slack", "Upgrade to
Pro"). The exclusions use only English function words, which do not depend on the suite.

## 3. A general place list

Keep capitalised words as in approach 2, but drop any that are a country, a capital or a large city,
from a published list such as the ISO 3166 country names and the world's capitals. Translators write
those in their own language ("Deutschland", "Берлин"). The list is general and stays under 20 KB. It
cannot help with legal titles or UI words, so it only works beside approach 2.

## 4. How the word behaves in the translation

Use the target as evidence. Compare with accents and case folded, so "Berlín" counts as "Berlin",
and allow a declension suffix after the word in languages like Polish ("Berlinie"). In a Latin-script
target, a capitalised source word that is gone while other source names stayed shows a name was
lost. In a non-Latin target, a target that kept no Latin text at all may have transliterated every
name, which is right for a city and wrong for a brand. This changes how a word is matched and judged,
not which words are chosen.

## 5. English-word test with a small dictionary

A capitalised word whose lowercase form is not an English word ("Friedrichstraße", a made-up brand)
is almost always a name, so keep it even at the start of a sentence. A capitalised word that is an
English word ("Terms", "Settings") is ambiguous and needs one of the other signals. This needs a list
of common English words with a stated source, compressed to stay under 20 KB. It also covers
commands: a lowercase word that is not English, such as a tool name with no vowels, followed by a
lowercase word ("npm install") is kept as a phrase.
