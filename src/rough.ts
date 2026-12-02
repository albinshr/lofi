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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function squircleInkAmplitude(size: number): number {
  if (size < 1) return 0;
  return Math.min(0.45, Math.max(0.18, size * 0.004));
}

function squircleOutlinePoints(bounds: Bounds, radius: number, smoothing: number): Point[] {
  const left = bounds.x;
  const top = bounds.y;
  const right = bounds.x + bounds.width;
  const bottom = bounds.y + bounds.height;
  const cornerRadius = clamp(Math.min(radius, bounds.width / 2, bounds.height / 2), 0, Math.min(bounds.width, bounds.height) / 2);
  if (cornerRadius < 0.25) {
    return [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom }
    ];
  }

  const exponent = 2 + 4 * clamp(smoothing, 0, 100) / 100;
  const power = 2 / exponent;
  const samples = clamp(Math.ceil(cornerRadius / 2), 8, 18);
  const points: Point[] = [{ x: left + cornerRadius, y: top }];

  const addStraight = (to: Point): void => {
    const from = points[points.length - 1];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < 0.01) return;
    const steps = Math.max(1, Math.ceil(length / 36));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      points.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    }
  };

  const sinPower = (theta: number): number => Math.pow(Math.sin(theta), power);
  const cosPower = (theta: number): number => Math.pow(Math.cos(theta), power);
  const addCorner = (pointAt: (theta: number) => Point, end: Point): void => {
    for (let sample = 1; sample <= samples; sample += 1) {
      if (sample === samples) {
        points.push(end);
      } else {
        points.push(pointAt((sample / samples) * Math.PI / 2));
      }
    }
  };

  addStraight({ x: right - cornerRadius, y: top });
  addCorner(
    (theta) => ({
      x: right - cornerRadius * (1 - sinPower(theta)),
      y: top + cornerRadius * (1 - cosPower(theta))
    }),
    { x: right, y: top + cornerRadius }
  );
  addStraight({ x: right, y: bottom - cornerRadius });
  addCorner(
    (theta) => ({
      x: right - cornerRadius * (1 - cosPower(theta)),
      y: bottom - cornerRadius * (1 - sinPower(theta))
    }),
    { x: right - cornerRadius, y: bottom }
  );
  addStraight({ x: left + cornerRadius, y: bottom });
  addCorner(
    (theta) => ({
      x: left + cornerRadius * (1 - sinPower(theta)),
      y: bottom - cornerRadius * (1 - cosPower(theta))
    }),
    { x: left, y: bottom - cornerRadius }
  );
  addStraight({ x: left, y: top + cornerRadius });
  addCorner(
    (theta) => ({
      x: left + cornerRadius * (1 - cosPower(theta)),
      y: top + cornerRadius * (1 - sinPower(theta))
    }),
    { x: left + cornerRadius, y: top }
  );

  return points;
}

function roughClosedOutlinePoints(points: Point[], seed: number, amplitude: number): Point[] {
  if (amplitude <= 0 || points.length < 3) return points;
  const lengths = [0];
  for (let index = 1; index <= points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index % points.length];
    lengths.push(lengths[index - 1] + Math.hypot(current.x - previous.x, current.y - previous.y));
  }
  const total = lengths[lengths.length - 1] || 1;
  const phase1 = unitNoise(seed, 11) * Math.PI * 2;
  const phase2 = unitNoise(seed, 12) * Math.PI * 2;
  const phase3 = unitNoise(seed, 13) * Math.PI * 2;
  const phaseAlong = unitNoise(seed, 14) * Math.PI * 2;

  return points.map((point, index) => {
    const before = points[(index - 1 + points.length) % points.length];
    const after = points[(index + 1) % points.length];
    const tx = after.x - before.x;
    const ty = after.y - before.y;
    const length = Math.hypot(tx, ty) || 1;
    const ux = tx / length;
    const uy = ty / length;
    const t = lengths[index] / total;
    const undulation =
      Math.sin(t * Math.PI * 2 + phase1) * 0.58 +
      Math.sin(t * Math.PI * 4 + phase2) * 0.27 +
      Math.sin(t * Math.PI * 6 + phase3) * 0.15;
    const jitter = noise(seed, index + 120) * 0.18;
    const offset = amplitude * (undulation + jitter);
    const along = amplitude * 0.12 * Math.sin(t * Math.PI * 6 + phaseAlong);
    return {
      x: point.x - uy * offset + ux * along,
      y: point.y + ux * offset + uy * along
    };
  });
}

export function continuousSquirclePath(bounds: Bounds, radius = 12, smoothing = 62): string {
  return linearPath(squircleOutlinePoints(bounds, radius, smoothing), true);
}

export function roughSquirclePath(bounds: Bounds, seedInput: string, radius = 12, smoothing = 62, roughness = 1): string {
  const seed = hashString(`squircle:${seedInput}`);
  const amplitude = squircleInkAmplitude(Math.min(bounds.width, bounds.height)) * roughness;
  const exact = squircleOutlinePoints(bounds, radius, smoothing);
  return smoothPath(roughClosedOutlinePoints(exact, seed, amplitude), true);
}

export function roughLinePath(from: Point, to: Point, seedInput: string): string {
  const seed = hashString(`line:${seedInput}`);
  const amplitude = amplitudeFor(Math.hypot(to.x - from.x, to.y - from.y));
  return smoothPath(roughSegmentPoints(from, to, seed, amplitude));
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
