import type { CameraState } from './camera';
import { anchoredBoundaryPoint, boundaryConnectionAnchor, boundaryPoint, distance, edgeDependsOn, edgeEndpoints, nearestConnectionWithin, simplifyPoints, type ConnectionTargetHit } from './geometry';
import { cloneArtifact } from './scene';
import { containingScreenId, expandScreenSelection, isScreenNode, syncScreenParents } from './screens';
import type { Artifact, Bounds, EdgeKind, Point, SceneNode } from './types';

export type Tool = 'select' | 'shape' | 'arrow' | 'erase' | 'text' | 'line';
export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
export type EdgeEnd = 'from' | 'to';

export type DragState =
  | { type: 'draw'; moved?: boolean }
  | { type: 'arrow'; start: Point; moved: boolean; kind: EdgeKind }
  | { type: 'marquee'; start: Point }
  | { type: 'move'; start: Point; original: Artifact; id: string; selection: string[]; moved: boolean }
  | { type: 'resize'; start: Point; original: Artifact; id: string; corner: ResizeCorner; moved: boolean }
  | { type: 'endpoint'; original: Artifact; id: string; end: EdgeEnd; moved: boolean }
  | { type: 'pan'; startClient: Point; startCamera: CameraState }
  | { type: 'erase' };


export type CorrectablePrimitive = 'box' | 'ellipse' | 'diamond' | 'parallelogram' | 'document' | 'database' | 'image' | 'path';

export function correctNodePrimitive(original: Artifact, id: string, primitive: CorrectablePrimitive): Artifact {
  const next = cloneArtifact(original);
  const node = next.nodes.find((entry) => entry.id === id);
  if (!node || !isCorrectablePrimitive(node.primitive) || node.primitive === primitive) return next;

  if (primitive === 'path') node.points = annotationPointsFor(node);
  else node.points = undefined;

  node.primitive = primitive;
  node.confidence = 1;
  node.role = correctedRole(node.role, primitive);
  node.layout = {
    ...node.layout,
    snapped: primitive !== 'path',
    sizeQuantum: primitive === 'path' ? undefined : node.layout.sizeQuantum
  };
  return syncScreenParents(next);
}

function isCorrectablePrimitive(primitive: SceneNode['primitive']): primitive is CorrectablePrimitive {
  return primitive === 'box' || primitive === 'ellipse' || primitive === 'diamond' || primitive === 'parallelogram' || primitive === 'document' || primitive === 'database' || primitive === 'image' || primitive === 'path';
}

function correctedRole(role: string, primitive: CorrectablePrimitive): string {
  if (!['', 'unknown', 'annotation', 'image'].includes(role)) return role;
  if (primitive === 'path') return 'annotation';
  if (primitive === 'image') return 'image';
  return 'unknown';
}

function annotationPointsFor(node: SceneNode): Point[] {
  const stroke = node.rawStroke?.filter((point, index, points) => index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y) ?? [];
  if (stroke.length < 2) {
    const { x, y, width, height } = node.bounds;
    return [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
      { x, y }
    ];
  }
  const xs = stroke.map((point) => point.x);
  const ys = stroke.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(1e-12, Math.max(...xs) - minX);
  const height = Math.max(1e-12, Math.max(...ys) - minY);
  const scaleX = node.bounds.width / width;
  const scaleY = node.bounds.height / height;
  return simplifyPoints(stroke.map((point) => ({
    x: node.bounds.x + (point.x - minX) * scaleX,
    y: node.bounds.y + (point.y - minY) * scaleY
  })), 2);
}

export function moveSelection(original: Artifact, selection: string[], dx: number, dy: number): Artifact {
  const next = cloneArtifact(original);
  for (const id of expandScreenSelection(original, selection)) {
    const node = next.nodes.find((entry) => entry.id === id);
    const edge = next.edges.find((entry) => entry.id === id);
    const originalNode = original.nodes.find((entry) => entry.id === id);
    const originalEdge = original.edges.find((entry) => entry.id === id);
    if (node && originalNode) {
      node.bounds.x = originalNode.bounds.x + dx;
      node.bounds.y = originalNode.bounds.y + dy;
      if (node.points && originalNode.points) {
        node.points = originalNode.points.map((point) => ({ x: point.x + dx, y: point.y + dy }));
      }
    }
    if (edge && originalEdge) {
      if (!edge.fromId) edge.from = { x: originalEdge.from.x + dx, y: originalEdge.from.y + dy };
      if (!edge.toId) edge.to = { x: originalEdge.to.x + dx, y: originalEdge.to.y + dy };
    }
  }
  return syncScreenParents(next);
}

