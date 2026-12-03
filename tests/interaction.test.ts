import { describe, expect, it } from 'vitest';
import { MIN_ZOOM, screenToWorld, viewportWorldBounds, worldRebaseOffset, worldToScreen, zoomCameraAt, zoomFactorFromWheel } from '../src/camera';
import { simplifyPoints } from '../src/geometry';
import { adaptiveSmoothStrokePoint, correctNodePrimitive } from '../src/interaction';
import { createArtifact, makeNode } from '../src/scene';

describe('adaptive stroke smoothing', () => {
  it('dampens small slow-movement jitter', () => {
    const next = adaptiveSmoothStrokePoint({ x: 101, y: 100 }, { x: 100, y: 100 });
    expect(next.x).toBeCloseTo(100.35, 5);
    expect(next.y).toBe(100);
  });

  it('tracks fast deliberate movement closely', () => {
    const next = adaptiveSmoothStrokePoint({ x: 130, y: 100 }, { x: 100, y: 100 });
    expect(next.x).toBeCloseTo(123.4, 5);
    expect(next.y).toBe(100);
  });
});

describe('infinite camera math', () => {
  it('keeps the cursor world anchor pinned while zooming', () => {
    const viewport = { width: 800, height: 600 };
    const camera = { x: 100, y: -40, zoom: 2 };
    const pointer = { x: 510, y: 230 };
    const before = screenToWorld(pointer, camera, viewport);
    const zoomed = zoomCameraAt(camera, pointer, 8, viewport);
    const after = worldToScreen(before, zoomed, viewport);
    expect(after.x).toBeCloseTo(pointer.x, 10);
    expect(after.y).toBeCloseTo(pointer.y, 10);
  });

  it('keeps finite coordinates at extreme zoom limits', () => {
    const viewport = { width: 800, height: 600 };
    const pointer = { x: 400, y: 300 };
    const deep = zoomCameraAt({ x: 0, y: 0, zoom: 1 }, pointer, 1e20, viewport);
    const distant = zoomCameraAt({ x: 0, y: 0, zoom: 1 }, pointer, 1e-20, viewport);
    expect(deep.zoom).toBe(1e12);
    expect(MIN_ZOOM).toBe(0.01);
    expect(distant.zoom).toBe(MIN_ZOOM);
    for (const camera of [deep, distant]) {
      const bounds = viewportWorldBounds(camera, viewport);
      expect(Number.isFinite(bounds.minX)).toBe(true);
      expect(Number.isFinite(bounds.maxY)).toBe(true);
    }
  });

  it('zooms exponentially from wheel delta while bounding each event step', () => {
    expect(zoomFactorFromWheel(-10)).toBeCloseTo(Math.exp(0.1), 8);
    expect(zoomFactorFromWheel(10)).toBeCloseTo(Math.exp(-0.1), 8);
    expect(zoomFactorFromWheel(-20) / zoomFactorFromWheel(-10)).toBeGreaterThan(1.02);
    expect(zoomFactorFromWheel(-1000)).toBe(1.2);
    expect(zoomFactorFromWheel(1000)).toBe(1 / 1.2);
  });

  it('normalizes line and page wheel deltas before zooming', () => {
    expect(zoomFactorFromWheel(-1, 1)).toBeCloseTo(zoomFactorFromWheel(-16, 0), 8);
    expect(zoomFactorFromWheel(-1, 2)).toBeCloseTo(zoomFactorFromWheel(-400, 0), 8);
    expect(zoomFactorFromWheel(0)).toBe(1);
    expect(zoomFactorFromWheel(Number.NaN)).toBe(1);
  });

  it('requests exact world-origin rebasing only beyond the zoom-dependent precision threshold', () => {
    expect(worldRebaseOffset({ x: 0, y: 0, zoom: 1 })).toEqual({ x: 0, y: 0 });
    expect(worldRebaseOffset({ x: 1e9, y: -1e9, zoom: 1 })).toEqual({ x: 0, y: 0 });
    const shallow = worldRebaseOffset({ x: 5e13, y: -5e13, zoom: 1 });
    expect(shallow).toEqual({ x: 5e13, y: -5e13 });
    expect(worldRebaseOffset({ x: 100, y: 0, zoom: 1e12 })).toEqual({ x: 100, y: 0 });
    expect(worldRebaseOffset({ x: 1, y: 0, zoom: 1e12 })).toEqual({ x: 0, y: 0 });
  });
});

