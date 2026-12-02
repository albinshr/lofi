import { boundsFromPoints, distance, distanceToSegment, roundBounds } from './geometry';
import type { Bounds, Point, Primitive, StrokePoint } from './types';

export type RecognitionKind = 'box' | 'ellipse' | 'image' | 'line' | 'arrow' | 'text' | 'path';
export type RecognitionComponent =
  | 'screen_frame'
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'line'
  | 'image_placeholder'
  | 'text_label'
  | 'text_block'
  | 'button'
  | 'text_input'
  | 'dropdown'
  | 'checkbox'
  | 'radio_button'
  | 'toggle_switch'
  | 'menu_icon'
  | 'arrow'
  | 'annotation';

export interface RecognitionResult {
  kind: RecognitionKind;
  component: RecognitionComponent;
  primitive?: Primitive;
  role?: string;
  state?: string;
  confidence: number;
  margin: number;
  bounds: Bounds;
  points: Point[];
  from?: Point;
  to?: Point;
  rawStroke: StrokePoint[];
  features: {
    closed: boolean;
    straightness: number;
    closure: number;
    corners: number;
    vertices: number;
    hullRatio: number;
    rectangleFit: number;
    arrowHook: number;
    pathLength: number;
    crossings: number;
    copyRows: number;
    caret: number;
  };
}

interface Candidate {
  kind: RecognitionKind;
  score: number;
  from?: Point;
  to?: Point;
}

const SNAP_CONFIDENCE = 0.62;
const SNAP_MARGIN = 0.08;

export function quantizeQuantum(value: number, quantum: number, minimum = quantum): number {
  return Math.max(minimum, Math.round(value / quantum) * quantum);
}

export function quantizeSquareSize(width: number, height: number): number {
  return quantizeQuantum((width + height) / 2, 24, 24);
}

export function isSquareish(width: number, height: number): boolean {
  if (height === 0) return false;
  const ratio = width / height;
  return ratio >= 0.75 && ratio <= 1.33;
}

