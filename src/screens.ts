import { pointInBounds } from './geometry';
import { allocateEdgeId, allocateNodeId, cloneArtifact, makeNode } from './scene';
import { TEMPLATES, isScreenNode } from './types';
export { isScreenNode } from './types';
import type { Artifact, Bounds, Point, SceneEdge, SceneNode } from './types';

export type ScreenKind = 'mobile' | 'tablet' | 'desktop';

const SCREEN_MARGIN = 96;
const SCREEN_GAP = 96;

export function screenKind(node: SceneNode): ScreenKind | null {
  if (node.role === 'screen.mobile') return 'mobile';
  if (node.role === 'screen.tablet') return 'tablet';
  if (node.role === 'screen.desktop') return 'desktop';
  return null;
}

export function addScreen(artifact: Artifact, kind: ScreenKind, center?: Point): { artifact: Artifact; id: string } {
  const next = cloneArtifact(artifact);
  const id = allocateNodeId(next);
  const spec = TEMPLATES[kind];
  const count = next.nodes.filter((node) => screenKind(node) === kind).length + 1;
  next.nodes.push(makeNode(id, 'group', nextScreenBounds(next, kind, center), {
    role: `screen.${kind}`,
    label: `${kind === 'mobile' ? 'Mobile' : kind === 'tablet' ? 'Tablet' : 'Desktop'} ${count}`,
    zIndex: 1,
    confidence: 1,
    style: { stroke: 'ink-muted', fill: 'paper', strokeWidth: 2 },
    snapped: true,
    sizeQuantum: 24
  }));
  return { artifact: next, id };
}

export function nextScreenBounds(artifact: Artifact, kind: ScreenKind, center?: Point): Bounds {
  const spec = TEMPLATES[kind];
  const canvas = TEMPLATES[artifact.template];
  const screens = artifact.nodes.filter(isScreenNode);
  if (center && screens.length === 0) {
    return {
      x: Math.round((center.x - spec.width / 2) / 24) * 24,
      y: Math.round((center.y - spec.height / 2) / 24) * 24,
      width: spec.width,
      height: spec.height
    };
  }
  if (screens.length === 0) {
    return { x: SCREEN_MARGIN, y: SCREEN_MARGIN, width: spec.width, height: spec.height };
  }
  const last = screens[screens.length - 1];
  let x = last.bounds.x + last.bounds.width + SCREEN_GAP;
  let y = last.bounds.y;
  if (x + spec.width > canvas.width - SCREEN_MARGIN / 2) {
    x = SCREEN_MARGIN;
    y = Math.max(...screens.map((screen) => screen.bounds.y + screen.bounds.height)) + SCREEN_GAP;
  }
  return { x, y, width: spec.width, height: spec.height };
}

export function containingScreenId(artifact: Artifact, bounds: Bounds): string | null {
  const containing = artifact.nodes
    .filter((node) => isScreenNode(node) && boundsWithin(node.bounds, bounds))
    .sort((a, b) => a.bounds.width * a.bounds.height - b.bounds.width * b.bounds.height);
  return containing[0]?.id ?? null;
}

export function syncScreenParents(artifact: Artifact): Artifact {
  for (const node of artifact.nodes) {
    if (node.source === 'template') continue;
    if (isScreenNode(node)) {
      node.parentId = null;
      continue;
    }
    const containingId = containingScreenId(artifact, node.bounds);
    const parent = node.parentId ? artifact.nodes.find((entry) => entry.id === node.parentId) : undefined;
    if (containingId && (!node.parentId || (parent && isScreenNode(parent)))) node.parentId = containingId;
    if (!containingId && parent && isScreenNode(parent)) node.parentId = null;
  }
  return artifact;
}

export function screenContentNodeIds(artifact: Artifact, screenId: string): string[] {
  const screen = artifact.nodes.find((node) => node.id === screenId && isScreenNode(node));
  if (!screen) return [];
  return artifact.nodes
    .filter((node) => node.id !== screenId && !isScreenNode(node) && (node.parentId === screenId || boundsWithin(screen.bounds, node.bounds)))
    .map((node) => node.id);
}

