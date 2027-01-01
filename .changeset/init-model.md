---
'blank-translation': minor
---

`init` uses what you already have. When Claude Code is installed and signed in, the new `translation.ts` uses `claudeCode()`, so the first translation needs no API key. Otherwise it uses `claudeApi()` when it finds an `ANTHROPIC_API_KEY`, and else the AI Gateway as before. `init --model claude-code`, `claude-api` or `gateway` picks one yourself.