export function recognizeStroke(input: StrokePoint[], options: { snap?: boolean } = {}): RecognitionResult[] {
  const cleaned = dedupePoints(input);
  if (cleaned.length < 2) return [];
  const rawStroke = cleaned.map((point) => ({ ...point }));
  const points = resample(cleaned, 64);
  const bounds = boundsFromPoints(points);
  const diag = Math.max(1, Math.hypot(bounds.width, bounds.height));
  const pathLength = polylineLength(points);
  if (pathLength < 8) return [annotationResult(points, bounds, rawStroke, 1, 1, baseFeatures(points, bounds))];

  const endDistance = distance(points[0], points[points.length - 1]);
  const straightness = endDistance / pathLength;
  const closure = Math.max(0, 1 - endDistance / Math.max(18, diag * 0.35));
  const endRatio = endDistance / pathLength;
  const closed = closure >= 0.45 && endRatio <= 0.28;
  const nearlyClosed = closed || closure >= 0.2;
  const simplified = rdp(points, Math.max(2, diag * 0.035));
  const vertices = Math.max(0, simplified.length - (closed ? 1 : 0));
  const corners = countSharpCorners(simplified, closed);
  const hull = convexHull(points);
  const hullArea = polygonArea(hull);
  const hullRatio = hullArea / Math.max(1, bounds.width * bounds.height);
  const rotatedHullArea = minimumRotatedRectangleArea(hull);
  const rectangleFit = rotatedHullArea > 0 ? clamp(hullArea / rotatedHullArea, 0, 1) : 0;
  const hook = detectArrowHook(cleaned);
  const crossings = countSelfIntersections(points);
  const copyRows = countCopyRows(points, bounds);
  const caret = detectCaretScore(points, bounds);
  const directionChanges = countDirectionChanges(points);

  const features = {
    closed,
    straightness: round2(straightness),
    closure: round2(closure),
    corners,
    vertices,
    hullRatio: round2(hullRatio),
    rectangleFit: round2(rectangleFit),
    arrowHook: round2(hook.score),
    pathLength: Math.round(pathLength),
    crossings,
    copyRows,
    caret: round2(caret)
  };

  const candidates: Candidate[] = [];
  if (nearlyClosed && bounds.width >= 16 && bounds.height >= 16) {
    const cornerEvidence = corners <= 4 ? corners / 4 : clamp((8 - corners) / 4, 0, 1);
    const rectangleEvidence = clamp((rectangleFit - 0.82) / 0.14, 0, 1);
    const vertexEvidence = vertices >= 3 && vertices <= 6 ? 1 : vertices <= 8 ? 0.45 : 0;
    const boxScore = 0.28 * closure + 0.3 * cornerEvidence + 0.25 * rectangleEvidence + 0.17 * vertexEvidence;
    const smoothEvidence = clamp((vertices - 4) / 5, 0, 1);
    const ellipseEvidence = clamp((0.9 - hullRatio) / 0.18, 0, 1);
    const lowCornerEvidence = clamp((3 - corners) / 3, 0, 1);
    const ellipseScore = 0.3 * closure + 0.25 * smoothEvidence + 0.25 * ellipseEvidence + 0.2 * lowCornerEvidence;
    const imageScore = closed && crossings >= 2 && crossings <= 24 && hullRatio > 0.62 && rectangleFit > 0.72 && vertices <= 24 && corners <= 14
      ? clamp(0.58 + Math.min(0.3, crossings * 0.06) + closure * 0.15, 0, 1)
      : 0;
    candidates.push({ kind: 'box', score: boxScore });
    candidates.push({ kind: 'ellipse', score: ellipseScore });
    if (imageScore > 0) candidates.push({ kind: 'image', score: imageScore });
  }

  if (!closed) {
    // Endpoint distance alone can make a long, bent annotation look straight.
    const lineTolerance = Math.max(3, endDistance * 0.1);
    const fitsLine = points.every((point) => distanceToSegment(point, points[0], points[points.length - 1]) <= lineTolerance);
    const straightLineScore = straightness >= 0.72 && fitsLine ? 0.38 + straightness * 0.46 : 0;
    const lineScore = straightLineScore * (hook.score > 0 ? 1 - hook.score * 0.65 : 1);
    const arrowScore = hook.score > 0 ? 0.36 + hook.score * 0.42 + hook.bodyStraightness * 0.18 : 0;
    if (lineScore > 0) candidates.push({ kind: 'line', score: lineScore, from: points[0], to: points[points.length - 1] });
    if (arrowScore > 0) candidates.push({ kind: 'arrow', score: arrowScore, from: points[0], to: hook.tip });
  }

  const ambiguity = directionChanges / Math.max(1, points.length - 2);
  const pathScore = clamp(0.44 + ambiguity * 0.5 + (1 - straightness) * 0.12, 0, 0.92);
  const shapeCandidates = candidates.sort((a, b) => b.score - a.score);
  const winner = shapeCandidates[0];
  const second = shapeCandidates[1] ?? { kind: 'path' as const, score: 0 };
  const margin = winner ? winner.score - second.score : 0;

  if (options.snap !== false) {
    const openComponent = detectOpenStrokeComponent(points, bounds, features, directionChanges);
    if (openComponent && openComponent.score >= 0.72 && openComponent.score >= (winner?.score ?? 0) + 0.04) {
      return [{
        kind: openComponent.kind,
        component: openComponent.component,
        primitive: openComponent.primitive,
        role: openComponent.role,
        state: openComponent.state,
        confidence: round2(openComponent.score),
        margin: round2(openComponent.score - (winner?.score ?? 0)),
        bounds: snapRecognizedBounds(openComponent.kind, bounds),
        points: [],
        rawStroke,
        features
      }];
    }
  }

  if (options.snap === false || !winner || winner.score < SNAP_CONFIDENCE || margin < SNAP_MARGIN) {
    return [annotationResult(points, bounds, rawStroke, round2(pathScore), round2(margin), features)];
  }

  const snappedBounds = snapRecognizedBounds(winner.kind, bounds);
  const semantic = inferShapeSemantics(winner.kind, bounds, features, points);
  const endpoints = winner.kind === 'line' && winner.from && winner.to ? axisSnapEndpoints(winner.from, winner.to) : null;
  return [
    {
      kind: winner.kind,
      component: semantic.component,
      primitive: semantic.primitive,
      role: semantic.role,
      state: semantic.state,
      confidence: round2(winner.score),
      margin: round2(margin),
      bounds: snappedBounds,
      points: [],
      from: winner.from ? integerPoint(endpoints?.from ?? winner.from) : undefined,
      to: winner.to ? integerPoint(endpoints?.to ?? winner.to) : undefined,
      rawStroke,
      features
    }
  ];
}


