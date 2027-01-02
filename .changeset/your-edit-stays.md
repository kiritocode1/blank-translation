---
"blank-translation": patch
---

An edit in a locale file that you save while the command writes the same file is kept. The command looks at the file again right before it replaces it, and starts from your version when it changed. Only an edit in the fraction of a millisecond of the replacement itself can still be lost, because no file system can rule that out.
