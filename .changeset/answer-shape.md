---
"blank-translation": patch
---

`aiSdk()` now tells the model the shape of the answer, because not every provider enforces the schema. A reply in another shape is asked for again. Before, it lost the whole batch.
