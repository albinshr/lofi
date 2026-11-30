import { expect, it } from 'vitest';
import { recognizeStroke } from '../src/recognition';

it('keeps a right-angle annotation rather than replacing both legs with one diagonal', () => {
  const points = [{ x: 640, y: 400, t: 0 }, { x: 640, y: 455, t: 10 }, { x: 790, y: 455, t: 20 }];
  const [result] = recognizeStroke(points);
  expect(result.kind).toBe('path');
  expect(result.points.length).toBeGreaterThan(2);
});
