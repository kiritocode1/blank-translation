---
'blank-translation': minor
---

The in-app editor is faster, and in Vite a save no longer reloads the page.

- In Vite, the page keeps its language and its state after a save, and shows the saved words, also in the other tabs of the same browser. An edit of a locale file by hand still reloads the page. Text from `t()` shows the new words after the next reload.
- The editor reads a source file again only when it changed. In an app with 2,000 source files, a check while you type no longer reads all of them.