describe('RDP stroke simplification', () => {
  it('removes near-collinear points while preserving endpoints', () => {
    const simplified = simplifyPoints([
      { x: 0, y: 0 },
      { x: 10, y: 0.1 },
      { x: 20, y: 0 }
    ], 0.5);
    expect(simplified).toEqual([{ x: 0, y: 0 }, { x: 20, y: 0 }]);
  });

  it('keeps points needed for curved detail', () => {
    const simplified = simplifyPoints([
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      { x: 20, y: 0 }
    ], 0.5);
    expect(simplified).toHaveLength(3);
  });
});


describe('primitive correction', () => {
  it('restores a corrected shape as a path annotation inside the current bounds', () => {
    const artifact = createArtifact('design', 'test', false);
    const rawStroke = [
      { x: 0, y: 0, t: 1 },
      { x: 100, y: 5, t: 2 },
      { x: 95, y: 100, t: 3 },
      { x: 4, y: 96, t: 4 },
      { x: 0, y: 0, t: 5 }
    ];
    artifact.nodes.push(makeNode('n1', 'box', { x: 200, y: 100, width: 50, height: 50 }, {
      confidence: 0.74,
      rawStroke,
      snapped: true
    }));

    const next = correctNodePrimitive(artifact, 'n1', 'path');
    const corrected = next.nodes.find((node) => node.id === 'n1');

    expect(artifact.nodes[0].primitive).toBe('box');
    expect(corrected?.primitive).toBe('path');
    expect(corrected?.role).toBe('annotation');
    expect(corrected?.confidence).toBe(1);
    expect(corrected?.layout.snapped).toBe(false);
    expect(corrected?.points?.length).toBeGreaterThan(2);
    expect(Math.min(...(corrected?.points ?? []).map((point) => point.x))).toBeGreaterThanOrEqual(200);
    expect(Math.max(...(corrected?.points ?? []).map((point) => point.x))).toBeLessThanOrEqual(250);
  });

  it('corrects a path annotation to a clean primitive without losing the label', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.nodes.push(makeNode('n1', 'path', { x: 10, y: 10, width: 96, height: 96 }, {
      label: 'Service',
      role: 'annotation',
      confidence: 0.5,
      points: [{ x: 10, y: 10 }, { x: 100, y: 100 }],
      rawStroke: [{ x: 10, y: 10, t: 1 }, { x: 100, y: 100, t: 2 }]
    }));

    const corrected = correctNodePrimitive(artifact, 'n1', 'ellipse').nodes[0];

    expect(corrected.primitive).toBe('ellipse');
    expect(corrected.role).toBe('unknown');
    expect(corrected.label).toBe('Service');
    expect(corrected.points).toBeUndefined();
    expect(corrected.layout.snapped).toBe(true);
    expect(corrected.confidence).toBe(1);
  });

  it('corrects a recognized shape to flow and database primitives', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.nodes.push(makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 96 }, {
      rawStroke: [{ x: 10, y: 10, t: 1 }, { x: 100, y: 100, t: 2 }]
    }));

    for (const primitive of ['diamond', 'parallelogram', 'document', 'database'] as const) {
      expect(correctNodePrimitive(artifact, 'n1', primitive).nodes[0].primitive).toBe(primitive);
    }
  });

  it('preserves a user or agent assigned semantic role during correction', () => {
    const artifact = createArtifact('design', 'test', false);
    artifact.nodes.push(makeNode('n1', 'box', { x: 10, y: 10, width: 96, height: 96 }, {
      role: 'database',
      rawStroke: [{ x: 10, y: 10, t: 1 }, { x: 100, y: 100, t: 2 }]
    }));

    expect(correctNodePrimitive(artifact, 'n1', 'ellipse').nodes[0].role).toBe('database');
  });
});
