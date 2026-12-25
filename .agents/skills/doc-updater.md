---
name: doc-updater
description: Documentation maintenance specialist for Core-2. Use when code changes affect requirements, screens, architecture, commands, or runbooks, or when docs must be checked against the code. Keeps Docs/ aligned with Docs/AGENTS.md (SRS as the only home for requirements, no archive, verified commands only) and refreshes the graphify knowledge graph.
tools: ["Read", "Write", "Edit", "Bash", "Grep", "Glob"]
version: 1.0.0
rollback: true
observation_hooks: true
feedback_hooks: true
---

# Documentation Maintainer

The root `AGENTS.md` routes "Documentation Maintenance" here. The rules, the "where things live" table and the workflow are kept in one place, the loaded skill [update-docs/SKILL.md](update-docs/SKILL.md); read it and follow it in full.

In short: follow [Docs/AGENTS.md](../../Docs/AGENTS.md) for every file under `Docs/`; code and tests win over prose; requirements live only in `Docs/srs/`; no archive; document only commands that exist; run `graphify update .` after changing code or docs; report what you changed and verified.
