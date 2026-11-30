import { describe, expect, it } from 'vitest';
import { applyPatch, buildMockRefinement } from '../src/agent';
import { createArtifact, makeEdge, makeNode } from '../src/scene';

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

  it('applies a staged patch exactly once and rejects stale patches', () => {
    const artifact = createArtifact('design');
    artifact.nodes = [makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 72 }, { label: 'Save' })];
    const preview = buildMockRefinement(artifact);
    const refined = applyPatch(artifact, preview.patch);
    expect(refined.rev).toBe(artifact.rev + 1);
    expect(() => applyPatch(refined, preview.patch)).toThrow('stale patch');
  });
});
