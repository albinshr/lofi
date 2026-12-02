import { describe, expect, it } from 'vitest';
import { normalizeImportedScene } from '../src/sceneimport';

describe('normalizeImportedScene', () => {
  it('expands a minimal compact scene with valid defaults', () => {
    const artifact = normalizeImportedScene({
      title: 'Login screen',
      template: 'mobile',
      nodes: [
        { id: 'headline', type: 'text', role: 'doc.title', label: 'Welcome back', x: 24, y: 96, width: 240, height: 32 },
        { id: 'email', role: 'input', label: 'Email', x: 24, y: 160, width: 342, height: 44 },
        { id: 'go', role: 'button', label: 'Sign in', x: 24, y: 232, width: 160, height: 44 }
      ],
      edges: [{ fromId: 'email', toId: 'go' }]
    });

    expect(artifact.title).toBe('Login screen');
    expect(artifact.nodes).toHaveLength(3);
    const email = artifact.nodes.find((node) => node.id === 'email');
    expect(email).toBeDefined();
    expect(email?.style.strokeWidth).toBe(2);
    expect(email?.primitive).toBe('box');
    expect(email?.source).toBe('agent');
    expect(email?.bounds).toEqual({ x: 24, y: 160, width: 342, height: 44 });

    const edge = artifact.edges[0];
    expect(edge.fromId).toBe('email');
    expect(edge.toId).toBe('go');
    expect(edge.from.x).toBe(24 + 342);
    expect(edge.to.x).toBe(24);
  });

  it('assigns ids when missing and keeps counters clear of numeric suffixes', () => {
    const artifact = normalizeImportedScene({
      nodes: [
        { x: 0, y: 0, width: 100, height: 100 },
        { id: 'n7', x: 120, y: 0, width: 100, height: 100 }
      ]
    });
    const ids = artifact.nodes.map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(artifact.metadata.nextNode).toBeGreaterThan(7);
  });

  it('rejects scenes without nodes and nodes without geometry', () => {
    expect(() => normalizeImportedScene({ nodes: [] })).toThrow(/at least one node/);
    expect(() => normalizeImportedScene({ nodes: [{ label: 'x' }] })).toThrow(/numeric x, y, width/);
    expect(() => normalizeImportedScene({ nodes: [{ x: 0, y: 0, width: 0, height: 10 }] })).toThrow(/at least 1/);
  });

  it('falls back to box for unknown primitives and drops dangling parents', () => {
    const artifact = normalizeImportedScene({
      nodes: [
        { id: 'a', primitive: 'octagon', x: 0, y: 0, width: 40, height: 40, parentId: 'ghost' }
      ]
    });
    expect(artifact.nodes[0].primitive).toBe('box');
    expect(artifact.nodes[0].parentId).toBeNull();
  });

  it('accepts a bounds object as an alternative to flat geometry', () => {
    const artifact = normalizeImportedScene({
      nodes: [{ id: 'b', bounds: { x: 5, y: 6, width: 70, height: 80 } }]
    });
    expect(artifact.nodes[0].bounds).toEqual({ x: 5, y: 6, width: 70, height: 80 });
  });

  it('preserves explicit z-order for reconstructed image scenes', () => {
    const artifact = normalizeImportedScene({
      nodes: [
        { id: 'back', zIndex: 1, x: 0, y: 0, width: 100, height: 100 },
        { id: 'front', zIndex: 2, x: 20, y: 20, width: 40, height: 40 }
      ]
    });
    expect(artifact.nodes.map((node) => node.zIndex)).toEqual([1, 2]);
  });

  it('skips floating edges with no endpoints instead of corrupting the scene', () => {
    const artifact = normalizeImportedScene({
      nodes: [{ id: 'a', x: 0, y: 0, width: 10, height: 10 }],
      edges: [{ role: 'depends-on' }]
    });
    expect(artifact.edges).toHaveLength(0);
  });

  it('accepts explicit corner radius and smoothing tokens', () => {
    const artifact = normalizeImportedScene({
      nodes: [{ id: 'card', role: 'card', x: 0, y: 0, width: 240, height: 160, cornerRadius: 24, cornerSmoothing: 82 }]
    });
    expect(artifact.nodes[0].style.cornerRadius).toBe(24);
    expect(artifact.nodes[0].style.cornerSmoothing).toBe(82);
  });

});
