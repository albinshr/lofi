import { describe, expect, it } from 'vitest';
import { quantizeSquareSize, recognizeStroke, recognizeStrokeAtZoom } from '../src/recognition';
import type { Point, StrokePoint } from '../src/types';

function stroke(points: Point[]): StrokePoint[] {
  return points.map((point, index) => ({ ...point, t: index * 16 }));
}

function linePoints(a: Point, b: Point, count: number): Point[] {
  return Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
}

function rectanglePoints(x: number, y: number, width: number, height: number, wobble = 2): Point[] {
  const points: Point[] = [];
  const addLine = (a: Point, b: Point, count: number) => {
    for (const point of linePoints(a, b, count).slice(points.length ? 1 : 0)) {
      const noise = Math.sin(points.length * 1.7) * wobble;
      points.push({ x: point.x + noise, y: point.y - noise });
    }
  };
  addLine({ x, y }, { x: x + width, y }, 9);
  addLine({ x: x + width, y }, { x: x + width, y: y + height }, 9);
  addLine({ x: x + width, y: y + height }, { x, y: y + height }, 9);
  addLine({ x, y: y + height }, { x, y }, 9);
  return points;
}

function circlePoints(cx: number, cy: number, radiusX: number, radiusY = radiusX): Point[] {
  return Array.from({ length: 49 }, (_, index) => {
    const angle = (index / 48) * Math.PI * 2;
    return {
      x: cx + Math.cos(angle) * radiusX + Math.sin(index * 1.3),
      y: cy + Math.sin(angle) * radiusY + Math.cos(index * 1.1)
    };
  });
}

function imagePlaceholderPoints(x: number, y: number, width: number, height: number): Point[] {
  const points: Point[] = [];
  const addLine = (a: Point, b: Point, count: number) => {
    for (const point of linePoints(a, b, count).slice(points.length ? 1 : 0)) {
      points.push({ x: point.x + Math.sin(points.length) * 0.8, y: point.y + Math.cos(points.length) * 0.8 });
    }
  };
  addLine({ x, y }, { x: x + width, y }, 7);
  addLine({ x: x + width, y }, { x: x + width, y: y + height }, 5);
  addLine({ x: x + width, y: y + height }, { x, y: y + height }, 7);
  addLine({ x, y: y + height }, { x, y }, 5);
  addLine({ x, y }, { x: x + width, y: y + height }, 8);
  addLine({ x: x + width, y: y + height }, { x: x + width, y }, 5);
  addLine({ x: x + width, y }, { x, y: y + height }, 8);
  addLine({ x, y: y + height }, { x, y }, 5);
  return points;
}

