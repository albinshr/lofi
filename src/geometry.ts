import { isScreenNode } from './types';
import type { Artifact, Bounds, Point, SceneEdge, SceneNode } from './types';

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function boundsFromPoints(points: Point[]): Bounds {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxOrZero(xs) - minX),
    height: Math.max(1, maxOrZero(ys) - minY)
  };

  function maxOrZero(values: number[]): number {
    return Math.max(...values);
  }
}

export function roundBounds(bounds: Bounds): Bounds {
  return {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.max(1, Math.round(bounds.width)),
    height: Math.max(1, Math.round(bounds.height))
  };
}

export function pointInBounds(point: Point, bounds: Bounds): boolean {
  return point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height;
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

export function center(bounds: Bounds): Point {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

export function distanceToBounds(point: Point, bounds: Bounds): number {
  const dx = Math.max(bounds.x - point.x, 0, point.x - (bounds.x + bounds.width));
  const dy = Math.max(bounds.y - point.y, 0, point.y - (bounds.y + bounds.height));
  return Math.hypot(dx, dy);
}

export function boundaryPoint(node: SceneNode, toward: Point): Point {
  const c = center(node.bounds);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  if (node.primitive === 'ellipse') {
    const rx = Math.max(1e-12, node.bounds.width / 2);
    const ry = Math.max(1e-12, node.bounds.height / 2);
    const scale = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
    return { x: c.x + dx * scale, y: c.y + dy * scale };
  }
  const halfW = Math.max(1e-12, node.bounds.width / 2);
  const halfH = Math.max(1e-12, node.bounds.height / 2);
  const scaleX = dx === 0 ? Infinity : Math.abs(halfW / dx);
  const scaleY = dy === 0 ? Infinity : Math.abs(halfH / dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}

const CARDINAL_CONNECTION_ANCHORS: Point[] = [
  { x: 0.5, y: 0 },
  { x: 1, y: 0.5 },
  { x: 0.5, y: 1 },
  { x: 0, y: 0.5 }
];

export function connectionSnapPoints(node: SceneNode): Point[] {
  if (node.primitive === 'path') return [];
  return CARDINAL_CONNECTION_ANCHORS.map((anchor) => ({
    x: node.bounds.x + anchor.x * node.bounds.width,
    y: node.bounds.y + anchor.y * node.bounds.height
  }));
}

function cardinalAnchorFromVector(node: SceneNode, point: Point): Point {
  const c = center(node.bounds);
  const nx = (point.x - c.x) / Math.max(1e-12, node.bounds.width / 2);
  const ny = (point.y - c.y) / Math.max(1e-12, node.bounds.height / 2);
  if (Math.abs(nx) >= Math.abs(ny)) return nx >= 0 ? CARDINAL_CONNECTION_ANCHORS[1] : CARDINAL_CONNECTION_ANCHORS[3];
  return ny >= 0 ? CARDINAL_CONNECTION_ANCHORS[2] : CARDINAL_CONNECTION_ANCHORS[0];
}

function cardinalAnchorToward(node: SceneNode, point: Point, toward?: Point): Point {
  const c = center(node.bounds);
  const nx = (point.x - c.x) / Math.max(1e-12, node.bounds.width / 2);
  const ny = (point.y - c.y) / Math.max(1e-12, node.bounds.height / 2);
  if (Math.max(Math.abs(nx), Math.abs(ny)) >= 0.2 || !toward) return cardinalAnchorFromVector(node, point);
  return cardinalAnchorFromVector(node, toward);
}

function snapPointForAnchor(node: SceneNode, anchor: Point): Point {
  return {
    x: node.bounds.x + anchor.x * node.bounds.width,
    y: node.bounds.y + anchor.y * node.bounds.height
  };
}

export function connectionAnchor(node: SceneNode, point: Point): Point {
  if (node.primitive !== 'path') return cardinalAnchorToward(node, point);
  const anchoredPoint = node.points && node.points.length > 1 ? nearestPointOnPath(point, node.points) : point;
  return {
    x: clamp01((anchoredPoint.x - node.bounds.x) / Math.max(1e-12, node.bounds.width)),
    y: clamp01((anchoredPoint.y - node.bounds.y) / Math.max(1e-12, node.bounds.height))
  };
}

export function boundaryConnectionAnchor(node: SceneNode, point: Point, radius: number, toward?: Point): Point | undefined {
  if (node.primitive !== 'path') return cardinalAnchorToward(node, point, toward);
  return connectionBorderDistance(point, node) <= radius ? connectionAnchor(node, point) : undefined;
}

export function anchoredBoundaryPoint(node: SceneNode, anchor: Point): Point {
  const preferred = {
    x: node.bounds.x + clamp01(anchor.x) * node.bounds.width,
    y: node.bounds.y + clamp01(anchor.y) * node.bounds.height
  };
  if (node.primitive === 'path' && node.points && node.points.length > 1) return preferred;
  return snapPointForAnchor(node, cardinalAnchorToward(node, preferred));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function edgeEndpoints(artifact: Artifact, edge: SceneEdge): { from: Point; to: Point } {
  const fromNode = edge.fromId ? artifact.nodes.find((node) => node.id === edge.fromId) : undefined;
  const toNode = edge.toId ? artifact.nodes.find((node) => node.id === edge.toId) : undefined;
  const fallbackFrom = edge.from;
  const fallbackTo = edge.to;
  const provisionalFrom = fromNode ? center(fromNode.bounds) : fallbackFrom;
  const provisionalTo = toNode ? center(toNode.bounds) : fallbackTo;
  return {
    from: fromNode ? connectedEndpoint(fromNode, edge.fromAnchor, provisionalTo) : provisionalFrom,
    to: toNode ? connectedEndpoint(toNode, edge.toAnchor, provisionalFrom) : provisionalTo
  };
}

function connectedEndpoint(node: SceneNode, anchor: Point | undefined, toward: Point): Point {
  if (anchor) return anchoredBoundaryPoint(node, anchor);
  if (node.primitive !== 'path') return snapPointForAnchor(node, cardinalAnchorToward(node, toward));
  return boundaryPoint(node, toward);
}

export function nearestNodeWithin(artifact: Artifact, point: Point, radius: number, excludeIds: string[] = []): SceneNode | undefined {
  const candidates = artifact.nodes
    .filter((node) => !excludeIds.includes(node.id) && node.source !== 'template' && node.primitive !== 'text')
    .map((node) => {
      const inside = pointInBounds(point, node.bounds);
      const borderDistance = connectionBorderDistance(point, node);
      return {
        node,
        inside,
        borderDistance,
        area: node.bounds.width * node.bounds.height
      };
    })
    .filter((hit) => hit.inside || hit.borderDistance <= radius);

  const preciseHits = candidates
    .filter((hit) => hit.borderDistance <= radius)
    .sort((a, b) =>
      a.borderDistance - b.borderDistance ||
      Number(isScreenNode(a.node)) - Number(isScreenNode(b.node)) ||
      a.area - b.area ||
      b.node.zIndex - a.node.zIndex
    );
  if (preciseHits.length > 0) return preciseHits[0].node;

  return candidates
    .filter((hit) => hit.inside)
    .sort((a, b) =>
      Number(isScreenNode(a.node)) - Number(isScreenNode(b.node)) ||
      a.area - b.area ||
      b.node.zIndex - a.node.zIndex
    )[0]?.node;
}

function connectionBorderDistance(point: Point, node: SceneNode): number {
  if (node.primitive === 'path' && node.points && node.points.length > 1) return pathDistance(point, node.points);
  if (node.primitive === 'ellipse') return ellipseBorderDistance(point, node);
  return boxBorderDistance(point, node.bounds);
}

function boxBorderDistance(point: Point, bounds: Bounds): number {
  if (!pointInBounds(point, bounds)) return distanceToBounds(point, bounds);
  const left = point.x - bounds.x;
  const right = bounds.x + bounds.width - point.x;
  const top = point.y - bounds.y;
  const bottom = bounds.y + bounds.height - point.y;
  return Math.min(left, right, top, bottom);
}

function ellipseBorderDistance(point: Point, node: SceneNode): number {
  const c = center(node.bounds);
  const rx = Math.max(1e-12, node.bounds.width / 2);
  const ry = Math.max(1e-12, node.bounds.height / 2);
  const normalized = Math.sqrt(((point.x - c.x) / rx) ** 2 + ((point.y - c.y) / ry) ** 2);
  if (normalized === 0) return Math.min(rx, ry);
  return distance(point, boundaryPoint(node, point));
}


export function simplifyPoints(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let farthestDistance = 0;
    let farthestIndex = -1;
    for (let index = start + 1; index < end; index += 1) {
      const currentDistance = distanceToSegment(points[index], points[start], points[end]);
      if (currentDistance > farthestDistance) {
        farthestDistance = currentDistance;
        farthestIndex = index;
      }
    }
    if (farthestIndex >= 0 && farthestDistance > tolerance) {
      keep[farthestIndex] = 1;
      stack.push([start, farthestIndex], [farthestIndex, end]);
    }
  }
  return points.filter((_, index) => keep[index] === 1);
}

export function pathDistance(point: Point, points: Point[]): number {
  if (points.length === 0) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length - 1; i += 1) {
    best = Math.min(best, distanceToSegment(point, points[i], points[i + 1]));
  }
  return best;
}

export function distanceToSegment(point: Point, a: Point, b: Point): number {
  return distance(point, nearestPointOnSegment(point, a, b));
}

function nearestPointOnPath(point: Point, points: Point[]): Point {
  let best = points[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < points.length - 1; index += 1) {
    const candidate = nearestPointOnSegment(point, points[index], points[index + 1]);
    const candidateDistance = distance(point, candidate);
    if (candidateDistance < bestDistance) {
      best = candidate;
      bestDistance = candidateDistance;
    }
  }
  return best;
}

function nearestPointOnSegment(point: Point, a: Point, b: Point): Point {
  const lengthSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (lengthSq === 0) return a;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / lengthSq));
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

function nearBoundsEdge(point: Point, bounds: Bounds, tolerance: number): boolean {
  if (!pointInBounds(point, bounds)) return false;
  const left = point.x - bounds.x;
  const right = bounds.x + bounds.width - point.x;
  const top = point.y - bounds.y;
  const bottom = bounds.y + bounds.height - point.y;
  return Math.min(left, right, top, bottom) <= tolerance;
}

export function hitTest(
  artifact: Artifact,
  point: Point,
  tolerance = 6,
  includeNode: (node: SceneNode) => boolean = () => true
): { node?: SceneNode; edge?: SceneEdge } {
  const nodes = artifact.nodes
    .map((node, index) => ({ node, index }))
    .sort((a, b) => b.node.zIndex - a.node.zIndex || b.index - a.index)
    .map((entry) => entry.node);
  for (const node of nodes) {
    if (!includeNode(node)) continue;
    if (node.primitive === 'path' && node.points) {
      if (pathDistance(point, node.points) <= tolerance) return { node };
    } else if (node.source === 'template' ? nearBoundsEdge(point, node.bounds, tolerance) : pointInBounds(point, node.bounds)) {
      return { node };
    }
  }
  for (const edge of artifact.edges) {
    const endpoints = edgeEndpoints(artifact, edge);
    if (distanceToSegment(point, endpoints.from, endpoints.to) <= tolerance) return { edge };
  }
  return {};
}