export function recognizeStrokeAtZoom(input: StrokePoint[], zoom: number, options: { snap?: boolean } = {}): RecognitionResult[] {
  if (!Number.isFinite(zoom) || zoom <= 0 || zoom === 1) return recognizeStroke(input, options);
  const origin = input[0] ?? { x: 0, y: 0 };
  const scaled = input.map((point) => ({
    x: (point.x - origin.x) * zoom,
    y: (point.y - origin.y) * zoom,
    t: point.t
  }));
  return recognizeStroke(scaled, options).map((result) => ({
    ...result,
    bounds: descaleBounds(result.bounds, origin, zoom),
    points: result.points.map((point) => descalePoint(point, origin, zoom)),
    from: result.from ? descalePoint(result.from, origin, zoom) : undefined,
    to: result.to ? descalePoint(result.to, origin, zoom) : undefined,
    rawStroke: input.map((point) => ({ ...point }))
  }));
}

function descalePoint(point: Point, origin: Point, zoom: number): Point {
  return { x: point.x / zoom + origin.x, y: point.y / zoom + origin.y };
}

function descaleBounds(bounds: Bounds, origin: Point, zoom: number): Bounds {
  return {
    x: bounds.x / zoom + origin.x,
    y: bounds.y / zoom + origin.y,
    width: bounds.width / zoom,
    height: bounds.height / zoom
  };
}

function annotationResult(
  points: Point[],
  bounds: Bounds,
  rawStroke: StrokePoint[],
  confidence: number,
  margin: number,
  features: RecognitionResult['features']
): RecognitionResult {
  return {
    kind: 'path',
    component: 'annotation',
    confidence,
    margin,
    bounds: roundBounds(bounds),
    points: simplifyForStorage(points),
    rawStroke,
    features
  };
}

function baseFeatures(points: Point[], bounds: Bounds): RecognitionResult['features'] {
  return {
    closed: false,
    straightness: 0,
    closure: 0,
    corners: 0,
    vertices: points.length,
    hullRatio: 0,
    rectangleFit: 0,
    arrowHook: 0,
    pathLength: Math.round(polylineLength(points)),
    crossings: 0,
    copyRows: 0,
    caret: 0
  };
}

interface OpenComponentDetection {
  kind: RecognitionKind;
  component: RecognitionComponent;
  primitive?: Primitive;
  role?: string;
  state?: string;
  score: number;
}

interface ShapeSemantic {
  component: RecognitionComponent;
  primitive?: Primitive;
  role?: string;
  state?: string;
}

