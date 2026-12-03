import { describe, expect, it } from 'vitest';
import { applyPatch, applyPatchWithResult, buildMockRefinement } from '../src/agent';
import { createArtifact, makeEdge, makeIntentNote, makeNode } from '../src/scene';
import { toCompactArtifact } from '../src/serialization';

describe('deterministic mock agent', () => {
  it('stages alignment, spacing, role, and connection changes without mutating the scene', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 98, y: 99, width: 96, height: 72 }, { label: 'Save' }),
      makeNode('n2', 'box', { x: 220, y: 100, width: 96, height: 72 }),
      makeNode('n3', 'box', { x: 350, y: 100, width: 96, height: 72 })
    ];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 100, y: 130 }, { x: 340, y: 130 })];
    const before = structuredClone(artifact);
    const preview = buildMockRefinement(artifact);
    expect(artifact).toEqual(before);
    expect(preview.recognizedInput.length).toBeGreaterThan(0);
    expect(preview.inferredActions.join(' ')).toContain('spacing');
    expect(preview.affectedTargets).toContain('n1');
    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === 'n1' && op.value === 'button')).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'connect' && op.edge === 'e1')).toBe(true);
  });

  it('infers design-doc text roles conservatively', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'text', { x: 10, y: 10, width: 180, height: 28 }, { label: 'What ships first?' })];
    const preview = buildMockRefinement(artifact);
    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === 'n1' && op.value === 'doc.question')).toBe(true);
  });

  it('infers AI R&D node roles and semantic edge roles conservatively', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [
      makeNode('n1', 'box', { x: 0, y: 0, width: 192, height: 72 }, { label: 'Training run' }),
      makeNode('n2', 'box', { x: 280, y: 0, width: 192, height: 72 }, { label: 'Evaluation harness' })
    ];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 192, y: 36 }, { x: 280, y: 36 }, { fromId: 'n1', toId: 'n2' })];
    const preview = buildMockRefinement(artifact);

    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === 'n1' && op.field === 'role' && op.value === 'ai.training-run')).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === 'n2' && op.field === 'role' && op.value === 'ai.evaluation')).toBe(true);
    expect(preview.patch.ops.some((op) => op.op === 'set' && op.id === 'e1' && op.field === 'role' && op.value === 'ai.evaluates')).toBe(true);
  });

  it('applies a staged patch exactly once and rejects stale patches', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    const preview = buildMockRefinement(artifact);
    artifact.status = 'ready';
    const refined = applyPatch(artifact, preview.patch);
    expect(refined.rev).toBe(artifact.rev + 1);
    expect(refined.status).toBe('draft');
    expect(() => applyPatch(refined, preview.patch)).toThrow('stale patch');
  });

  it('rejects patches with missing targets or no semantic effect', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];

    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'move', id: 'missing', x: 24, y: 24 }] })).toThrow('missing node');
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'move', id: 'n1', x: 10, y: 10 }] })).toThrow('no effect');
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'set', id: 'n1', field: 'label', value: 'Save' }] })).toThrow('no effect');
  });

  it('rejects corrupt or no-effect replacement artifacts before preview', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];

    const identical = structuredClone(artifact);
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: identical }] })).toThrow('no effect');

    const duplicate = structuredClone(artifact);
    duplicate.nodes.push(structuredClone(duplicate.nodes[0]));
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: duplicate }] })).toThrow('duplicate object id');

    const danglingParent = structuredClone(artifact);
    danglingParent.nodes[0].parentId = 'missing-parent';
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: danglingParent }] })).toThrow('dangling parent');

    const danglingEndpoint = structuredClone(artifact);
    danglingEndpoint.edges = [makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 24, y: 24 }, { fromId: 'missing' })];
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: danglingEndpoint }] })).toThrow('dangling endpoint');

    const screened = createArtifact('design');
    screened.nodes = [
      makeNode('screen', 'group', { x: 0, y: 0, width: 390, height: 844 }, { role: 'screen.mobile' }),
      makeNode('child', 'box', { x: 24, y: 24, width: 96, height: 72 }, { parentId: 'screen' })
    ];
    const unsyncedReplacement = structuredClone(screened);
    unsyncedReplacement.nodes[1].parentId = null;
    expect(() => applyPatch(screened, { baseRev: screened.rev, ops: [{ op: 'replaceArtifact', artifact: unsyncedReplacement }] })).toThrow('no effect');
  });

  it('round-trips compact scene reads through replacement patches without manual rehydration', () => {
    const artifact = createArtifact('mobile', 'Compact source', false);
    artifact.nodes = [
      makeNode('screen', 'group', { x: 0, y: 0, width: 390, height: 844 }, { role: 'screen.mobile', label: 'Home' }),
      makeNode('cta', 'box', { x: 24, y: 760, width: 160, height: 44 }, { role: 'button', label: 'Go', parentId: 'screen', rawStroke: [{ x: 24, y: 760, t: 1 }, { x: 184, y: 804, t: 2 }] })
    ];
    artifact.edges = [makeEdge('flow', 'arrow', { x: 104, y: 760 }, { x: 104, y: 844 }, { fromId: 'cta', toId: 'screen', role: 'opens' })];

    const compact = toCompactArtifact(artifact);
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: compact }] })).toThrow('no effect');

    const changed = structuredClone(compact);
    changed.title = 'Compact round trip';
    changed.nodes[1].label = 'Round trip';
    const replaced = applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: changed }] });

    expect(replaced.title).toBe('Compact round trip');
    expect(replaced.nodes[1]).toMatchObject({ id: 'cta', role: 'button', label: 'Round trip', parentId: 'screen' });
    expect(replaced.nodes[1].style).toEqual({ stroke: 'ink', fill: 'paper', strokeWidth: 2 });
    expect(replaced.nodes[1].layout).toEqual({ snapped: false, constraints: [] });
    expect(replaced.nodes[1].rawStroke).toEqual([{ x: 24, y: 760, t: 1 }, { x: 184, y: 804, t: 2 }]);
    expect(replaced.edges[0]).toMatchObject({ id: 'flow', fromId: 'cta', toId: 'screen', direction: 'forward' });
  });

  it('applies note-only replacement as coordination mutation without incrementing visual rev', () => {
    const artifact = createArtifact('design', 'Note replacement', false);
    artifact.rev = 7;
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    artifact.intentNotes = [makeIntentNote('c1', 'make it clearer', 7, { targetIds: ['n1'], status: 'queued' })];
    artifact.metadata.nextNote = 2;

    const replacement = structuredClone(artifact);
    replacement.intentNotes![0].body = 'make it much clearer';
    replacement.intentNotes![0].status = 'interpreting';
    const result = applyPatchWithResult(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: replacement, sourceNoteId: 'c1' }] });

    expect(result.visualChanged).toBe(false);
    expect(result.coordinationChanged).toBe(true);
    expect(result.artifact.rev).toBe(7);
    expect(result.artifact.intentNotes).toHaveLength(1);
    expect(result.artifact.intentNotes![0]).toMatchObject({ id: 'c1', body: 'make it much clearer', status: 'interpreting' });
    expect(result.artifact.metadata.nextNote).toBe(2);
    expect(artifact.intentNotes![0].body).toBe('make it clearer');

    const clearing = structuredClone(toCompactArtifact(result.artifact));
    delete clearing.intentNotes;
    const cleared = applyPatchWithResult(result.artifact, { baseRev: result.artifact.rev, ops: [{ op: 'replaceArtifact', artifact: clearing }] });
    expect(cleared.visualChanged).toBe(false);
    expect(cleared.coordinationChanged).toBe(true);
    expect(cleared.artifact.rev).toBe(7);
    expect(cleared.artifact.intentNotes ?? []).toHaveLength(0);
    expect(cleared.artifact.metadata.nextNote).toBe(2);
  });

  it('allows an otherwise no-visual-change replacement with active note provenance', () => {
    const artifact = createArtifact('design', 'Provenance-only resolution', false);
    artifact.rev = 5;
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    artifact.intentNotes = [makeIntentNote('c1', 'looks correct now', 5, { targetIds: ['n1'], status: 'queued' })];
    artifact.metadata.nextNote = 2;

    const identicalReplacement = structuredClone(artifact);
    const result = applyPatchWithResult(artifact, {
      baseRev: artifact.rev,
      ops: [{ op: 'replaceArtifact', artifact: identicalReplacement, sourceNoteId: 'c1' }]
    });

    expect(result.visualChanged).toBe(false);
    expect(result.coordinationChanged).toBe(false);
    expect(result.artifact.rev).toBe(5);
    expect(result.artifact.intentNotes![0].status).toBe('queued');
  });

  it('increments visual rev once for mixed visual and note replacement', () => {
    const artifact = createArtifact('design', 'Mixed replacement', false);
    artifact.rev = 3;
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    artifact.intentNotes = [makeIntentNote('c1', 'make it clearer', 3, { targetIds: ['n1'] })];
    artifact.metadata.nextNote = 2;

    const replacement = structuredClone(artifact);
    replacement.nodes[0].label = 'Save changes';
    replacement.intentNotes![0].status = 'preview-ready';
    const result = applyPatchWithResult(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] });

    expect(result.visualChanged).toBe(true);
    expect(result.coordinationChanged).toBe(true);
    expect(result.artifact.rev).toBe(4);
    expect(result.artifact.nodes[0].label).toBe('Save changes');
    expect(result.artifact.intentNotes![0].status).toBe('preview-ready');
  });

  it('validates replacement notes and patch note provenance', () => {
    const artifact = createArtifact('design', 'Validation', false);
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    const duplicateTargets = structuredClone(artifact);
    duplicateTargets.nodes[0].label = 'Changed';
    duplicateTargets.intentNotes = [makeIntentNote('c1', 'broken', 0, { targetIds: ['n1', 'n1'] })];
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: duplicateTargets }] })).toThrow(/targetIds contains duplicates/);

    const malformedProvenance = structuredClone(artifact);
    malformedProvenance.nodes[0].label = 'Changed';
    expect(() => applyPatch(artifact, {
      baseRev: artifact.rev,
      ops: [{ op: 'replaceArtifact', artifact: malformedProvenance, sourceNoteId: '  ' }]
    })).toThrow(/sourceNoteId/);

    expect(() => applyPatch(artifact, {
      baseRev: artifact.rev,
      ops: [{ op: 'replaceArtifact', artifact: malformedProvenance, sourceNoteId: 'missing-note' }]
    })).toThrow(/does not match an existing intent note/);

    artifact.intentNotes = [makeIntentNote('c1', 'already done', 0, { targetIds: ['n1'], status: 'applied' })];
    expect(() => applyPatch(artifact, {
      baseRev: artifact.rev,
      ops: [{ op: 'replaceArtifact', artifact: malformedProvenance, sourceNoteId: 'c1' }]
    })).toThrow(/already resolved/);
  });

  it('rejects malformed incremental patch numbers and object schemas without mutating the base artifact', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 24, y: 24 })];
    const before = structuredClone(artifact);

    for (const op of [
      { op: 'move', id: 'n1', x: Number.NaN, y: 24 },
      { op: 'move', id: 'n1', x: 24 },
      { op: 'move', id: 'n1', x: Infinity, y: 24 },
      { op: 'resize', id: 'n1', width: 0, height: 24 },
      { op: 'resize', id: 'n1', width: 24, height: Number.NaN },
      { op: 'resize', id: 'n1', width: 24 }
    ]) {
      expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [op as never] })).toThrow(/finite number|greater than zero/);
    }
    expect(artifact).toEqual(before);

    const validNode = makeNode('n2', 'box', { x: 130, y: 10, width: 96, height: 72 }, { label: 'Added' });
    for (const mutate of [
      (node: any) => { delete node.bounds; },
      (node: any) => { node.bounds.x = Number.NaN; },
      (node: any) => { node.primitive = 'triangle'; },
      (node: any) => { delete node.style; },
      (node: any) => { node.style.strokeWidth = Number.NaN; },
      (node: any) => { delete node.layout; },
      (node: any) => { node.layout.constraints = 'bad'; }
    ]) {
      const node = structuredClone(validNode);
      mutate(node);
      expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addNode', node }] })).toThrow(/addNode|primitive|bounds|style|layout/);
    }

    const validEdge = makeEdge('e2', 'arrow', { x: 10, y: 10 }, { x: 130, y: 10 }, { fromId: 'n1' });
    for (const mutate of [
      (edge: any) => { delete edge.from; },
      (edge: any) => { edge.to.x = Infinity; },
      (edge: any) => { edge.kind = 'curve'; },
      (edge: any) => { delete edge.toId; },
      (edge: any) => { edge.direction = 'backward'; }
    ]) {
      const edge = structuredClone(validEdge);
      mutate(edge);
      expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addEdge', edge }] })).toThrow(/addEdge|endpoint|kind|direction/);
    }
    expect(artifact).toEqual(before);
  });

  it('accepts edge endpoint references and rejects cyclic edge attachments in patches', () => {
    const artifact = createArtifact('design');
    artifact.edges = [makeEdge('e1', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 })];
    const branch = makeEdge('e2', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
      toId: 'e1',
      toAnchor: { x: 0.45, y: 0 }
    });

    const patched = applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addEdge', edge: branch }] });
    expect(patched.edges[1].toId).toBe('e1');

    const cyclic = makeEdge('e3', 'arrow', { x: 0, y: 0 }, { x: 20, y: 20 }, { fromId: 'e3' });
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addEdge', edge: cyclic }] })).toThrow('cyclic edge endpoint');
  });

  it('rejects duplicate cross-namespace ids and dangling references in incremental patches', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 })];
    artifact.edges = [makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 24, y: 24 })];
    const before = structuredClone(artifact);

    const nodeWithEdgeId = makeNode('e1', 'box', { x: 120, y: 10, width: 96, height: 72 });
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addNode', node: nodeWithEdgeId }] })).toThrow('reuses object id e1');

    const edgeWithNodeId = makeEdge('n1', 'arrow', { x: 0, y: 0 }, { x: 24, y: 24 });
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addEdge', edge: edgeWithNodeId }] })).toThrow('reuses object id n1');

    const danglingParent = makeNode('n2', 'box', { x: 120, y: 10, width: 96, height: 72 }, { parentId: 'missing-parent' });
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addNode', node: danglingParent }] })).toThrow('dangling parent');

    const danglingEndpoint = makeEdge('e2', 'arrow', { x: 0, y: 0 }, { x: 24, y: 24 }, { fromId: 'missing-node' });
    expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'addEdge', edge: danglingEndpoint }] })).toThrow('missing endpoint node');

    expect(artifact).toEqual(before);
  });

  it('rejects malformed replacement geometry and schema details', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    const compact = toCompactArtifact(artifact);

    const changed = (mutate: (replacement: any) => void): any => {
      const replacement = structuredClone(compact) as any;
      replacement.nodes[0].label = 'Changed';
      mutate(replacement);
      return replacement;
    };

    const cases: Array<[any, RegExp]> = [
      [changed((replacement) => { replacement.nodes[0].primitive = 'triangle'; }), /primitive/],
      [changed((replacement) => { replacement.nodes[0].bounds.x = Number.NaN; }), /bounds\.x/],
      [changed((replacement) => { replacement.nodes[0].bounds.width = 0; }), /width/],
      [changed((replacement) => { delete replacement.nodes[0].bounds; }), /bounds/],
      [changed((replacement) => { replacement.nodes[0].style = 'bad'; }), /style/],
      [changed((replacement) => { replacement.nodes[0].style = { strokeWidth: Number.NaN }; }), /strokeWidth/],
      [changed((replacement) => { replacement.nodes[0].layout = { constraints: 'bad' }; }), /constraints/],
      [changed((replacement) => { replacement.edges = [{ id: 'e1', kind: 'curve', from: { x: 0, y: 0 }, to: { x: 10, y: 10 } }]; }), /kind/],
      [changed((replacement) => { replacement.edges = [{ id: 'e1', kind: 'arrow', from: { x: Number.NaN, y: 0 }, to: { x: 10, y: 10 } }]; }), /endpoint/],
      [changed((replacement) => { replacement.edges = [{ id: 'e1', kind: 'arrow' }]; }), /endpoint is missing/],
      [changed((replacement) => { replacement.edges = [{ id: 'n1', kind: 'arrow', from: { x: 0, y: 0 }, to: { x: 10, y: 10 } }]; }), /duplicate object id n1/]
    ];

    for (const [replacement, pattern] of cases) {
      expect(() => applyPatch(artifact, { baseRev: artifact.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] })).toThrow(pattern);
    }
  });
});
