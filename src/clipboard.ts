import { edgeEndpoints } from './geometry';
import { allocateEdgeId, allocateNodeId, cloneArtifact } from './scene';
import { parseArtifact } from './serialization';
import { expandScreenSelection, syncScreenParents } from './screens';
import type { Artifact, Bounds, Point, SceneEdge, SceneNode } from './types';

const CLIPBOARD_FORMAT = 'wireframe-clipboard/v1';
const LEGACY_CLIPBOARD_FORMAT = 'lofi-clipboard/v1';

export interface SceneClipboardFragment {
  format: typeof CLIPBOARD_FORMAT;
  nodes: SceneNode[];
  edges: SceneEdge[];
}

export function createClipboardFragment(artifact: Artifact, selection: string[]): SceneClipboardFragment | null {
  const expanded = new Set(expandScreenSelection(artifact, selection));
  const nodes = artifact.nodes.filter((node) => expanded.has(node.id)).map((node) => structuredClone(node));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = artifact.edges
    .filter((edge) => expanded.has(edge.id) || Boolean(edge.fromId && nodeIds.has(edge.fromId) && edge.toId && nodeIds.has(edge.toId)))
    .map((edge) => {
      const copy = structuredClone(edge);
      const endpoints = edgeEndpoints(artifact, edge);
      copy.from = endpoints.from;
      copy.to = endpoints.to;
      return copy;
    });
  if (nodes.length === 0 && edges.length === 0) return null;
  return { format: CLIPBOARD_FORMAT, nodes, edges };
}

export function serializeClipboardFragment(fragment: SceneClipboardFragment): string {
  return JSON.stringify(fragment);
}

export function parseClipboardFragment(text: string): SceneClipboardFragment | null {
  try {
    const input = JSON.parse(text) as { format?: unknown; nodes?: unknown; edges?: unknown };
    if ((input.format !== CLIPBOARD_FORMAT && input.format !== LEGACY_CLIPBOARD_FORMAT) || !Array.isArray(input.nodes) || !Array.isArray(input.edges)) return null;
    const parsed = parseArtifact(JSON.stringify({ id: 'clipboard', nodes: input.nodes, edges: input.edges }));
    if (parsed.nodes.length === 0 && parsed.edges.length === 0) return null;
    return { format: CLIPBOARD_FORMAT, nodes: parsed.nodes, edges: parsed.edges };
  } catch {
    return null;
  }
}

export function clipboardFragmentBounds(fragment: SceneClipboardFragment): Bounds | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const node of fragment.nodes) {
    xs.push(node.bounds.x, node.bounds.x + node.bounds.width);
    ys.push(node.bounds.y, node.bounds.y + node.bounds.height);
  }
  for (const edge of fragment.edges) {
    xs.push(edge.from.x, edge.to.x);
    ys.push(edge.from.y, edge.to.y);
  }
  if (xs.length === 0 || ys.length === 0) return null;
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(1e-12, Math.max(...xs) - minX),
    height: Math.max(1e-12, Math.max(...ys) - minY)
  };
}

export function pasteClipboardFragment(
  artifact: Artifact,
  fragment: SceneClipboardFragment,
  targetCenter?: Point
): { artifact: Artifact; selection: string[] } {
  const next = cloneArtifact(artifact);
  const bounds = clipboardFragmentBounds(fragment);
  const sourceCenter = bounds ? { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 } : { x: 0, y: 0 };
  const center = targetCenter ?? { x: sourceCenter.x + 24, y: sourceCenter.y + 24 };
  const dx = center.x - sourceCenter.x;
  const dy = center.y - sourceCenter.y;
  const nodeIdMap = new Map<string, string>();
  const selection: string[] = [];

  for (const sourceNode of fragment.nodes) {
    const copiedId = allocateNodeId(next);
    nodeIdMap.set(sourceNode.id, copiedId);
    const copiedNode = structuredClone(sourceNode);
    copiedNode.id = copiedId;
    copiedNode.bounds = { ...copiedNode.bounds, x: copiedNode.bounds.x + dx, y: copiedNode.bounds.y + dy };
    copiedNode.points = copiedNode.points?.map((point) => ({ x: point.x + dx, y: point.y + dy }));
    copiedNode.rawStroke = copiedNode.rawStroke?.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy }));
    copiedNode.parentId = sourceNode.parentId ?? null;
    next.nodes.push(copiedNode);
    selection.push(copiedId);
  }

  const sourceNodeById = new Map(fragment.nodes.map((node) => [node.id, node]));
  const copiedNodeById = new Map(next.nodes.slice(-fragment.nodes.length).map((node) => [node.id, node]));
  for (const [sourceId, copiedId] of nodeIdMap) {
    const copiedNode = copiedNodeById.get(copiedId);
    const sourceParentId = sourceNodeById.get(sourceId)?.parentId;
    if (copiedNode) copiedNode.parentId = sourceParentId ? nodeIdMap.get(sourceParentId) ?? null : null;
  }

  const edgeIdMap = new Map<string, string>();
  for (const sourceEdge of fragment.edges) {
    edgeIdMap.set(sourceEdge.id, allocateEdgeId(next));
  }

  for (const sourceEdge of fragment.edges) {
    const copiedId = edgeIdMap.get(sourceEdge.id)!;
    const copiedEdge = structuredClone(sourceEdge);
    copiedEdge.id = copiedId;
    copiedEdge.fromId = sourceEdge.fromId ? nodeIdMap.get(sourceEdge.fromId) ?? edgeIdMap.get(sourceEdge.fromId) ?? null : null;
    copiedEdge.toId = sourceEdge.toId ? nodeIdMap.get(sourceEdge.toId) ?? edgeIdMap.get(sourceEdge.toId) ?? null : null;
    copiedEdge.from = { x: sourceEdge.from.x + dx, y: sourceEdge.from.y + dy };
    copiedEdge.to = { x: sourceEdge.to.x + dx, y: sourceEdge.to.y + dy };
    next.edges.push(copiedEdge);
    selection.push(copiedId);
  }

  return { artifact: syncScreenParents(next), selection };
}
