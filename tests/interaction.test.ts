import { describe, expect, it } from 'vitest';
import { screenToWorld, viewportWorldBounds, worldRebaseOffset, worldToScreen, zoomCameraAt } from '../src/camera';
import { simplifyPoints } from '../src/geometry';
import { adaptiveSmoothStrokePoint } from '../src/interaction';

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
    expect(distant.zoom).toBe(1e-12);
    for (const camera of [deep, distant]) {
      const bounds = viewportWorldBounds(camera, viewport);
      expect(Number.isFinite(bounds.minX)).toBe(true);
      expect(Number.isFinite(bounds.maxY)).toBe(true);
    }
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
