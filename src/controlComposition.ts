import { center, pointInBounds } from './geometry';
import type { RecognitionResult } from './recognition';
import { allocateNodeId, cloneArtifact, makeNode } from './scene';
import type { Artifact, Bounds, SceneEdge, SceneNode } from './types';

export interface ConsumedMark {
  targetId: string;
  component: 'image_placeholder' | 'dropdown' | 'toggle_switch';
}

export function consumeControlMark(artifact: Artifact, result: RecognitionResult): ConsumedMark | null;
/** @deprecated Zoom scale is ignored; control composition uses scene/template units. */
export function consumeControlMark(artifact: Artifact, result: RecognitionResult, zoomScale?: number): ConsumedMark | null;
export function consumeControlMark(artifact: Artifact, result: RecognitionResult, _scale = 1): ConsumedMark | null {
  if (isCrossMark(result)) {
    const host = findContainingNode(artifact, result.bounds, (node) =>
      node.primitive === 'box'
      && node.source !== 'template'
      && ['unknown', 'container', 'card', 'content', 'section'].includes(node.role)
    );
    if (!host) return null;
    host.primitive = 'image';
    host.role = 'image';
    host.state = undefined;
    host.layout.snapped = true;
    return { targetId: host.id, component: 'image_placeholder' };
  }

  if (isCaretMark(result)) {
    const markCenter = center(result.bounds);
    const host = findContainingNode(artifact, result.bounds, (node) => {
      if (node.primitive !== 'box' || node.source === 'template') return false;
      const aspect = node.bounds.width / Math.max(1, node.bounds.height);
      if (aspect < 2.2) return false;
      const rightEdge = node.bounds.x + node.bounds.width;
      return markCenter.x >= node.bounds.x + node.bounds.width * 0.55 && markCenter.x <= rightEdge + 8;
    });
    if (!host) return null;
    host.role = 'dropdown';
    host.state = undefined;
    return { targetId: host.id, component: 'dropdown' };
  }

  if (result.kind === 'ellipse') {
    const childCenter = center(result.bounds);
    const host = findContainingNode(artifact, result.bounds, (node) => {
      if (node.primitive !== 'box' && node.primitive !== 'ellipse') return false;
      if (node.source === 'template' || node.role === 'toggle') return false;
      const aspect = node.bounds.width / Math.max(1, node.bounds.height);
      const hostHeight = node.bounds.height;
      if (aspect < 1.6 || aspect > 3.4 || hostHeight < 20 || hostHeight > 72) return false;
      const xRatio = (childCenter.x - node.bounds.x) / Math.max(1, node.bounds.width);
      return xRatio > 0.12 && xRatio < 0.88 && Math.abs(xRatio - 0.5) > 0.1;
    });
    if (!host) return null;
    const xRatio = (childCenter.x - host.bounds.x) / Math.max(1, host.bounds.width);
    host.primitive = 'box';
    host.role = 'toggle';
    host.state = xRatio < 0.5 ? 'off' : 'on';
    host.layout.snapped = true;
    return { targetId: host.id, component: 'toggle_switch' };
  }

  return null;
}

function isCrossMark(result: RecognitionResult): boolean {
  if (result.kind !== 'path' || result.features.caret >= 0.55) return false;
  const width = result.bounds.width;
  const height = result.bounds.height;
  const aspect = width / Math.max(1, height);
  return result.features.crossings >= 1
    && result.features.crossings <= 4
    && result.features.vertices <= 10
    && width >= 10
    && height >= 10
    && width <= 180
    && height <= 180
    && aspect >= 0.45
    && aspect <= 2.2;
}

function isCaretMark(result: RecognitionResult): boolean {
  if (result.kind !== 'path') return false;
  const width = result.bounds.width;
  const height = result.bounds.height;
  return result.features.caret >= 0.55 && width >= 5 && width <= 42 && height >= 4 && height <= 34;
}

function findContainingNode(artifact: Artifact, markBounds: Bounds, predicate: (node: SceneNode) => boolean): SceneNode | undefined {
  const markCenter = center(markBounds);
  return artifact.nodes
    .filter((node) => predicate(node) && pointInBounds(markCenter, node.bounds) && overlapRatio(node.bounds, markBounds) >= 0.55)
    .sort((a, b) => a.bounds.width * a.bounds.height - b.bounds.width * b.bounds.height)[0];
}

function overlapRatio(host: Bounds, mark: Bounds): number {
  const x1 = Math.max(host.x, mark.x);
  const y1 = Math.max(host.y, mark.y);
  const x2 = Math.min(host.x + host.width, mark.x + mark.width);
  const y2 = Math.min(host.y + host.height, mark.y + mark.height);
  const overlap = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return overlap / Math.max(1, mark.width * mark.height);
}

