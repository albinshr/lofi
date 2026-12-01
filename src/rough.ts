import type { Bounds, Point } from './types';

function hashString(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function noise(seed: number, index: number): number {
  let value = (seed + Math.imul(index + 1, 374761393)) >>> 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177) >>> 0;
  value = (value ^ (value >>> 16)) >>> 0;
  return value / 4294967295 - 0.5;
}

function unitNoise(seed: number, index: number): number {
  return noise(seed, index) + 0.5;
}

function num(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function linearPath(points: Point[], close = false): string {
  if (points.length === 0) return '';
  return `${points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${num(point.x)} ${num(point.y)}`).join(' ')}${close ? ' Z' : ''}`;
}

function smoothPath(points: Point[], close = false): string {
  const input = close ? withoutClosingDuplicate(points) : points;
  if (input.length < 3) return linearPath(points, close);
  const tension = 8;
  let path = `M ${num(input[0].x)} ${num(input[0].y)}`;
  const segmentCount = close ? input.length : input.length - 1;
  for (let index = 0; index < segmentCount; index += 1) {
    const current = input[index];
    const next = input[(index + 1) % input.length];
    const before = close
      ? input[(index - 1 + input.length) % input.length]
      : input[Math.max(0, index - 1)];
    const after = close
      ? input[(index + 2) % input.length]
      : input[Math.min(input.length - 1, index + 2)];
    const control1 = {
      x: current.x + (next.x - before.x) / tension,
      y: current.y + (next.y - before.y) / tension
    };
    const control2 = {
      x: next.x - (after.x - current.x) / tension,
      y: next.y - (after.y - current.y) / tension
    };
    path += ` C ${num(control1.x)} ${num(control1.y)} ${num(control2.x)} ${num(control2.y)} ${num(next.x)} ${num(next.y)}`;
  }
  return `${path}${close ? ' Z' : ''}`;
}

function withoutClosingDuplicate(points: Point[]): Point[] {
  if (points.length < 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  if (first.x !== last.x || first.y !== last.y) return points;
  return points.slice(0, -1);
}

function amplitudeFor(size: number): number {
  if (size < 1) return 0;
  return Math.min(1.8, Math.max(0.45, size * 0.012));
}

function roughSegmentPoints(a: Point, b: Point, seed: number, amplitude: number, spacing = 36): Point[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 2) return [a, b];
  const steps = Math.max(1, Math.ceil(length / spacing));
  const ux = (b.x - a.x) / length;
  const uy = (b.y - a.y) / length;
  const px = -uy;
  const py = ux;
  const phase = unitNoise(seed, 0) * Math.PI * 2;
  const points: Point[] = [a];
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps;
    const bow = Math.sin(t * Math.PI * 2 + phase) * amplitude * 0.28;
    const jitter = noise(seed, step) * 2 * amplitude * 0.62;
    const along = noise(seed, step + 80) * amplitude * 0.55;
    const offset = bow + jitter;
    points.push({
      x: a.x + (b.x - a.x) * t + ux * along + px * offset,
      y: a.y + (b.y - a.y) * t + uy * along + py * offset
    });
  }
  points.push(b);
  return points;
}

function overhang(seed: number, index: number, amplitude: number): number {
  const amount = unitNoise(seed, index);
  if (amount < 0.3) return 0;
  return (0.25 + amount * 0.75) * amplitude * 0.9;
}

export function roughLinePath(from: Point, to: Point, seedInput: string): string {
  const seed = hashString(`line:${seedInput}`);
  const amplitude = amplitudeFor(Math.hypot(to.x - from.x, to.y - from.y));
  return smoothPath(roughSegmentPoints(from, to, seed, amplitude));
}

export function roughRectPath(bounds: Bounds, seedInput: string): string {
  const seed = hashString(`rect:${seedInput}`);
  const amplitude = amplitudeFor(Math.min(bounds.width, bounds.height));
  const corners = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height }
  ].map((point, index) => ({
    x: point.x + noise(seed, 40 + index * 2) * 2 * amplitude,
    y: point.y + noise(seed, 41 + index * 2) * 2 * amplitude
  }));
  const points: Point[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const segment = roughSegmentPoints(corners[index], corners[(index + 1) % corners.length], seed + index * 101, amplitude);
    points.push(...(points.length === 0 ? segment : segment.slice(1)));
  }
  return linearPath(points, true);
}

export function roughRectStrokePaths(bounds: Bounds, seedInput: string, roughness = 1): string[] {
  const seed = hashString(`rect-ink:${seedInput}`);
  const amplitude = amplitudeFor(Math.min(bounds.width, bounds.height)) * roughness;
  const corners = [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    { x: bounds.x, y: bounds.y + bounds.height }
  ];
  const paths: string[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const a = corners[index];
    const b = corners[(index + 1) % corners.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 2) {
      paths.push(linearPath([a, b]));
      continue;
    }
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    const px = -uy;
    const py = ux;
    const startOver = overhang(seed, index * 8 + 1, amplitude);
    const endOver = overhang(seed, index * 8 + 2, amplitude);
    const startSide = noise(seed, index * 8 + 3) * amplitude * 0.8;
    const endSide = noise(seed, index * 8 + 4) * amplitude * 0.8;
    const start = {
      x: a.x - ux * startOver + px * startSide,
      y: a.y - uy * startOver + py * startSide
    };
    const end = {
      x: b.x + ux * endOver + px * endSide,
      y: b.y + uy * endOver + py * endSide
    };
    paths.push(smoothPath(roughSegmentPoints(start, end, seed + index * 101, amplitude, 32)));
  }
  return paths;
}

export function roughEllipsePath(bounds: Bounds, seedInput: string): string {
  const seed = hashString(`ellipse:${seedInput}`);
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const rx = Math.max(1e-12, bounds.width / 2);
  const ry = Math.max(1e-12, bounds.height / 2);
  const amplitude = amplitudeFor(Math.min(bounds.width, bounds.height));
  const samples = Math.max(24, Math.min(56, Math.ceil(Math.max(bounds.width, bounds.height) / 5)));
  const points: Point[] = [];
  for (let index = 0; index < samples; index += 1) {
    const angle = (index / samples) * Math.PI * 2;
    const wobble = noise(seed, index) * 2 * amplitude * 0.72;
    points.push({
      x: cx + Math.cos(angle) * Math.max(1e-12, rx + wobble),
      y: cy + Math.sin(angle) * Math.max(1e-12, ry + wobble)
    });
  }
  return smoothPath(points, true);
}

export function roughArrowheadPath(from: Point, to: Point, seedInput: string): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < 2) return '';
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const px = -uy;
  const py = ux;
  const head = Math.min(12, Math.max(1e-12, length * 0.16));
  const half = head * 0.48;
  const base = { x: to.x - ux * head, y: to.y - uy * head };
  const seed = hashString(`head:${seedInput}`);
  const jitter = noise(seed, 1) * head * 0.075;
  const left = { x: base.x + px * (half + jitter), y: base.y + py * (half + jitter) };
  const right = { x: base.x - px * (half - jitter), y: base.y - py * (half - jitter) };
  return `${curvedHeadSegment(to, left, seed, 2)} ${curvedHeadSegment(to, right, seed, 3)}`;
}

function curvedHeadSegment(tip: Point, end: Point, seed: number, index: number): string {
  const mx = (tip.x + end.x) / 2;
  const my = (tip.y + end.y) / 2;
  const length = Math.max(1, Math.hypot(end.x - tip.x, end.y - tip.y));
  const px = -(end.y - tip.y) / length;
  const py = (end.x - tip.x) / length;
  const bend = noise(seed, index) * 2 * Math.min(1.1, length * 0.08);
  const control = { x: mx + px * bend, y: my + py * bend };
  return `M ${num(tip.x)} ${num(tip.y)} Q ${num(control.x)} ${num(control.y)} ${num(end.x)} ${num(end.y)}`;
}
