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
  return CARDINAL_CONNECTION_ANCHORS.map((anchor) => snapPointForAnchor(node, anchor));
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
  const { x, y, width, height } = node.bounds;
  if (node.primitive === 'parallelogram') {
    const slant = Math.min(width * 0.22, height * 0.55);
    if (anchor.x === 0.5 && anchor.y === 0) return { x: x + (width + slant) / 2, y };
    if (anchor.x === 1 && anchor.y === 0.5) return { x: x + width - slant / 2, y: y + height / 2 };
    if (anchor.x === 0.5 && anchor.y === 1) return { x: x + (width - slant) / 2, y: y + height };
    if (anchor.x === 0 && anchor.y === 0.5) return { x: x + slant / 2, y: y + height / 2 };
  }
  return {
    x: x + anchor.x * width,
    y: y + anchor.y * height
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
  return resolveEdgeEndpoints(artifact, edge, new Set());
}

function resolveEdgeEndpoints(artifact: Artifact, edge: SceneEdge, resolving: Set<string>): { from: Point; to: Point } {
  if (resolving.has(edge.id)) return { from: edge.from, to: edge.to };
  resolving.add(edge.id);
  const fromNode = edge.fromId ? artifact.nodes.find((node) => node.id === edge.fromId) : undefined;
  const toNode = edge.toId ? artifact.nodes.find((node) => node.id === edge.toId) : undefined;
  const fromEdge = !fromNode && edge.fromId ? artifact.edges.find((entry) => entry.id === edge.fromId) : undefined;
  const toEdge = !toNode && edge.toId ? artifact.edges.find((entry) => entry.id === edge.toId) : undefined;
  const fromEdgeEndpoints = fromEdge ? resolveEdgeEndpoints(artifact, fromEdge, resolving) : undefined;
  const toEdgeEndpoints = toEdge ? resolveEdgeEndpoints(artifact, toEdge, resolving) : undefined;
  const fallbackFrom = edge.from;
  const fallbackTo = edge.to;
  const provisionalFrom = fromNode ? center(fromNode.bounds) : fromEdgeEndpoints ? midpoint(fromEdgeEndpoints.from, fromEdgeEndpoints.to) : fallbackFrom;
  const provisionalTo = toNode ? center(toNode.bounds) : toEdgeEndpoints ? midpoint(toEdgeEndpoints.from, toEdgeEndpoints.to) : fallbackTo;
  const endpoints = {
    from: fromNode
      ? connectedEndpoint(fromNode, edge.fromAnchor, provisionalTo)
      : fromEdgeEndpoints
        ? connectedEdgeEndpoint(fromEdgeEndpoints, edge.fromAnchor, provisionalTo)
        : provisionalFrom,
    to: toNode
      ? connectedEndpoint(toNode, edge.toAnchor, provisionalFrom)
      : toEdgeEndpoints
        ? connectedEdgeEndpoint(toEdgeEndpoints, edge.toAnchor, provisionalFrom)
        : provisionalTo
  };
  resolving.delete(edge.id);
  return endpoints;
}

function connectedEndpoint(node: SceneNode, anchor: Point | undefined, toward: Point): Point {
  if (anchor) return anchoredBoundaryPoint(node, anchor);
  if (node.primitive !== 'path') return snapPointForAnchor(node, cardinalAnchorToward(node, toward));
  return boundaryPoint(node, toward);
}

function connectedEdgeEndpoint(endpoints: { from: Point; to: Point }, anchor: Point | undefined, toward: Point): Point {
  if (anchor) return pointOnEdgeAnchor(endpoints.from, endpoints.to, anchor);
  return nearestPointOnSegment(toward, endpoints.from, endpoints.to);
}

export function pointOnEdgeAnchor(from: Point, to: Point, anchor: Point): Point {
  const t = clamp01(anchor.x);
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t
  };
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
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

export interface ConnectionTargetHit {
  id: string;
  node?: SceneNode;
  edge?: SceneEdge;
  distance: number;
  inside: boolean;
  point?: Point;
  anchor?: Point;
}

export function nearestConnectionWithin(artifact: Artifact, point: Point, radius: number, excludeIds: string[] = []): ConnectionTargetHit | undefined {
  const node = nearestNodeWithin(artifact, point, radius, excludeIds);
  const edgeHit = nearestEdgeWithin(artifact, point, radius, excludeIds);
  if (!node) return edgeHit;
  const nodeDistance = connectionBorderDistance(point, node);
  const nodeHit: ConnectionTargetHit = {
    id: node.id,
    node,
    distance: nodeDistance,
    inside: pointInBounds(point, node.bounds)
  };
  if (!edgeHit) return nodeHit;
  return edgeHit.distance < nodeDistance ? edgeHit : nodeHit;
}

export function nearestEdgeWithin(artifact: Artifact, point: Point, radius: number, excludeIds: string[] = []): ConnectionTargetHit | undefined {
  let best: { hit: ConnectionTargetHit; index: number } | undefined;
  for (const [index, edge] of artifact.edges.entries()) {
    if (excludeIds.includes(edge.id)) continue;
    const endpoints = edgeEndpoints(artifact, edge);
    const nearest = nearestPointOnSegment(point, endpoints.from, endpoints.to);
    const hitDistance = distance(point, nearest);
    if (hitDistance > radius) continue;
    const hit: ConnectionTargetHit = {
      id: edge.id,
      edge,
      distance: hitDistance,
      inside: false,
      point: nearest,
      anchor: { x: segmentParameter(point, endpoints.from, endpoints.to), y: 0 }
    };
    if (!best || hitDistance < best.hit.distance || (hitDistance === best.hit.distance && index > best.index)) best = { hit, index };
  }
  return best?.hit;
}

export function edgeDependsOn(artifact: Artifact, edgeId: string, dependencyId: string): boolean {
  const seen = new Set<string>();
  const visit = (id: string): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    const edge = artifact.edges.find((entry) => entry.id === id);
    if (!edge) return false;
    for (const endpointId of [edge.fromId, edge.toId]) {
      if (!endpointId) continue;
      if (endpointId === dependencyId) return true;
      if (artifact.edges.some((entry) => entry.id === endpointId) && visit(endpointId)) return true;
    }
    return false;
  };
  return visit(edgeId);
}

export function hasEdgeEndpointCycle(artifact: Artifact): boolean {
  return artifact.edges.some((edge) => edgeDependsOn(artifact, edge.id, edge.id));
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
  const t = segmentParameter(point, a, b);
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

function segmentParameter(point: Point, a: Point, b: Point): number {
  const lengthSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (lengthSq === 0) return 0;
  return clamp01(((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / lengthSq);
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
