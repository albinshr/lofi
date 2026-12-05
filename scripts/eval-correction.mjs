#!/usr/bin/env node
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const jsonPath = join(root, 'evaluation', 'correction-loop.json');
const reportPath = join(root, 'evaluation', 'correction-loop.md');

function transpileSceneModules(entries) {
  const tempDir = mkdtempSync(join(tmpdir(), 'wireframe-correction-eval-'));
  const emitted = new Set();
  function emitModule(name) {
    if (emitted.has(name)) return;
    emitted.add(name);
    const source = readFileSync(join(root, 'src', `${name}.ts`), 'utf8');
    for (const match of source.matchAll(/(?:import|export)[^'"]*from\s+['"](\.\/[^'"]+)['"]/g)) {
      emitModule(match[1].slice(2));
    }
    const output = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      fileName: `${name}.ts`
    }).outputText;
    writeFileSync(join(tempDir, `${name}.js`), output);
  }
  for (const entry of entries) emitModule(entry);
  return tempDir;
}

function estimateTokens(text) {
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 4);
}

const tempDir = transpileSceneModules(['project', 'serialization', 'wf', 'versions', 'contractquality', 'feedback']);
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

try {
  const require = createRequire(import.meta.url);
  const { generateProjectArtifact, internalToolArchetype, buildGeneratedReplacementPreview } = require(join(tempDir, 'project.js'));
  const { toCompactArtifact, summaryMarkdown, diffArtifacts } = require(join(tempDir, 'serialization.js'));
  const { parseWf, serializeWf } = require(join(tempDir, 'wf.js'));
  const { cloneArtifact, makeIntentNote } = require(join(tempDir, 'scene.js'));
  const { evaluateContractQuality } = require(join(tempDir, 'contractquality.js'));
  const { buildFeedbackRefinement } = require(join(tempDir, 'feedback.js'));

  // 1. Prompt archetype recognition and generated semantic structure.
  const support = generateProjectArtifact('customer support console for ticket triage');
  const supportRoles = new Set(support.nodes.map((node) => node.role));
  const requiredRoles = ['navigation.sidebar', 'list', 'content.panel', 'button'];
  const routingExpectations = [
    ['customer support console for ticket triage', 'support'],
    ['crm for tracking sales pipeline', 'pipeline'],
    ['sales dashboard with revenue metrics', 'dashboard'],
    ['kanban board for hiring pipeline', 'kanban'],
    ['approval flow for expense requests', 'approval'],
    ['expense report submission form', 'form'],
    ['intake form for vendor onboarding', 'form'],
    ['inventory admin back office', 'crud'],
    ['like linear but simpler', 'kanban'],
    ['like zendesk for a small team', 'support']
  ];
  const routingResults = routingExpectations.map(([prompt, expected]) => ({ prompt, expected, actual: internalToolArchetype(prompt) }));
  const routingCorrect = routingResults.filter((entry) => entry.actual === entry.expected).length;
  check(routingCorrect === routingExpectations.length, `archetype routing ${routingCorrect}/${routingExpectations.length}: ${routingResults.filter((entry) => entry.actual !== entry.expected).map((entry) => `${entry.prompt} -> ${entry.actual}`).join('; ')}`);

  const structureOk = internalToolArchetype('customer support console for ticket triage') === 'support'
    && requiredRoles.every((role) => supportRoles.has(role))
    && !support.nodes.some((node) => node.label === 'Primary content');
  check(structureOk, 'support prompt did not generate the expected semantic structure');
  check(support.edges.length >= 3, 'support generation missing connected flow edges');

  const aiRd = generateProjectArtifact('train a small model with evaluation feedback');
  check(aiRd.kind === 'ai-rd-system' && aiRd.nodes.some((node) => node.role === 'ai.evaluation'), 'AI R&D prompt missing evaluation semantics');

  // 2. Payload sizes for one correction round. Byte/4 estimates, not vendor tokens.
  const fullJson = JSON.stringify(toCompactArtifact(support));
  const wfText = serializeWf(support);
  const summary = summaryMarkdown(support);
  const edited = cloneArtifact(support);
  edited.rev = support.rev + 1;
  const target = edited.nodes.find((node) => node.role === 'button');
  target.label = 'Assign to me';
  const diff = diffArtifacts(support, edited);
  const diffJson = JSON.stringify(diff);
  const payloadBytes = {
    fullSceneCompactJson: Buffer.byteLength(fullJson, 'utf8'),
    fullSceneWf: Buffer.byteLength(wfText, 'utf8'),
    summaryMarkdown: Buffer.byteLength(summary, 'utf8'),
    correctionDiff: Buffer.byteLength(diffJson, 'utf8')
  };
  const payloadTokenEstimates = Object.fromEntries(Object.entries({
    fullSceneCompactJson: fullJson, fullSceneWf: wfText, summaryMarkdown: summary, correctionDiff: diffJson
  }).map(([key, value]) => [key, estimateTokens(value)]));

  // 3. Diff efficiency: one changed object, no unchanged objects resent.
  const upsertCount = (diff.upsertNodes ?? []).length + (diff.upsertEdges ?? []).length;
  check(upsertCount <= 2, `correction diff resent ${upsertCount} objects, expected at most the changed object`);
  const unchangedResent = Math.max(0, upsertCount - 1);
  const diffSavingsRatio = 1 - payloadBytes.correctionDiff / payloadBytes.fullSceneCompactJson;
  check(diffSavingsRatio > 0.5, `correction diff saved only ${(diffSavingsRatio * 100).toFixed(1)}% of full-scene bytes`);

  // 4. Explicit target preservation for targeted intent notes through .wf round-trip.
  const noted = cloneArtifact(support);
  noted.intentNotes = [makeIntentNote('c1', 'this action should confirm before closing', 0, { targetIds: [target.id] })];
  const roundTripped = parseWf(serializeWf(noted));
  const preserved = roundTripped.intentNotes?.[0]?.targetIds ?? [];
  check(preserved.includes(target.id), `intent note target ${target.id} lost in .wf round-trip: ${preserved.join(',')}`);

  // 5. Preview provenance fields required by the agent preview boundary.
  const replacementBase = cloneArtifact(support);
  const preview = buildGeneratedReplacementPreview(replacementBase, generateProjectArtifact('CRM pipeline for sales deals'));
  const provenanceOk = preview.recognizedInput.length > 0
    && preview.inferredActions.length > 0
    && preview.affectedTargets.length > 0
    && typeof preview.uncertainty[0] === 'string'
    && preview.confidence > 0 && preview.confidence <= 1;
  check(provenanceOk, 'replacement preview missing required provenance fields');

  // 6. Contract-quality signal on generated output.
  const findings = evaluateContractQuality(support);
  const highCount = findings.filter((finding) => finding.severity === 'high').length;
  check(highCount === 0, `generated support console produced ${highCount} high-severity contract findings`);

  // 7. Correction interpretation coverage: natural UI corrections must stage real operations.
  const correctionProbes = [
    { text: 'remove the customer context panel', op: 'remove', role: 'section' },
    { text: 'move the search below the review queue', op: 'move', role: 'input' },
    { text: 'add a button labeled Mark spam to the ticket detail', op: 'addNode' },
    { text: 'delete the close button', op: 'remove', role: 'button', label: 'Close' },
    { text: 'make the invoice discrepancy card taller', op: 'resize', role: 'card' },
    { text: 'rename "Close" to "Close ticket"', op: 'set', role: 'button', label: 'Close' },
    { text: 'swap the review queue and the ticket detail', op: 'move', role: 'list' },
    { text: 'duplicate the invoice discrepancy card', op: 'addNode' },
    { text: 'move the review queue to the right', op: 'move', role: 'list' },
    { text: 'remove the close button and move the search below the review queue', op: 'remove', role: 'button', label: 'Close' },
    { text: 'connect the close button to the review queue', op: 'addEdge' },
    { text: 'remove the second card', op: 'remove', role: 'card' },
    { text: 'make the cards taller', op: 'resize', role: 'card' },
    { text: 'rename Close to Close ticket', op: 'set', role: 'button', label: 'Close' },
    { text: 'shrink the detail panel', op: 'resize', role: 'content.panel' },
    { text: 'widen the review queue', op: 'resize', role: 'list' },
    { text: 'remove the close button and the search', op: 'remove', role: 'button', label: 'Close' },
    { text: 'the detail panel is too narrow', op: 'resize', role: 'content.panel' },
    { text: 'the cards look cramped', op: 'resize', role: 'card' },
    { text: 'the search should be below the review queue', op: 'move', role: 'input' },
    { text: 'I want the review queue to be wider', op: 'resize', role: 'list' },
    { text: 'get rid of the close button', op: 'remove', role: 'button', label: 'Close' },
    { text: 'shift the review queue to the left', op: 'move', role: 'list' },
    { text: 'could you make the review queue taller please', op: 'resize', role: 'list' },
    { text: 'remove the close button, move the search below the review queue', op: 'remove', role: 'button', label: 'Close' },
    { text: 'the escalate button should connect to the review queue', op: 'addEdge' },
    { text: 'make the review queue bigger and the detail panel smaller', op: 'resize', role: 'list' },
    { text: 'move the ticket detail into the customer context panel', op: 'set', role: 'content.panel' },
    { text: 'put the search below the review queue', op: 'move', role: 'input' },
    { text: 'we do not need the close button', op: 'remove', role: 'button', label: 'Close' },
    { text: 'drop the close button', op: 'remove', role: 'button', label: 'Close' },
    { text: 'the panel on the right is too narrow', op: 'resize', role: 'section' },
    { text: 'swap the positions of the review queue and the ticket detail', op: 'move', role: 'list' },
    { text: 'add a button labeled Export to the header', op: 'addNode' },
    { text: 'add a dropdown labeled Filter to the sidebar', op: 'addNode' }
  ];
  const probeResults = correctionProbes.map((probe) => {
    const preview = buildFeedbackRefinement(support, probe.text);
    const ops = preview.patch.ops;
    let accurate = false;
    if (ops.length > 0) {
      if (probe.op === 'addNode' || probe.op === 'addEdge') {
        accurate = ops.some((op) => op.op === probe.op);
      } else {
        accurate = ops.some((op) => {
          if (op.op !== probe.op) return false;
          const target = support.nodes.find((node) => node.id === op.id);
          if (!target || target.role !== probe.role) return false;
          return probe.label ? target.label === probe.label : true;
        });
      }
    }
    return { probe: probe.text, ops: ops.length, accurate };
  });
  const interpreted = probeResults.filter((entry) => entry.ops > 0).length;
  const accurateTargets = probeResults.filter((entry) => entry.accurate).length;
  check(interpreted === correctionProbes.length, `correction interpretation ${interpreted}/${correctionProbes.length}: ${probeResults.filter((entry) => entry.ops === 0).map((entry) => entry.probe).join('; ')}`);
  check(accurateTargets / correctionProbes.length >= 0.9, `target-selection accuracy ${accurateTargets}/${correctionProbes.length} below the 90% positioning target`);

  const result = {
    format: 'wireframe-correction-eval/v1',
    generatedAt: new Date().toISOString(),
    method: 'utf8-byte-div4-estimate',
    metrics: {
      archetypeRecognition: { support: internalToolArchetype('customer support console for ticket triage'), structureOk, routingCorrect, routingTotal: routingExpectations.length, routingMisses: routingResults.filter((entry) => entry.actual !== entry.expected) },
      generatedStructure: {
        nodes: support.nodes.length,
        edges: support.edges.length,
        semanticRolesPresent: requiredRoles,
        highSeverityFindings: highCount
      },
      payloadBytes,
      payloadTokenEstimates,
      correctionRound: {
        diffUpsertObjects: upsertCount,
        unchangedObjectsResent: unchangedResent,
        diffSavingsRatio: Number(diffSavingsRatio.toFixed(4)),
        intentNoteTargetsPreserved: preserved.includes(target.id),
        previewProvenanceComplete: provenanceOk
      },
      aiRd: { kind: aiRd.kind, nodes: aiRd.nodes.length, edges: aiRd.edges.length },
      correctionInterpretation: {
        probes: probeResults,
        interpreted,
        accurateTargets,
        total: correctionProbes.length
      }
    },
    fixtures: ['prompt:customer support console for ticket triage', 'prompt:train a small model with evaluation feedback'],
    failures
  };

  mkdirSync(join(root, 'evaluation'), { recursive: true });
  writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`);

  const required = ['format', 'metrics', 'fixtures', 'failures'];
  const missing = required.filter((key) => !(key in result));
  if (missing.length) failures.push(`missing required output fields: ${missing.join(', ')}`);

  const row = (label, bytes, tokens) => `| ${label} | ${bytes} | ~${tokens} |`;
  const report = `# Correction-loop evaluation

Generated by \`npm run eval:correction\` (\`scripts/eval-correction.mjs\`). Do not edit manually.

## What this measures

- **Archetype recognition and generated structure** support the positioning metric *time to approved contract*: a domain-correct first draft needs fewer correction rounds.
- **Payload sizes** support *tokens per correction round*: what one correction costs in scene data under four payload strategies.
- **Diff efficiency** (upsert count, unchanged objects resent, savings ratio) supports *tokens per correction round* for revision sync.
- **Intent-note target preservation** supports *target-selection accuracy*: explicit correction targets must survive serialization.
- **Preview provenance completeness** supports the preview-boundary contract required before any agent mutation.
- **High-severity contract findings** support *implementation rework*: clean generated scenes should not hand implementers structural defects.
- **Correction interpretation coverage** supports *time to approved contract*: natural corrections must produce real operations, not silent no-ops.

## What this does not measure

These are serialization-size estimates (UTF-8 bytes / 4), not vendor tokenizer counts and not end-to-end model cost. Model reasoning tokens, latency, user correction quality, and implementation rework in real projects require separate instrumented studies. Approval decisions remain manual and are not evaluated here.

## Payloads in one correction round (support console fixture)

| Payload | Bytes | Token estimate |
|---|---|---|
${row('Full scene, compact JSON', payloadBytes.fullSceneCompactJson, payloadTokenEstimates.fullSceneCompactJson)}
${row('Full scene, .wf text', payloadBytes.fullSceneWf, payloadTokenEstimates.fullSceneWf)}
${row('Summary markdown', payloadBytes.summaryMarkdown, payloadTokenEstimates.summaryMarkdown)}
${row('Correction diff (one label edit)', payloadBytes.correctionDiff, payloadTokenEstimates.correctionDiff)}

## Correction-round quality

| Metric | Value |
|---|---|
| Diff upsert objects | ${upsertCount} |
| Unchanged objects resent | ${unchangedResent} |
| Diff byte savings vs full scene | ${(diffSavingsRatio * 100).toFixed(1)}% |
| Intent-note targets preserved | ${preserved.includes(target.id) ? 'yes' : 'no'} |
| Preview provenance complete | ${provenanceOk ? 'yes' : 'no'} |
| High-severity findings on generated scene | ${highCount} |
| Archetype routing accuracy | ${routingCorrect}/${routingExpectations.length} prompts route to the expected archetype |
| Correction interpretation coverage | ${interpreted}/${correctionProbes.length} probes stage operations |
| Target-selection accuracy | ${accurateTargets}/${correctionProbes.length} probes hit the intended target (positioning target: 90%) |
| AI R&D fixture | ${aiRd.nodes.length} nodes, ${aiRd.edges.length} edges |

## Status

${failures.length === 0 ? 'All deterministic checks passed.' : `FAILURES:\n${failures.map((failure) => `- ${failure}`).join('\n')}`}
`;
  writeFileSync(reportPath, report);

  if (failures.length) {
    console.error(`correction-loop evaluation failed:\n${failures.map((failure) => `- ${failure}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`correction-loop evaluation passed; wrote ${jsonPath} and ${reportPath}`);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