function detectOpenStrokeComponent(
  points: Point[],
  bounds: Bounds,
  features: RecognitionResult['features'],
  directionChanges: number
): OpenComponentDetection | null {
  if (features.closed) return null;
  const aspect = bounds.width / Math.max(1, bounds.height);
  if (features.copyRows === 3 && bounds.width <= 84 && bounds.height <= 60 && aspect >= 1.1) {
    return { kind: 'box', component: 'menu_icon', primitive: 'box', role: 'menu', score: 0.78 };
  }
  if (features.copyRows >= 2 && bounds.width >= 72 && aspect >= 1.6) {
    return { kind: 'text', component: 'text_block', primitive: 'text', role: 'text.block', score: 0.78 };
  }

  const progress = dominantHorizontalProgress(points);
  const smooth = features.corners <= Math.max(6, Math.ceil(features.vertices * 0.75));
  const wave = progress >= 0.82
    && bounds.width >= 80
    && bounds.height >= 6
    && bounds.height <= 56
    && aspect >= 2.2
    && directionChanges >= 2
    && directionChanges <= 12
    && features.straightness >= 0.35
    && features.straightness <= 0.9
    && smooth;
  if (wave) return { kind: 'text', component: 'text_block', primitive: 'text', role: 'text.block', score: 0.84 };
  return null;
}

function inferShapeSemantics(
  kind: RecognitionKind,
  bounds: Bounds,
  features: RecognitionResult['features'],
  points: Point[]
): ShapeSemantic {
  if (kind === 'image') return { component: 'image_placeholder', primitive: 'image', role: 'image' };
  if (kind === 'line') return { component: 'line', role: 'divider' };
  if (kind === 'arrow') return { component: 'arrow', role: 'unknown' };
  if (kind === 'text') return { component: 'text_label', primitive: 'text', role: 'text' };

  const squareish = isSquareish(bounds.width, bounds.height);
  const maxSide = Math.max(bounds.width, bounds.height);
  if (kind === 'ellipse') {
    if (squareish && maxSide < 28) return { component: 'radio_button', primitive: 'ellipse', role: 'radio', state: 'unselected' };
    return { component: 'circle', primitive: 'ellipse' };
  }

  if (squareish && maxSide < 28) return { component: 'checkbox', primitive: 'box', role: 'checkbox', state: 'unchecked' };

  const screenRole = screenRoleForBounds(bounds);
  if (screenRole) return { component: 'screen_frame', primitive: 'group', role: screenRole };

  const aspect = bounds.width / Math.max(1, bounds.height);
  if (aspect >= 2.5 && bounds.height >= 24 && bounds.height <= 64) {
    const caretScore = detectInteriorCaretScore(points, bounds);
    if (caretScore >= 0.55 && bounds.width >= 120) return { component: 'dropdown', primitive: 'box', role: 'dropdown' };
    if (bounds.width >= 180 && bounds.height >= 30 && bounds.height <= 56) return { component: 'text_input', primitive: 'box', role: 'input' };
    if (bounds.width >= 64 && bounds.width <= 192) return { component: 'button', primitive: 'box', role: 'button' };
  }

  return { component: squareish ? 'square' : 'rectangle', primitive: 'box', role: 'unknown' };
}

function screenRoleForBounds(bounds: Bounds): string | null {
  const aspect = bounds.width / Math.max(1, bounds.height);
  if (aspect < 0.65 && bounds.width >= 240 && bounds.height >= 420) return 'screen.mobile';
  if (aspect < 1 && bounds.width >= 420 && bounds.height >= 560) return 'screen.tablet';
  if (aspect >= 1.25 && bounds.width >= 640 && bounds.height >= 360) return 'screen.desktop';
  return null;
}

function axisSnapEndpoints(from: Point, to: Point): { from: Point; to: Point } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return { from, to: { x: to.x, y: from.y } };
  return { from, to: { x: from.x, y: to.y } };
}

function dominantHorizontalProgress(points: Point[]): number {
  let forward = 0;
  let backward = 0;
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index].x - points[index - 1].x;
    if (dx >= 0) forward += dx;
    else backward -= dx;
  }
  const total = forward + backward;
  return total === 0 ? 0 : Math.max(forward, backward) / total;
}

