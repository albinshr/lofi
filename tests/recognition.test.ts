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

function wavePoints(x: number, y: number, width: number, amplitude: number, cycles: number): Point[] {
  return Array.from({ length: 65 }, (_, index) => {
    const t = index / 64;
    return {
      x: x + width * t,
      y: y + Math.sin(t * Math.PI * 2 * cycles) * amplitude
    };
  });
}

function stackedHorizontalPoints(x: number, y: number, width: number, gap: number, rows: number): Point[] {
  const points: Point[] = [];
  for (let row = 0; row < rows; row += 1) {
    const rowY = y + row * gap;
    const leftToRight = row % 2 === 0;
    const start = { x: leftToRight ? x : x + width, y: rowY };
    const end = { x: leftToRight ? x + width : x, y: rowY };
    points.push(...linePoints(start, end, 14).slice(points.length ? 1 : 0));
    if (row < rows - 1) {
      const nextX = leftToRight ? x + width : x;
      points.push(...linePoints(end, { x: nextX, y: rowY + gap }, 5).slice(1));
    }
  }
  return points;
}

function caretPoints(x: number, y: number, width: number, height: number): Point[] {
  return [
    ...linePoints({ x, y }, { x: x + width / 2, y: y + height }, 8),
    ...linePoints({ x: x + width / 2, y: y + height }, { x: x + width, y }, 8).slice(1)
  ];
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

  it('marks square, rectangle, and circle results with user-facing components', () => {
    expect(recognizeStroke(stroke(rectanglePoints(20, 20, 100, 96, 0)))[0]).toMatchObject({ component: 'square', primitive: 'box' });
    expect(recognizeStroke(stroke(rectanglePoints(20, 20, 160, 88, 0)))[0]).toMatchObject({ component: 'rectangle', primitive: 'box' });
    expect(recognizeStroke(stroke(circlePoints(120, 120, 44)))[0]).toMatchObject({ component: 'circle', primitive: 'ellipse' });
  });

  it('recognizes large viewport-ratio rectangles as screen frames', () => {
    const [mobile] = recognizeStroke(stroke(rectanglePoints(40, 40, 390, 844, 0)));
    expect(mobile).toMatchObject({ component: 'screen_frame', primitive: 'group', role: 'screen.mobile' });

    const [tablet] = recognizeStroke(stroke(rectanglePoints(40, 40, 834, 1112, 0)));
    expect(tablet).toMatchObject({ component: 'screen_frame', primitive: 'group', role: 'screen.tablet' });

    const [desktop] = recognizeStroke(stroke(rectanglePoints(40, 40, 960, 620, 0)));
    expect(desktop).toMatchObject({ component: 'screen_frame', primitive: 'group', role: 'screen.desktop' });
  });

  it('uses size and aspect thresholds for buttons, inputs, checkboxes, and radios', () => {
    expect(recognizeStroke(stroke(rectanglePoints(20, 20, 128, 44, 0)))[0]).toMatchObject({ component: 'button', role: 'button' });
    expect(recognizeStroke(stroke(rectanglePoints(20, 20, 240, 44, 0)))[0]).toMatchObject({ component: 'text_input', role: 'input' });
    expect(recognizeStroke(stroke(rectanglePoints(20, 20, 22, 21, 0)))[0]).toMatchObject({ component: 'checkbox', role: 'checkbox', state: 'unchecked' });
    expect(recognizeStroke(stroke(circlePoints(40, 40, 9)))[0]).toMatchObject({ component: 'radio_button', role: 'radio', state: 'unselected' });
  });

  it('snaps line endpoints to the dominant horizontal or vertical axis', () => {
    const [horizontal] = recognizeStroke(stroke(linePoints({ x: 20, y: 30 }, { x: 180, y: 36 }, 24)));
    expect(horizontal.from).toEqual({ x: 20, y: 30 });
    expect(horizontal.to).toEqual({ x: 180, y: 30 });

    const [vertical] = recognizeStroke(stroke(linePoints({ x: 40, y: 20 }, { x: 46, y: 180 }, 24)));
    expect(vertical.to).toEqual({ x: 40, y: 180 });
  });

  it('recognizes a smooth horizontal copy wave as a text block', () => {
    const [result] = recognizeStroke(stroke(wavePoints(40, 200, 180, 10, 2.5)));
    expect(result).toMatchObject({ component: 'text_block', primitive: 'text', role: 'text.block' });
  });

  it('recognizes three short connected horizontal copy lines as a menu icon', () => {
    const [result] = recognizeStroke(stroke(stackedHorizontalPoints(40, 100, 36, 10, 3)));
    expect(result).toMatchObject({ component: 'menu_icon', primitive: 'box', role: 'menu' });
  });

  it('keeps a standalone caret as ink while exposing caret evidence for composition', () => {
    const [result] = recognizeStroke(stroke(caretPoints(80, 100, 16, 10)));
    expect(result.kind).toBe('path');
    expect(result.features.caret).toBeGreaterThanOrEqual(0.55);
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
