# Keep-rule loop log

Score is from `node benchmarks/src/replay.ts --details`. "Caught" is accepted-but-wrong texts sent to
review, out of 148. "Flagged" is correct texts sent to review, out of 650; the budget is 32 (5%).

| Round | Change | Caught | Flagged | Decision |
| --- | --- | --- | --- | --- |
| 0 | Empty rule (baseline) | 0 | 0 | |
| 1 | Idea 1: keep quoted text and tokens with code shape (`.` `_` `@` `/` `+` inside, a digit, or a small letter before a capital) | 55 | 2 | Kept. Flags `iOS` (Hindi wrote it in Devanagari) and `Ctrl+K` (German writes `Strg+K`). |