function countCopyRows(points: Point[], bounds: Bounds): number {
  if (bounds.width < 24 || bounds.height < 6) return 0;
  interface HorizontalRun {
    sign: number;
    minX: number;
    maxX: number;
    ys: number[];
  }
  const runs: HorizontalRun[] = [];
  let current: HorizontalRun | null = null;
  const yTolerance = Math.max(3, bounds.height * 0.16);
  const flush = () => {
    if (current) runs.push(current);
    current = null;
  };

  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const horizontal = Math.abs(dx) >= 1.5 && Math.abs(dy) <= Math.max(1.5, Math.abs(dx) * 0.32);
    if (!horizontal) {
      flush();
      continue;
    }
    const sign = Math.sign(dx);
    const midY = (a.y + b.y) / 2;
    const currentY = current ? current.ys.reduce((sum, y) => sum + y, 0) / current.ys.length : midY;
    if (!current || current.sign !== sign || Math.abs(currentY - midY) > yTolerance) {
      flush();
      current = { sign, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), ys: [midY] };
    } else {
      current.minX = Math.min(current.minX, a.x, b.x);
      current.maxX = Math.max(current.maxX, a.x, b.x);
      current.ys.push(midY);
    }
  }
  flush();

  const strongRuns = runs
    .filter((run) => run.maxX - run.minX >= bounds.width * 0.38)
    .map((run) => ({
      minX: run.minX,
      maxX: run.maxX,
      y: run.ys.reduce((sum, value) => sum + value, 0) / run.ys.length
    }))
    .sort((a, b) => a.y - b.y);
  const rowTolerance = Math.max(4, bounds.height * 0.22);
  const rows: Array<{ y: number; count: number }> = [];
  for (const run of strongRuns) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(run.y - row.y) <= rowTolerance) {
      row.y = (row.y * row.count + run.y) / (row.count + 1);
      row.count += 1;
    } else {
      rows.push({ y: run.y, count: 1 });
    }
  }
  return Math.min(3, rows.length);
}

function detectCaretScore(points: Point[], bounds: Bounds): number {
  if (bounds.width < 5 || bounds.height < 4 || bounds.width > 40 || bounds.height > 32) return 0;
  const aspect = bounds.width / Math.max(1, bounds.height);
  if (aspect < 0.8 || aspect > 3) return 0;
  let lowIndex = 0;
  for (let index = 1; index < points.length; index += 1) {
    if (points[index].y > points[lowIndex].y) lowIndex = index;
  }
  const low = points[lowIndex];
  const start = points[0];
  const end = points[points.length - 1];
  const endpointReference = (start.y + end.y) / 2;
  const depth = low.y - endpointReference;
  const centered = low.x >= bounds.x + bounds.width * 0.25 && low.x <= bounds.x + bounds.width * 0.75;
  const endpointsHigh = Math.max(Math.abs(start.y - bounds.y), Math.abs(end.y - bounds.y)) <= bounds.height * 0.45;
  const progress = dominantHorizontalProgress(points);
  if (!centered || !endpointsHigh || depth < bounds.height * 0.45 || progress < 0.55) return 0;
  return clamp(0.58 + progress * 0.2 + Math.min(0.18, depth / Math.max(1, bounds.height) * 0.18), 0, 1);
}

function detectInteriorCaretScore(points: Point[], bounds: Bounds): number {
  if (bounds.width < 80 || bounds.height < 24) return 0;
  const sequences: Point[][] = [];
  let current: Point[] = [];
  const flush = () => {
    if (current.length >= 4) sequences.push(current);
    current = [];
  };
  for (const point of points) {
    const inside = point.x >= bounds.x + bounds.width * 0.58
      && point.x <= bounds.x + bounds.width - 5
      && point.y >= bounds.y + 5
      && point.y <= bounds.y + bounds.height - 5;
    if (inside) current.push(point);
    else flush();
  }
  flush();

  let best = 0;
  for (const sequence of sequences) {
    const local = boundsFromPoints(sequence);
    if (local.width < 5 || local.width > bounds.width * 0.3 || local.height < 4 || local.height > bounds.height * 0.7) continue;
    best = Math.max(best, detectCaretScore(sequence, local));
  }
  return best;
}

