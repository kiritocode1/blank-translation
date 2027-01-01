---
'blank-translation': minor
---

`claudeCode()` from `blank-translation/claude` translates with the Claude Code that is installed and signed in on your computer, so you need no API key and no other package. Claude Haiku is the default, and `claudeCode('sonnet')` or `claudeCode('opus')` picks another model. Claude gets no tools and does not read your `CLAUDE.md`, hooks or MCP servers, except for what an organization manages. A missing sign-in, a wrong model name or a plan limit stops the run once, with a message that says what to do.
