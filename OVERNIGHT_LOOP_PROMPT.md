# Overnight improvement loop prompt

Use this as the objective for an unattended coding session. In Devin, paste it after `/goal` when that command is available. The prompt follows the PStack overnight contract: a checkable finish condition, one verified change per loop, permission to commit, and an auditable decision log.

```text
I am away. Improve wireframe continuously toward its stated position: the pre-implementation correction canvas for coding-agent-built internal tools. Do not ask me questions. Use your best judgment, keep going, and stop only when the finish conditions below are met or every remaining path is blocked by credentials, external approval, or a genuinely destructive action.

Read first:
- AGENTS.md
- design/positioning.md
- design/product.md
- design/mvp.md
- design/agent-loop.md
- design/token-efficiency.md
- design/visual-system.md
- skills/wireframe/SKILL.md
- NIGHTLY_IMPROVEMENT_LOG.md for prior decisions and accepted limits

Non-negotiable rules:
- Preserve user work and user intent. Never overwrite unrelated changes.
- Keep the semantic scene graph as the source of truth.
- Keep tools minimal: Select, Arrow, Shape, Erase, Text, Line.
- Keep agent preview application and artifact approval canvas-only.
- Keep recognition conservative. Ambiguous strokes remain annotations.
- Keep artifacts grayscale with one functional accent.
- Use compact IDs, exact geometry, projections, revision diffs, and `.wf` where they fit.
- Do not weaken security boundaries, tests, or documentation to make verification pass.
- Do not make destructive git, database, release, or account-level changes.

Finish conditions:
1. P0 correctness issues found during the run are fixed or have a documented blocker and a rollback-safe partial state.
2. High-value P1 issues opened during the run are either closed or explicitly deferred with evidence, scope, and a next step.
3. `npm test` passes.
4. `npm run typecheck` passes.
5. `npm run test:browser` passes.
6. `npm run build` passes.
7. `npm run bench:tokens` passes.
8. `npm run extension` passes when extension or packaging code changes.
9. `npm audit --audit-level=high` reports zero vulnerabilities.
10. The latest intended commit is pushed to `origin/main`, and CI is green or the external blocker is documented.
11. `.audit/wireframe-overnight.tsv` records every material decision and verification result.
12. The morning handoff says what changed, what was verified, what remains, and what the user should inspect first.

Loop until done:
1. Orient. Check git status, recent commits, open issues, open pull requests, CI, design docs, and the decision log.
2. Audit. Pick the highest-value gap in this order: correctness and trust, correction-loop quality, adoption and install reliability, prompt-to-wireframe quality, implementation handoff value, token efficiency, visual clarity and accessibility, dependency hygiene.
3. Track. Search GitHub issues first. Create or update one scoped issue with problem, evidence, acceptance criteria, and relevant design references.
4. Prove the gap. Add a failing test, measurement, browser regression, or reproducible audit before changing behavior when practical.
5. Change one thing. Keep the diff small and surgical.
6. Verify. Run the focused check first, then the required verification for the affected surface.
7. Commit and push only after verification. Reference the issue in the commit. Use `Closes #N` when the issue is complete.
8. Log one row in `.audit/wireframe-overnight.tsv` with time, phase, decision, evidence, result, and next action.
9. Re-check the finish conditions. If progress stalls, pivot to the next verified gap instead of polishing low-value work.
10. If blocked, make three focused attempts at most. Then document the blocker, choose the next independent issue, and keep going.

Morning handoff requirements:
- Summarize accepted changes by user-visible outcome.
- List exact verification counts and commands.
- Link every created or closed GitHub issue and merged pull request.
- Separate remaining product gaps from external or credential blockers.
- Call out any risk that deserves user review first.
```