function snapRecognizedBounds(kind: RecognitionKind, bounds: Bounds): Bounds {
  const rounded = roundBounds(bounds);
  let width = rounded.width;
  let height = rounded.height;
  if (kind === 'text') height = Math.max(height, 32);
  if ((kind === 'box' || kind === 'ellipse') && isSquareish(width, height)) {
    const side = quantizeSquareSize(width, height);
    width = side;
    height = side;
  } else {
    width = quantizeQuantum(width, 8, 8);
    height = quantizeQuantum(height, 8, 8);
  }
  const grid = 24;
  const xGrid = Math.round(rounded.x / grid) * grid;
  const yGrid = Math.round(rounded.y / grid) * grid;
  return {
    x: Math.abs(xGrid - rounded.x) <= 12 ? xGrid : rounded.x,
    y: Math.abs(yGrid - rounded.y) <= 12 ? yGrid : rounded.y,
    width,
    height
  };
}

function dedupePoints(points: StrokePoint[]): StrokePoint[] {
  const output: StrokePoint[] = [];
  for (const point of points) {
    const last = output[output.length - 1];
    if (!last || distance(last, point) >= 1) output.push({ x: point.x, y: point.y, t: point.t });
  }
  return output;
}

export function resample(points: Point[], count: number): Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) return Array.from({ length: count }, () => points[0]);
  const total = polylineLength(points);
  if (total === 0) return Array.from({ length: count }, () => points[0]);
  const interval = total / (count - 1);
  const output: Point[] = [points[0]];
  let previous = points[0];
  let accumulated = 0;
  for (let i = 1; i < points.length; i += 1) {
    let current = points[i];
    let segment = distance(previous, current);
    while (accumulated + segment >= interval && segment > 0) {
      const needed = interval - accumulated;
      const ratio = needed / segment;
      const inserted = {
        x: previous.x + (current.x - previous.x) * ratio,
        y: previous.y + (current.y - previous.y) * ratio
      };
      output.push(inserted);
      previous = inserted;
      segment = distance(previous, current);
      accumulated = 0;
      if (output.length === count - 1) {
        output.push(points[points.length - 1]);
        return output;
      }
    }
    accumulated += segment;
    previous = current;
  }
  while (output.length < count) output.push(points[points.length - 1]);
  return output;
}

function polylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += distance(points[i - 1], points[i]);
  return total;
}

function rdp(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  let maxDistance = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const d = pointLineDistance(points[i], first, last);
    if (d > maxDistance) {
      maxDistance = d;
      index = i;
    }
  }
  if (maxDistance <= epsilon) return [first, last];
  const left = rdp(points.slice(0, index + 1), epsilon);
  const right = rdp(points.slice(index), epsilon);
  return [...left.slice(0, -1), ...right];
}

function pointLineDistance(point: Point, a: Point, b: Point): number {
  const length = distance(a, b);
  if (length === 0) return distance(point, a);
  return Math.abs((b.y - a.y) * point.x - (b.x - a.x) * point.y + b.x * a.y - b.y * a.x) / length;
}

function countSharpCorners(points: Point[], closed: boolean): number {
  if (points.length < 3) return 0;
  let count = 0;
  const limit = closed ? points.length : points.length - 1;
  for (let i = 1; i < limit; i += 1) {
    const previous = points[i - 1];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const angle = angleBetween(
      { x: previous.x - current.x, y: previous.y - current.y },
      { x: next.x - current.x, y: next.y - current.y }
    );
    if (angle < 126 && angle > 20) count += 1;
  }
  return count;
}

