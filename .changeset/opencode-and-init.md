---
"blank-translation": minor
---

`opencode()` from the new `blank-translation/opencode` entry translates with the OpenCode that is installed on your computer, so your app needs no API key. It takes the model that OpenCode uses by itself, or one that you name, such as `opencode('anthropic/claude-haiku-5-5')`. OpenCode gets no tools for this, and your `AGENTS.md`, commands and skills are left out.

`init` no longer needs an account. Without a signed-in Claude Code or Codex and without an API key, the new `translation.ts` uses `localModel()`, if it has a model for each of your languages. Before, it used the AI Gateway, which needs a key. `init --model opencode` and `init --model local` pick one yourself.