interface MenuLine {
  edge: SceneEdge;
  x1: number;
  x2: number;
  y: number;
  length: number;
  centerX: number;
}

export function composeMenuIcon(artifact: Artifact, seedEdgeId: string): string | null;
/** @deprecated Zoom scale is ignored; menu composition uses scene/template units. */
export function composeMenuIcon(artifact: Artifact, seedEdgeId: string, zoomScale?: number): string | null;
export function composeMenuIcon(artifact: Artifact, seedEdgeId: string, _scale = 1): string | null {
  const lines = artifact.edges.map(menuLineForEdge).filter((line): line is MenuLine => Boolean(line));
  const seed = lines.find((line) => line.edge.id === seedEdgeId);
  if (!seed) return null;
  const nearby = lines
    .filter((line) => Math.abs(line.y - seed.y) <= 48)
    .sort((a, b) => Math.abs(a.y - seed.y) - Math.abs(b.y - seed.y))
    .slice(0, 8);
  if (nearby.length < 3) return null;

  const triples: MenuLine[][] = [];
  const others = nearby.filter((line) => line.edge.id !== seed.edge.id);
  for (let a = 0; a < others.length - 1; a += 1) {
    for (let b = a + 1; b < others.length; b += 1) triples.push([seed, others[a], others[b]]);
  }

  let best: MenuLine[] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const triple of triples) {
    const sorted = [...triple].sort((a, b) => a.y - b.y);
    const gaps = [Math.abs(sorted[1].y - sorted[0].y), Math.abs(sorted[2].y - sorted[1].y)];
    if (gaps.some((gap) => gap < 4 || gap > 18)) continue;
    const lengths = sorted.map((line) => line.length);
    if (lengths.some((length) => length < 16 || length > 72)) continue;
    const minLength = Math.min(...lengths);
    const maxLength = Math.max(...lengths);
    if (minLength / Math.max(1, maxLength) < 0.72) continue;
    const centers = sorted.map((line) => line.centerX);
    const centerSpread = Math.max(...centers) - Math.min(...centers);
    if (centerSpread > 10) continue;
    const minX = Math.min(...sorted.map((line) => line.x1));
    const maxX = Math.max(...sorted.map((line) => line.x2));
    const minY = Math.min(...sorted.map((line) => line.y));
    const maxY = Math.max(...sorted.map((line) => line.y));
    if (maxX - minX > 84 || maxY - minY > 48) continue;
    const score = centerSpread + (maxLength - minLength) + Math.abs(gaps[0] - gaps[1]) * 2;
    if (score < bestScore) {
      bestScore = score;
      best = sorted;
    }
  }
  if (!best) return null;

  const remove = new Set(best.map((line) => line.edge.id));
  artifact.edges = artifact.edges.filter((edge) => !remove.has(edge.id));
  const pad = 4;
  const minX = Math.min(...best.map((line) => line.x1)) - pad;
  const maxX = Math.max(...best.map((line) => line.x2)) + pad;
  const minY = Math.min(...best.map((line) => line.y)) - pad;
  const maxY = Math.max(...best.map((line) => line.y)) + pad;
  const id = allocateNodeId(artifact);
  artifact.nodes.push(makeNode(id, 'box', { x: minX, y: minY, width: maxX - minX, height: maxY - minY }, {
    role: 'menu',
    confidence: 0.86,
    snapped: true,
    zIndex: 10 + artifact.nodes.length,
    style: { fill: 'none', strokeWidth: 2 }
  }));
  return id;
}

function menuLineForEdge(edge: SceneEdge): MenuLine | null {
  if (edge.kind !== 'line' || edge.fromId || edge.toId) return null;
  if (edge.role !== 'divider' && edge.role !== 'unknown') return null;
  const dy = Math.abs(edge.to.y - edge.from.y);
  const dx = Math.abs(edge.to.x - edge.from.x);
  if (dy > 0.5 || dx < 1) return null;
  const x1 = Math.min(edge.from.x, edge.to.x);
  const x2 = Math.max(edge.from.x, edge.to.x);
  const y = (edge.from.y + edge.to.y) / 2;
  return { edge, x1, x2, y, length: x2 - x1, centerX: (x1 + x2) / 2 };
}

export function isStatefulControl(node: SceneNode): boolean {
  return node.role === 'checkbox' || node.role === 'radio' || node.role === 'toggle';
}

export function toggleControlState(original: Artifact, id: string): Artifact {
  const next = cloneArtifact(original);
  const node = next.nodes.find((entry) => entry.id === id);
  if (!node || !isStatefulControl(node)) return next;
  if (node.role === 'checkbox') node.state = node.state === 'checked' ? 'unchecked' : 'checked';
  if (node.role === 'radio') node.state = node.state === 'selected' ? 'unselected' : 'selected';
  if (node.role === 'toggle') node.state = node.state === 'on' ? 'off' : 'on';
  return next;
}
