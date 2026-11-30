import type { CameraState } from './camera';
import { nearestNodeWithin } from './geometry';
import { cloneArtifact } from './scene';
import { expandScreenSelection, syncScreenParents } from './screens';
import type { Artifact, Bounds, Point, SceneNode } from './types';

export type Tool = 'select' | 'draw' | 'erase' | 'text';
export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';
export type EdgeEnd = 'from' | 'to';

export type DragState =
  | { type: 'draw'; moved?: boolean }
  | { type: 'marquee'; start: Point }
  | { type: 'move'; start: Point; original: Artifact; moved: boolean }
  | { type: 'resize'; start: Point; original: Artifact; id: string; corner: ResizeCorner; moved: boolean }
  | { type: 'endpoint'; original: Artifact; id: string; end: EdgeEnd; moved: boolean }
  | { type: 'pan'; startClient: Point; startCamera: CameraState }
  | { type: 'erase' };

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


export function findEdgeConnections(artifact: Artifact, from: Point, to: Point, radius: number): { fromNode?: SceneNode; toNode?: SceneNode } {
  const fromNode = nearestNodeWithin(artifact, from, radius);
  const toNode = nearestNodeWithin(artifact, to, radius, fromNode ? [fromNode.id] : []);
  return { fromNode, toNode };
}

export function moveEdgeEndpoint(original: Artifact, id: string, end: EdgeEnd, point: Point, radius = 12): Artifact {
  const next = cloneArtifact(original);
  const edge = next.edges.find((entry) => entry.id === id);
  if (!edge) return next;
  const otherId = end === 'from' ? edge.toId : edge.fromId;
  const hit = nearestNodeWithin(next, point, radius, otherId ? [otherId] : []);
  if (end === 'from') {
    edge.from = { x: point.x, y: point.y };
    edge.fromId = hit?.id ?? null;
  } else {
    edge.to = { x: point.x, y: point.y };
    edge.toId = hit?.id ?? null;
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
