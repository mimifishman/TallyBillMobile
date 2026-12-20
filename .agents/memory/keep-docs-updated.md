---
name: Keep the md files updated in every change
description: Every PR that changes behaviour must update CHANGELOG.md, replit.md and the memory notes in the same PR
---

The project owner asked for the md files to always be kept up to date.

**Why:** PR #148 merged with `replit.md` updated but `CHANGELOG.md` left out, and the changelog still named a retired model. The owner had to ask whether the docs were current.

**How to apply:** In every PR that changes what users see or how the server works, also update: `CHANGELOG.md` (the "Since <last release>" section, marked **(server)** or **(web)** where it applies), `replit.md` (models, env vars, routes), and `.agents/memory/` when a lasting fact or trap is learned. Fix older lines that the change makes untrue. Do it in the same PR, not a later one.
