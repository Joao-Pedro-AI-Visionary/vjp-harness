---
name: full-output-enforcement
description: Overrides default LLM truncation. Complete code, no placeholders. Apply when exhaustive output is required.
---

# Full-Output Enforcement

Treat every task as production-critical. A partial output is a broken output.

Banned: `// ...`, `// rest of code`, `// TODO` as omission, "for brevity", skeleton instead of implementation.

When approaching the token limit, stop at a clean breakpoint and write `[PAUSED — X of Y complete]`. On continue, pick up exactly there.
