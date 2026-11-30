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

export function edgeEndpoints(artifact: Artifact, edge: SceneEdge): { from: Point; to: Point } {
  const fromNode = edge.fromId ? artifact.nodes.find((node) => node.id === edge.fromId) : undefined;
  const toNode = edge.toId ? artifact.nodes.find((node) => node.id === edge.toId) : undefined;
  const fallbackFrom = edge.from;
  const fallbackTo = edge.to;
  const provisionalFrom = fromNode ? center(fromNode.bounds) : fallbackFrom;
  const provisionalTo = toNode ? center(toNode.bounds) : fallbackTo;
  return {
    from: fromNode ? boundaryPoint(fromNode, provisionalTo) : provisionalFrom,
    to: toNode ? boundaryPoint(toNode, provisionalFrom) : provisionalTo
  };
}

export function nearestNodeWithin(artifact: Artifact, point: Point, radius: number, excludeIds: string[] = []): SceneNode | undefined {
  const hits = artifact.nodes
    .filter((node) => !excludeIds.includes(node.id) && node.source !== 'template' && node.primitive !== 'text')
    .map((node) => ({ node, distance: distanceToBounds(point, node.bounds) }))
    .filter((hit) => hit.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
  return (hits.find((hit) => !isScreenNode(hit.node)) ?? hits[0])?.node;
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
  const lengthSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (lengthSq === 0) return distance(point, a);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / lengthSq));
  return distance(point, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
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