export function resizeNode(original: Artifact, id: string, corner: ResizeCorner, dx: number, dy: number, quantize: boolean, quantum = 8): Artifact {
  const originalNode = original.nodes.find((entry) => entry.id === id);
  if (!originalNode) return cloneArtifact(original);
  const next = cloneArtifact(original);
  const node = next.nodes.find((entry) => entry.id === id);
  if (!node) return next;
  const start = originalNode.bounds;
  let x = start.x;
  let y = start.y;
  let width = start.width;
  let height = start.height;
  if (corner.includes('e')) width = start.width + dx;
  if (corner.includes('s')) height = start.height + dy;
  if (corner.includes('w')) {
    x = start.x + dx;
    width = start.width - dx;
  }
  if (corner.includes('n')) {
    y = start.y + dy;
    height = start.height - dy;
  }
  const minimumSize = quantize ? quantum : 1e-12;
  width = Math.max(minimumSize, width);
  height = Math.max(minimumSize, height);
  if (quantize) {
    width = Math.max(quantum, Math.round(width / quantum) * quantum);
    height = Math.max(quantum, Math.round(height / quantum) * quantum);
  }
  if (corner.includes('w')) x = start.x + start.width - width;
  if (corner.includes('n')) y = start.y + start.height - height;
  const nextBounds = { x, y, width, height };
  if (node.primitive === 'path' && node.points && originalNode.points) {
    const scaleX = nextBounds.width / Math.max(1e-12, start.width);
    const scaleY = nextBounds.height / Math.max(1e-12, start.height);
    node.points = originalNode.points.map((entry) => ({
      x: nextBounds.x + (entry.x - start.x) * scaleX,
      y: nextBounds.y + (entry.y - start.y) * scaleY
    }));
  }
  node.bounds = nextBounds;
  return syncScreenParents(next);
}


export function findEdgeConnections(
  artifact: Artifact,
  from: Point,
  to: Point,
  radius: number
): { fromNode?: SceneNode; toNode?: SceneNode; fromTarget?: ConnectionTargetHit; toTarget?: ConnectionTargetHit } {
  const fromTarget = nearestConnectionWithin(artifact, from, radius);
  const toTarget = nearestConnectionWithin(artifact, to, radius, fromTarget ? [fromTarget.id] : []);
  return { fromNode: fromTarget?.node, toNode: toTarget?.node, fromTarget, toTarget };
}

export function edgeKindForConnection(artifact: Artifact, kind: EdgeKind, fromNode?: SceneNode, toNode?: SceneNode): EdgeKind {
  if (kind !== 'line' || !fromNode || !toNode) return kind;
  const fromScreenId = connectionScreenId(artifact, fromNode);
  const toScreenId = connectionScreenId(artifact, toNode);
  const insideSameScreen = fromScreenId !== null && fromScreenId === toScreenId;
  return insideSameScreen ? 'line' : 'arrow';
}

function connectionScreenId(artifact: Artifact, node: SceneNode): string | null {
  if (isScreenNode(node)) return node.id;
  const parent = node.parentId ? artifact.nodes.find((entry) => entry.id === node.parentId) : undefined;
  if (parent && isScreenNode(parent)) return parent.id;
  return containingScreenId(artifact, node.bounds);
}

