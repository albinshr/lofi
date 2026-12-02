# Contributing

wireframe welcomes scoped bug fixes, regression tests, examples, documentation improvements, and design discussion. Open an issue before large feature work so the scope stays aligned with the project direction.

## Development setup

Use a Node.js version supported by `package.json`, then install dependencies from the lockfile:

```bash
npm ci
npm run dev
```

The development server prints the local URL for the canvas.

## Repository map

- `src/` — the canvas application. Key modules: `scene.ts` (semantic scene graph), `recognition.ts` and `controlComposition.ts` (stroke recognition and composition), `interaction.ts` and `camera.ts` (editing, pan/zoom), `selectionContext.tsx` (selection state), `serialization.ts` and `wf.ts` (scene serialization and the `.wf` line format), `versions.ts` and `persistence.ts` (version history and storage), `agent.ts` and `agentBridge.ts` (agent mutation preview boundary), `website.ts` and `sceneimport.ts` (URL/scene import), `feedback.ts` (intent notes), `SceneSvg.tsx` and `App.tsx` (rendering and shell).
- `scripts/` — Node helpers: `wireframe-mcp-core.mjs` and `wireframe-mcp-stdio.mjs` implement the MCP bridge, `wireframe-agent-space.mjs` serves the agent-connected canvas (`npm run agent-space`), and the `build-*.mjs` scripts produce the standalone bundle and extension package.
- `tests/` — Vitest unit tests beside scene, recognition, serialization, and agent-loop logic; `tests/browser/` holds Playwright browser regressions.
- `design/` — the design documents that own product, interaction, scene-graph, agent-loop, token-efficiency, and visual-system rules. `AGENTS.md` routes each task type to the file it must read.
- `extension/` — the VS Code extension wrapper around the standalone canvas bundle.

## Verification

Run the checks that match your change:

```bash
npm test
npm run typecheck
npm run build
npm run test:browser
```

If Playwright cannot find Chromium, install it once with:

```bash
npx playwright install chromium
```

Browser behavior changes need a browser regression in `tests/browser/` or an update to an existing regression. Scene, recognition, serialization, and agent-loop changes need Vitest coverage.

## Project rules

Read `AGENTS.md` before changing canvas, recognition, scene, host integration, or agent-loop behavior. The non-negotiable rules there are part of the product contract.

Keep pull requests focused:

- Fix one problem or add one feature per pull request.
- Add or update regression tests for behavior changes.
- Update the design file that owns a changed rule.
- Add a `CHANGELOG.md` entry under the unreleased or current version section for user-facing changes; purely internal refactors, test-only changes, and documentation fixes do not need one.
- Preserve user labels, naming, formatting, and intent in fixtures and examples.
- Do not add credentials, private data, production data, or personalized browsing data to tests or examples.
- Do not commit generated outputs such as `dist/`, `storybook-static/`, `extension/wireframe.html`, or `extension/wireframe-canvas.vsix`.

## Pull requests

Use the pull request template. Link the related issue, describe the user-visible change, and paste the verification commands you ran. Small pull requests are easier to review and merge.

## Security and conduct

Do not open public issues for security vulnerabilities. Follow `SECURITY.md` instead. Participation in this project is covered by `CODE_OF_CONDUCT.md`.

## Releasing

Releases use semantic versions. Keep `package.json` and `extension/package.json` on the same version. After the release commit lands on `main`, tag it and push the tag:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

The release workflow runs verification, builds `dist/wireframe.html` and `extension/wireframe-canvas.vsix`, creates checksums, and attaches them to the GitHub release.

## License

By contributing, you agree that your contributions are licensed under the MIT License.