describe('shape recognition fixtures', () => {
  it('recognizes a clear square-like stroke as one box', () => {
    const results = recognizeStroke(stroke(rectanglePoints(100, 100, 103, 97)));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('box');
    expect(results[0].confidence).toBeGreaterThanOrEqual(0.7);
    expect(results[0].margin).toBeGreaterThanOrEqual(0.15);
  });

  it('keeps a clear shape as an editable path when snapping is disabled', () => {
    const [result] = recognizeStroke(stroke(rectanglePoints(100, 100, 103, 97, 0)), { snap: false });
    expect(result.kind).toBe('path');
    expect(result.points.length).toBeGreaterThan(4);
  });


  it('recognizes the same screen-size box at deep zoom using world coordinates', () => {
    const zoom = 8;
    const canonical = rectanglePoints(0, 0, 100, 100, 0);
    const world = canonical.map((point) => ({ x: 1000 + point.x / zoom, y: -2000 + point.y / zoom }));
    const [result] = recognizeStrokeAtZoom(stroke(world), zoom);
    expect(result.kind).toBe('box');
    expect(result.bounds.width * zoom).toBeCloseTo(96, 5);
    expect(result.bounds.height * zoom).toBeCloseTo(96, 5);
  });

  it('quantizes 103×97 square-like input to 96×96', () => {
    const [result] = recognizeStroke(stroke(rectanglePoints(100, 100, 103, 97, 0)));
    expect(result.bounds.width).toBe(96);
    expect(result.bounds.height).toBe(96);
  });

  it('quantizes 138×142 square-like input to 144×144', () => {
    const [result] = recognizeStroke(stroke(rectanglePoints(100, 100, 138, 142, 0)));
    expect(result.bounds.width).toBe(144);
    expect(result.bounds.height).toBe(144);
  });

  it('recognizes a slanted closed rectangle-like stroke as a box', () => {
    const a = { x: 184, y: 195 };
    const b = { x: 376, y: 178 };
    const c = { x: 412, y: 283 };
    const d = { x: 185, y: 309 };
    const points = [
      ...linePoints(a, b, 14),
      ...linePoints(b, c, 10).slice(1),
      ...linePoints(c, d, 14).slice(1),
      ...linePoints(d, a, 10).slice(1)
    ];
    const [result] = recognizeStroke(stroke(points));
    expect(result.kind).toBe('box');
    expect(result.confidence).toBeGreaterThanOrEqual(0.7);
    expect(result.margin).toBeGreaterThanOrEqual(0.15);
  });

  it('recognizes a clear circle as one ellipse', () => {
    const results = recognizeStroke(stroke(circlePoints(160, 160, 52)));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('ellipse');
    expect(results[0].bounds.width).toBe(results[0].bounds.height);
  });

  it('snaps a messy four-sided closed stroke to its closest box shape', () => {
    const results = recognizeStroke(stroke(rectanglePoints(100, 100, 130, 92, 5)));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('box');
  });

  it('snaps a lumpy closed circular stroke to its closest ellipse shape', () => {
    const points = circlePoints(200, 200, 55).map((point, index) => ({
      x: point.x + Math.sin(index * 1.9) * 4,
      y: point.y + Math.cos(index * 0.7) * 3
    }));
    const results = recognizeStroke(stroke(points));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('ellipse');
  });

  it('recognizes a straight open stroke as one line edge candidate', () => {
    const results = recognizeStroke(stroke(linePoints({ x: 20, y: 30 }, { x: 180, y: 36 }, 24)));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('line');
  });

  it('recognizes a line with an end barb as one arrow edge candidate', () => {
    const body = linePoints({ x: 20, y: 100 }, { x: 180, y: 100 }, 28);
    const barb = linePoints({ x: 180, y: 100 }, { x: 160, y: 84 }, 9).slice(1);
    const results = recognizeStroke(stroke([...body, ...barb]));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('arrow');
    expect(results[0].to).toEqual({ x: 180, y: 100 });
  });

  it('recognizes a long arrow with a fixed-size end barb', () => {
    const body = linePoints({ x: 100, y: 100 }, { x: 700, y: 100 }, 48);
    const barb = linePoints({ x: 700, y: 100 }, { x: 680, y: 84 }, 8).slice(1);
    const results = recognizeStroke(stroke([...body, ...barb]));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('arrow');
  });

  it('keeps an ambiguous scribble as an annotation path', () => {
    const scribble = Array.from({ length: 70 }, (_, index) => ({
      x: 100 + index * 2 + Math.sin(index * 2.4) * 22,
      y: 100 + Math.cos(index * 1.7) * 34 + Math.sin(index * 0.4) * 12
    }));
    const results = recognizeStroke(stroke(scribble));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('path');
    expect(results[0].points.length).toBeGreaterThan(1);
  });

  it('keeps writing-like zigzag input as an annotation path', () => {
    const zigzag = Array.from({ length: 30 }, (_, index) => ({ x: 40 + index * 7, y: 300 + (index % 2 ? 30 : 0) }));
    const [result] = recognizeStroke(stroke(zigzag));
    expect(result.kind).toBe('path');
  });

  it('keeps a chaotic closed scribble as an annotation path', () => {
    const points = Array.from({ length: 70 }, (_, index) => {
      const angle = (index / 69) * Math.PI * 2;
      const radius = 55 + Math.sin(index * 3.7) * 24 + Math.cos(index * 1.3) * 12;
      return {
        x: 200 + Math.cos(angle) * radius + Math.sin(index * 2.1) * 8,
        y: 200 + Math.sin(angle) * radius + Math.cos(index * 1.9) * 8
      };
    });
    const [result] = recognizeStroke(stroke(points));
    expect(result.kind).toBe('path');
  });

  it('recognizes a one-stroke box with diagonals as an image placeholder', () => {
    const results = recognizeStroke(stroke(imagePlaceholderPoints(100, 100, 120, 88)));
    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('image');
  });

  it('is deterministic for the same input stroke', () => {
    const input = stroke(rectanglePoints(100, 100, 103, 97));
    expect(recognizeStroke(input)).toEqual(recognizeStroke(input));
  });

  it('never creates more than one primitive from one stroke', () => {
    const inputs = [
      rectanglePoints(20, 20, 100, 100),
      circlePoints(120, 120, 50),
      linePoints({ x: 0, y: 0 }, { x: 100, y: 0 }, 10),
      [...linePoints({ x: 0, y: 0 }, { x: 100, y: 0 }, 10), { x: 85, y: -12 }]
    ];
    for (const input of inputs) expect(recognizeStroke(stroke(input)).length).toBeLessThanOrEqual(1);
  });
});

describe('24px square quantization', () => {
  it('uses the nearest 24px increment', () => {
    expect(quantizeSquareSize(103, 97)).toBe(96);
    expect(quantizeSquareSize(138, 142)).toBe(144);
  });

  it('enforces the 24px minimum', () => {
    expect(quantizeSquareSize(8, 10)).toBe(24);
  });
});