export function expandScreenSelection(artifact: Artifact, selection: string[]): string[] {
  const expanded = new Set(selection);
  for (const id of selection) {
    const screen = artifact.nodes.find((node) => node.id === id && isScreenNode(node));
    if (!screen) continue;
    const contentIds = new Set(screenContentNodeIds(artifact, id));
    for (const contentId of contentIds) expanded.add(contentId);
    for (const edge of artifact.edges) {
      const fromInside = edge.fromId ? contentIds.has(edge.fromId) : pointInBounds(edge.from, screen.bounds);
      const toInside = edge.toId ? contentIds.has(edge.toId) : pointInBounds(edge.to, screen.bounds);
      if ((!edge.fromId && fromInside) || (!edge.toId && toInside) || (fromInside && toInside)) expanded.add(edge.id);
    }
  }
  return [...expanded];
}

export function duplicateScreen(artifact: Artifact, screenId: string): { artifact: Artifact; id: string; selection: string[] } | null {
  const source = artifact.nodes.find((node) => node.id === screenId && isScreenNode(node));
  const kind = source ? screenKind(source) : null;
  if (!source || !kind) return null;

  const next = cloneArtifact(artifact);
  const bounds = nextScreenBounds(next, kind);
  const dx = bounds.x - source.bounds.x;
  const dy = bounds.y - source.bounds.y;
  const copiedScreenId = allocateNodeId(next);
  const copiedScreen = structuredClone(source);
  copiedScreen.id = copiedScreenId;
  copiedScreen.bounds = bounds;
  copiedScreen.label = source.label ? `${source.label} copy` : '';
  next.nodes.push(copiedScreen);

  const sourceContentIds = screenContentNodeIds(artifact, screenId);
  const idMap = new Map<string, string>();
  for (const sourceId of sourceContentIds) {
    const sourceNode = artifact.nodes.find((node) => node.id === sourceId);
    if (!sourceNode) continue;
    const copiedId = allocateNodeId(next);
    idMap.set(sourceId, copiedId);
    const copiedNode = structuredClone(sourceNode);
    copiedNode.id = copiedId;
    copiedNode.bounds = offsetBounds(copiedNode.bounds, dx, dy);
    copiedNode.points = copiedNode.points?.map((point) => offsetPoint(point, dx, dy));
    copiedNode.rawStroke = copiedNode.rawStroke?.map((point) => ({ ...offsetPoint(point, dx, dy), t: point.t }));
    next.nodes.push(copiedNode);
  }

  for (const copiedId of idMap.values()) {
    const copiedNode = next.nodes.find((node) => node.id === copiedId);
    if (!copiedNode?.parentId) continue;
    if (copiedNode.parentId === screenId) copiedNode.parentId = copiedScreenId;
    else if (idMap.has(copiedNode.parentId)) copiedNode.parentId = idMap.get(copiedNode.parentId)!;
  }

  const copiedEdgeIds: string[] = [];
  for (const sourceEdge of artifact.edges) {
    if (!edgeInsideScreen(artifact, sourceEdge, screenId, new Set(sourceContentIds))) continue;
    const copiedEdgeId = allocateEdgeId(next);
    const copiedEdge = structuredClone(sourceEdge);
    copiedEdge.id = copiedEdgeId;
    copiedEdge.fromId = copiedEdge.fromId ? idMap.get(copiedEdge.fromId) ?? null : null;
    copiedEdge.toId = copiedEdge.toId ? idMap.get(copiedEdge.toId) ?? null : null;
    copiedEdge.from = offsetPoint(copiedEdge.from, dx, dy);
    copiedEdge.to = offsetPoint(copiedEdge.to, dx, dy);
    next.edges.push(copiedEdge);
    copiedEdgeIds.push(copiedEdgeId);
  }

  return {
    artifact: syncScreenParents(next),
    id: copiedScreenId,
    selection: [copiedScreenId, ...sourceContentIds.map((id) => idMap.get(id)).filter((id): id is string => Boolean(id)), ...copiedEdgeIds]
  };
}

function boundsWithin(outer: Bounds, inner: Bounds): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
}

function edgeInsideScreen(artifact: Artifact, edge: SceneEdge, screenId: string, contentIds: Set<string>): boolean {
  const screen = artifact.nodes.find((node) => node.id === screenId);
  if (!screen) return false;
  const fromInside = edge.fromId ? contentIds.has(edge.fromId) : pointInBounds(edge.from, screen.bounds);
  const toInside = edge.toId ? contentIds.has(edge.toId) : pointInBounds(edge.to, screen.bounds);
  return fromInside && toInside;
}

function offsetBounds(bounds: Bounds, dx: number, dy: number): Bounds {
  return { ...bounds, ...offsetPoint(bounds, dx, dy) };
}

function offsetPoint(point: Point, dx: number, dy: number): Point {
  return { x: point.x + dx, y: point.y + dy };
}
