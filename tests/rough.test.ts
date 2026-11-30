import { describe, expect, it } from 'vitest';
import { roughArrowheadPath, roughEllipsePath, roughLinePath, roughRectPath, roughRectStrokePaths } from '../src/rough';

describe('hand-drawn rendering geometry', () => {
  it('is deterministic for the same object id', () => {
    const bounds = { x: 24, y: 24, width: 96, height: 96 };
    expect(roughRectPath(bounds, 'n1')).toBe(roughRectPath(bounds, 'n1'));
    expect(roughEllipsePath(bounds, 'n1')).toBe(roughEllipsePath(bounds, 'n1'));
    expect(roughLinePath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1')).toBe(roughLinePath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1'));
  });

  it('uses closed vector paths for boxes and ellipses', () => {
    const bounds = { x: 24, y: 24, width: 96, height: 96 };
    expect(roughRectPath(bounds, 'n1')).toMatch(/^M .+ Z$/);
    expect(roughEllipsePath(bounds, 'n1')).toMatch(/^M .+ Z$/);
  });

  it('keeps rough line endpoints exact and draws an open arrowhead', () => {
    const line = roughLinePath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1');
    expect(line.startsWith('M 0 0')).toBe(true);
    expect(line.endsWith('120 40')).toBe(true);
    expect(roughArrowheadPath({ x: 0, y: 0 }, { x: 120, y: 40 }, 'e1').split('M')).toHaveLength(3);
  });

  it('draws rectangle ink as four independent open edge strokes', () => {
    const bounds = { x: 24, y: 24, width: 96, height: 96 };
    const strokes = roughRectStrokePaths(bounds, 'n1');
    expect(strokes).toHaveLength(4);
    expect(strokes.join(' ').match(/M/g)).toHaveLength(4);
    expect(strokes.join(' ')).not.toContain('Z');
  });
});
