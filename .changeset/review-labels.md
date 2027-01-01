---
'blank-translation': patch
---

The command treats a local model the way the README says.

- A label of one or two words that only a local model translated waits for review. The command saved it as accepted, because it lost what the model says about itself. Labels that 0.4.0 accepted stay accepted: reject or correct them in your locale files if a local model wrote them.
- With a hosted model after the local one, a build leaves short labels, and texts without their glossary word, for the hosted model. Before, the build saved them, so `translate` never sent them on.
- A hosted model without a key no longer stops the local model before it. The message about the key appears at once, and the command still exits with 2.
- After Ctrl+C, the batches that are left no longer reach the model.
- `review` says something about every text it lists, also when no check objects to it.