export function connectionPreviewForStroke(
  artifact: Artifact,
  points: Point[],
  radius: number,
  minimumLength = 8
): {
  from: Point;
  to: Point;
  fromNode?: SceneNode;
  toNode?: SceneNode;
  fromTarget?: ConnectionTargetHit;
  toTarget?: ConnectionTargetHit;
} | null {
  if (points.length < 2) return null;
  const start = points[0];
  let tipIndex = 0;
  let farthest = 0;
  for (let index = 0; index < points.length; index += 1) {
    const currentDistance = distance(start, points[index]);
    if (currentDistance > farthest) {
      farthest = currentDistance;
      tipIndex = index;
    }
  }
  if (tipIndex === 0 || farthest < minimumLength) return null;
  let bodyLength = 0;
  for (let index = 1; index <= tipIndex; index += 1) bodyLength += distance(points[index - 1], points[index]);
  const bodyStraightness = bodyLength === 0 ? 0 : farthest / bodyLength;
  if (bodyStraightness < 0.55) return null;

  const tip = points[tipIndex];
  const { fromNode, toNode, fromTarget, toTarget } = findEdgeConnections(artifact, start, tip, radius);
  if (!fromTarget && !toTarget) return null;
  return {
    fromNode,
    toNode,
    fromTarget,
    toTarget,
    from: fromTarget ? connectionEndpointPoint(fromTarget, start, tip, radius) : start,
    to: toTarget ? connectionEndpointPoint(toTarget, tip, start, radius) : tip
  };
}

function connectionEndpointPoint(target: ConnectionTargetHit, point: Point, toward: Point, radius: number): Point {
  if (target.edge) return target.point ?? point;
  if (!target.node) return point;
  const anchor = boundaryConnectionAnchor(target.node, point, radius, toward);
  return anchor ? anchoredBoundaryPoint(target.node, anchor) : boundaryPoint(target.node, toward);
}

export function connectionTargetAnchor(target: ConnectionTargetHit, point: Point, radius: number, toward: Point): Point | undefined {
  if (target.edge) return target.anchor;
  return target.node ? boundaryConnectionAnchor(target.node, point, radius, toward) : undefined;
}

export function moveEdgeEndpoint(original: Artifact, id: string, end: EdgeEnd, point: Point, radius = 12): Artifact {
  const next = cloneArtifact(original);
  const edge = next.edges.find((entry) => entry.id === id);
  if (!edge) return next;
  const otherId = end === 'from' ? edge.toId : edge.fromId;
  const cyclicOrSelfIds = next.edges
    .filter((candidate) => candidate.id === id || edgeDependsOn(next, candidate.id, id))
    .map((candidate) => candidate.id);
  const hit = nearestConnectionWithin(next, point, radius, [...cyclicOrSelfIds, ...(otherId ? [otherId] : [])]);
  const currentEnds = edgeEndpoints(next, edge);
  const toward = end === 'from' ? currentEnds.to : currentEnds.from;
  if (end === 'from') {
    edge.from = { x: point.x, y: point.y };
    edge.fromId = hit?.id ?? null;
    edge.fromAnchor = hit ? connectionTargetAnchor(hit, point, radius, toward) : undefined;
  } else {
    edge.to = { x: point.x, y: point.y };
    edge.toId = hit?.id ?? null;
    edge.toAnchor = hit ? connectionTargetAnchor(hit, point, radius, toward) : undefined;
  }
  return next;
}

export function nudgeObjects(artifact: Artifact, selection: string[], dx: number, dy: number): Artifact {
  const next = cloneArtifact(artifact);
  for (const id of expandScreenSelection(artifact, selection)) {
    const node = next.nodes.find((entry) => entry.id === id);
    const edge = next.edges.find((entry) => entry.id === id);
    if (node) {
      node.bounds.x += dx;
      node.bounds.y += dy;
      node.points = node.points?.map((point) => ({ x: point.x + dx, y: point.y + dy }));
    }
    if (edge) {
      if (!edge.fromId) edge.from = { x: edge.from.x + dx, y: edge.from.y + dy };
      if (!edge.toId) edge.to = { x: edge.to.x + dx, y: edge.to.y + dy };
    }
  }
  return syncScreenParents(next);
}

export function adaptiveSmoothStrokePoint(raw: Point, previous: Point, unitScale = 1): Point {
  const length = Math.hypot(raw.x - previous.x, raw.y - previous.y);
  const alpha = length < 2 * unitScale ? 0.35 : length < 8 * unitScale ? 0.55 : 0.78;
  return {
    x: previous.x + (raw.x - previous.x) * alpha,
    y: previous.y + (raw.y - previous.y) * alpha
  };
}

export function normalizeBounds(a: Point, b: Point): Bounds {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y)
  };
}

export function containsBounds(outer: Bounds, inner: Bounds): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
}

export function pointInBox(point: Point, bounds: Bounds): boolean {
  return point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height;
}

export function isTextInput(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}
