# Positioning and moat

Market position, first niche, competitive boundaries, defensibility, validation metrics, and expansion paths.

[Design index](README.md) · [Next: Product and templates](product.md)

---

## Position

wireframe is an **agent-native wireframe canvas for AI coding tools**. Its first wedge is the **pre-implementation correction canvas for coding-agent-built internal tools**.

It turns rough visual edits, freehand intent, direct object manipulation, and pointed instructions into an approved semantic interface contract. Coding agents use that contract to implement the right interface with fewer prompt loops, fewer wrong targets, and less implementation rework.

Low fidelity is the input advantage, not the market. The market is precise human control over agent-built software.

Longer-term position:

> wireframe is the intent layer for dynamic software interfaces.

The first product must not try to own that whole vision. It must first become the best tool for one repeated correction loop.

Use different language at two levels:

- Market category: an agent-native wireframe canvas for AI coding tools.
- First wedge: the pre-implementation correction canvas for coding-agent-built internal tools.
- Product experience: a simple wireframe workspace for technical people with little design experience.

## Beachhead niche

Initial user:

> Technical founders, indie hackers, forward-deployed engineers, and small teams with little design experience building custom internal tools with Claude Code, Cursor, Codex, Devin, or similar agents.

Initial use case:

```text
agent drafts an internal-tool interface
→ user corrects layout, flow, labels, and intent visually
→ user adds pointed instructions where direct editing is insufficient
→ agent stages an interpreted patch
→ user reviews and approves the semantic contract
→ agent implements from the approved contract
```

Example interfaces:

- admin panels
- customer-support consoles
- CRM or pipeline views
- operations dashboards
- agent-run monitoring tools
- data review queues
- internal CRUD workflows

Why this niche first:

- Coding agents are already part of the user's daily work.
- Users already pay for agent usage and feel token/rework cost.
- Internal tools tolerate low-fidelity planning because speed and workflow fit matter more than polished visuals.
- Dense operational interfaces are difficult to specify in prose.
- Correction happens repeatedly, unlike one-off diagramming.
- MCP-capable users are reachable through existing agent communities.

## The one thing to win

Be best at:

> Correcting what a coding agent is about to build before it writes the UI code.

Do not try to be best at first-pass UI generation, high-fidelity visual design, or live-browser feedback at the start.

The winning loop is:

1. Generate or reconstruct a simple editable structure.
2. Let the user correct it directly and spatially.
3. Capture pointed instructions with explicit targets.
4. Interpret conservatively and show a preview.
5. Apply only after user confirmation.
6. Version the result.
7. hand the approved contract to implementation.

## Competitive boundaries

### Do not lead with general wireframing

General AI wireframing is crowded by Balsamiq, Uizard, Visily, WireMagic, Wirekitty, Figma-adjacent tools, and prompt-to-design products. Wireframing is the artifact format, not the differentiator.

### Do not lead with live-browser feedback

Pointing at a running application and sending feedback to a coding agent is already occupied by tools such as Tencil, UI Bridge, SourcePin, Redline, and Visual Intent Layer. That workflow validates the pain but should not be the first positioning claim.

wireframe may later connect live-app feedback to the approved intent contract. The initial wedge remains earlier in the workflow: correction before implementation.

### Do not lead with high-fidelity generation

Claude Design, v0, Lovable, Overlay, Antidraw, Figma, and component-first tools are stronger positions for polished visual output. wireframe stays low-fidelity so users can correct structure and workflow before debating pixels.

### Own the middle

The open position is the pre-implementation correction and approval moment:

```text
draft exists, but is wrong in specific spatial/semantic ways
→ the user needs precise correction without prompt gymnastics
→ the agent must prove interpretation before mutation
→ implementation needs an approved source of truth
```

## Moat map

The seven-power framework exposes which advantages can compound and which are only features.

### 1. Process power

Primary moat candidate.

Do the hard correction job better than competitors:

- conservative freehand recognition
- explicit target resolution
- semantic role inference
- safe patch validation
- uncertainty reporting
- revision-safe previews
- token-efficient scene projections
- host-agnostic agent integration

Individually these are copyable features. Combined into a fast, reliable correction loop they become process power.

Operational proof:

- target selection accuracy
- percentage of corrections requiring no clarification
- patch validity rate
- implementation fidelity after approval
- token cost per correction round

### 2. Cornered resources

Primary compounding moat.

The valuable resource is the correction dataset:

```text
raw visual/user input
+ explicit target
+ natural-language instruction
+ surrounding semantic context
→ proposed patch
→ accepted, rejected, edited, or corrected outcome
```

This data is more valuable than wireframes because it captures how humans repair agent misunderstanding.

Privacy rule: keep correction data local by default. Use opt-in anonymized sharing or local evaluation corpora. Do not trade away the local-first trust position for data collection.

### 3. Switching costs

Secondary moat.

Do not create lock-in by holding data hostage. Create switching cost through embedded workflow value:

- approved interface contracts
- versioned correction history
- `.wf` scenes stored beside projects
- implementation handoff provenance
- repo-aware tokens and component conventions
- recurring drift detection once implemented
- agent host integrations and team habits

The user should be able to export everything. Leaving should still mean losing accumulated context, review history, and workflow integration.

### 4. Counter-positioning

Secondary moat.

wireframe is neutral, low-fidelity, host-agnostic infrastructure. Vertically integrated design and generation tools benefit from owning the full design/runtime surface and often monetize generation or seats. Copying a neutral, local-first, agent-agnostic correction layer can weaken their platform control.

This is not sufficient alone because MCP-compatible competitors exist. Treat it as reinforcement, not the core moat.

### 5. Branding

Secondary compounding moat.

The brand should mean: **agents prove what they understood before they touch the artifact**.

Trust is earned through visible interpretation, uncertainty, reversibility, stable IDs, preservation of user labels, and honest stale-write rejection. Public correctness and token-efficiency benchmarks can make that trust concrete.

### 6. Network effects

Weak at first, potentially strong later.

A single-user local tool has no inherent network effect. The possible network effect is ecosystem adoption of `.wf` and the interface-contract protocol:

- more agents that read/write the format make it more useful
- more hosts that integrate it increase its reach
- more importers/exporters make it the interchange layer
- shared benchmarks increase trust in compatible tools

Do not claim network effects before the format has external adoption.

### 7. Scale economies

Supporting moat.

Token-efficient projections, diffs, and `.wf` serialization reduce marginal cost per correction. As the correction corpus grows, deterministic recognition and interpretation can improve without proportional increases in model cost.

This is operational leverage, not classic manufacturing scale economy.

## Moat priority

Invest in this order:

1. **Process power** — make correction accurate, transparent, and fast.
2. **Cornered resources** — capture correction provenance locally and build evaluation datasets.
3. **Switching costs** — embed approved contracts and version history in daily coding work.
4. **Branding** — become the trusted agent-correction layer.
5. **Network effects** — pursue `.wf` ecosystem adoption after the workflow wins users.
6. **Counter-positioning and scale economies** — reinforce the primary moats.

## Positioning messages

User-facing positioning:

> A simple design workspace for people who build software but do not work as designers.

Technical positioning:

> wireframe is the pre-implementation correction canvas for coding-agent-built internal tools. It turns visual edits and pointed instructions into approved semantic interface contracts, so agents implement the right interface with fewer prompt loops and less rework.

Short positioning:

> Correct the interface before the agent builds it.

Pain-led positioning:

> Prompts are bad at spatial correction. wireframe lets you show the agent exactly what you mean.

Dynamic-software positioning:

> Dynamic software needs a source of truth for user intent. wireframe is that intent layer.

Investor-facing positioning:

> AI can generate interfaces, but users still lack a precise way to correct and approve what gets built. wireframe is building the control layer for agent-built software: visual intent capture, semantic contracts, transparent patches, and versioned approval before implementation.

## Validation metrics

Before expanding beyond the niche, measure:

1. Time from first prompt to approved interface contract.
2. Number of prose prompts needed per correction.
3. Percentage of pointed corrections where the agent chooses the intended target without clarification.
4. Tokens consumed per correction round.
5. Number of implementation rework loops after approval.
6. Percentage of users who create a second artifact within seven days.
7. Percentage of implementation handoffs that users approve without manual scene repair.

Useful early targets:

- first approved contract in under five minutes
- at least 90% correct target selection for explicitly targeted notes
- at least 50% fewer tokens than screenshot/full-scene iteration
- visible reduction in implementation rework compared with text-only correction

## Expansion ladder

### 1. Pre-build correction canvas

Own the beachhead loop for internal tools.

### 2. Existing-interface reconstruction

Reconstruct screenshots, websites, or existing app structure into editable semantic scenes, then correct and implement changes.

### 3. Interface-contract semantics

Extend the scene beyond layout into states, actions, data entities, conditional visibility, permissions, and acceptance criteria.

### 4. Implementation verification

Compare the running implementation against the approved semantic contract and surface drift before human review.

### 5. Live feedback connected to contract

Accept pointed feedback from running software, but attach it to the persistent intent contract instead of isolated DOM locations.

### 6. Client approval workflow

Serve agencies and forward-deployed engineers with shareable approval baselines, client corrections, and implementation proof.

### 7. Dynamic interface control plane

Let approved intent drive runtime adaptation while wireframe remains the audit, correction, and rollback layer.

### 8. Adjacent semantic systems

Expand into architecture diagrams, agent workflow design, AI R&D experiment loops, evaluation systems, and infrastructure planning when the core correction loop is strong.

## Product implication

The beachhead does not remove AI R&D diagrams, architecture, or freeform design-canvas support. It changes priority. UI correction for agent-built internal tools is the first market-facing proof loop; other artifact types remain technical foundations and later expansion paths.
