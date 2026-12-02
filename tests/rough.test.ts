import { describe, expect, it } from 'vitest';
import { continuousSquirclePath, roughArrowheadPath, roughEllipsePath, roughLinePath, roughSquirclePath } from '../src/rough';

describe('hand-drawn rendering geometry', () => {
  it('is deterministic for the same object id', () => {
    const bounds = { x: 24, y: 24, width: 96, height: 96 };
    expect(roughSquirclePath(bounds, 'n1', 12, 62)).toBe(roughSquirclePath(bounds, 'n1', 12, 62));
    expect(roughEllipsePath(bounds, 'n1')).toBe(roughEllipsePath(bounds, 'n1'));
    expect(roughLinePath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1')).toBe(roughLinePath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1'));
  });

  it('uses closed vector paths for squircles and ellipses', () => {
    const bounds = { x: 24, y: 24, width: 96, height: 96 };
    expect(continuousSquirclePath(bounds, 12, 62)).toMatch(/^M .+ Z$/);
    expect(roughSquirclePath(bounds, 'n1', 12, 62)).toMatch(/^M .+ Z$/);
    expect(roughEllipsePath(bounds, 'n1')).toMatch(/^M .+ Z$/);
  });

  it('draws boxes as one continuous squircle outline rather than independent edge strokes', () => {
    const bounds = { x: 24, y: 24, width: 96, height: 96 };
    const path = roughSquirclePath(bounds, 'n1', 12, 62);
    expect(path.match(/M/g)).toHaveLength(1);
    expect(path).toContain('C');
    expect(path).toContain('Z');
  });

  it('starts continuous corners after the requested radius and changes shape with smoothing', () => {
    const bounds = { x: 24, y: 24, width: 96, height: 96 };
    const circular = continuousSquirclePath(bounds, 20, 0);
    const squircle = continuousSquirclePath(bounds, 20, 85);
    expect(circular).not.toBe(squircle);
    expect(squircle.startsWith('M 44 24')).toBe(true);
  });

  it('keeps rough line endpoints exact and draws an open arrowhead', () => {
    const line = roughLinePath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1');
    expect(line.startsWith('M 0 0')).toBe(true);
    expect(line.endsWith('120 40')).toBe(true);
    expect(roughArrowheadPath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1').split('M')).toHaveLength(3);
  });
});
