import { describe, expect, it } from 'vitest';
import { applyPatch, buildMockRefinement } from '../src/agent';
import { createArtifact, makeEdge, makeNode } from '../src/scene';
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
});
