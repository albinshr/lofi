import { describe, expect, it } from 'vitest';
import { boundsDiagonal, buildSpatialIndex, type SpatialEntry } from '../src/spatial';

function entry(id: string, minX: number, minY: number, maxX: number, maxY: number, order = Number(id.slice(1))): SpatialEntry<string> {
  return { id, bounds: { minX, minY, maxX, maxY }, value: id, order };
}

describe('quadtree spatial index', () => {
  it('returns only entries overlapping the viewport query', () => {
    const index = buildSpatialIndex([
      entry('v1', 0, 0, 100, 100, 0),
      entry('v2', 400, 400, 500, 500, 1),
      entry('v3', -800, -800, -700, -700, 2)
    ]);
    const hits = index.query({ minX: -20, minY: -20, maxX: 120, maxY: 120 });
    expect(hits.map((hit) => hit.id)).toEqual(['v1']);
  });

  it('expands for far world coordinates and preserves query order', () => {
    const far = 1e10;
    const index = buildSpatialIndex([
      entry('v2', far + 200, far, far + 240, far + 40, 2),
      entry('v1', far, far, far + 40, far + 40, 1),
      entry('v3', 0, 0, 20, 20, 3)
    ]);
    const hits = index.query({ minX: far - 10, minY: far - 10, maxX: far + 100, maxY: far + 100 });
    expect(hits.map((hit) => hit.id)).toEqual(['v1']);
  });

  it('subdivides clustered entries instead of degrading to one bucket', () => {
    const entries = Array.from({ length: 80 }, (_, index) => entry(`v${index}`, index * 2, index * 2, index * 2 + 1, index * 2 + 1, index));
    const index = buildSpatialIndex(entries);
    const hits = index.query({ minX: 40, minY: 40, maxX: 43, maxY: 43 });
    expect(hits.map((hit) => hit.id)).toEqual(['v20', 'v21']);
  });
});

describe('LOD bounds helpers', () => {
  it('measures screen-space diagonal inputs for sub-pixel culling', () => {
    expect(boundsDiagonal({ minX: 0, minY: 0, maxX: 3, maxY: 4 })).toBe(5);
  });
});