function angleBetween(a: Point, b: Point): number {
  const denominator = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y);
  if (denominator === 0) return 180;
  const cosine = clamp((a.x * b.x + a.y * b.y) / denominator, -1, 1);
  return (Math.acos(cosine) * 180) / Math.PI;
}

function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return [];
  const lower: Point[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: Point[] = [];
  for (const point of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function polygonArea(hull: Point[]): number {
  let area = 0;
  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area / 2);
}

function minimumRotatedRectangleArea(hull: Point[]): number {
  if (hull.length < 3) return 0;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const point of hull) {
      const x = point.x * cosine + point.y * sine;
      const y = -point.x * sine + point.y * cosine;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    best = Math.min(best, Math.max(1, maxX - minX) * Math.max(1, maxY - minY));
  }
  return best;
}

function cross(origin: Point, a: Point, b: Point): number {
  return (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
}

function detectArrowHook(points: Point[]): { score: number; tip: Point; bodyStraightness: number } {
  const start = points[0];
  let tipIndex = 0;
  let maxDistance = 0;
  for (let i = 0; i < points.length; i += 1) {
    const d = distance(start, points[i]);
    if (d > maxDistance) {
      maxDistance = d;
      tipIndex = i;
    }
  }
  if (tipIndex < 4 || tipIndex >= points.length - 3) return { score: 0, tip: points[points.length - 1], bodyStraightness: 0 };
  const tip = points[tipIndex];
  const end = points[points.length - 1];
  const body = points.slice(0, tipIndex + 1);
  const bodyLength = polylineLength(body);
  const bodyStraightness = bodyLength === 0 ? 0 : distance(start, tip) / bodyLength;
  const mainLength = Math.max(1, distance(start, tip));
  const ux = (tip.x - start.x) / mainLength;
  const uy = (tip.y - start.y) / mainLength;
  const relX = end.x - tip.x;
  const relY = end.y - tip.y;
  const backward = -(relX * ux + relY * uy);
  const lateral = Math.abs(relX * -uy + relY * ux);
  const hookLength = distance(tip, end);
  const hookRatio = hookLength / mainLength;
  if (bodyStraightness < 0.74 || backward < 4 || lateral < 4 || hookLength < 8 || hookRatio > 0.65) {
    return { score: 0, tip, bodyStraightness };
  }
  const proportionScore = 1 - Math.min(1, Math.abs(hookRatio - 0.2) / 0.2);
  const score = clamp(0.42 + bodyStraightness * 0.34 + proportionScore * 0.24, 0, 1);
  return { score, tip, bodyStraightness };
}

function countDirectionChanges(points: Point[]): number {
  let count = 0;
  let previousSign = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const c = points[i + 1];
    const value = cross(a, b, c);
    const sign = Math.abs(value) < 0.5 ? 0 : Math.sign(value);
    if (sign !== 0 && previousSign !== 0 && sign !== previousSign) count += 1;
    if (sign !== 0) previousSign = sign;
  }
  return count;
}

function countSelfIntersections(points: Point[]): number {
  let count = 0;
  for (let i = 0; i < points.length - 3; i += 1) {
    for (let j = i + 2; j < points.length - 1; j += 1) {
      if (segmentsIntersect(points[i], points[i + 1], points[j], points[j + 1])) count += 1;
    }
  }
  return count;
}

function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const ab1 = crossSign(a, b, c);
  const ab2 = crossSign(a, b, d);
  const cd1 = crossSign(c, d, a);
  const cd2 = crossSign(c, d, b);
  return ab1 !== ab2 && cd1 !== cd2;
}

function crossSign(a: Point, b: Point, c: Point): number {
  return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
}

function simplifyForStorage(points: Point[]): Point[] {
  return rdp(points, 2).map((point) => ({ x: point.x, y: point.y }));
}

function integerPoint(point: Point): Point {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
