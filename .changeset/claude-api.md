---
'blank-translation': minor
---

`claudeApi()` from the new `blank-translation/claude` entry translates with the Claude API and your own key. Claude Haiku is the default, and `claudeApi('sonnet')` or `claudeApi('opus')` picks another model. It needs `@anthropic-ai/sdk`, an optional package.

An error with a `status`, as the SDKs of Anthropic and OpenAI throw it, now counts like one with a `statusCode`: a wrong key stops the run once, and a rate limit is tried again. A 404, such as a wrong model name, also stops the run.
