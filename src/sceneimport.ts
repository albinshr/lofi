import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode } from './scene';
import type { Artifact, ArtifactKind, Bounds, Point, Primitive, TemplateKind } from './types';

export interface ImportedNodeInput {
  id?: string;
  primitive?: string;
  type?: string;
  role?: string;
  label?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  bounds?: Bounds;
  parentId?: string | null;
  zIndex?: number;
  state?: string;
  cornerRadius?: number;
  cornerSmoothing?: number;
  points?: Point[];
}

export interface ImportedEdgeInput {
  id?: string;
  kind?: string;
  role?: string;
  label?: string;
  fromId?: string | null;
  toId?: string | null;
  from?: Point;
  to?: Point;
}

export interface ImportedSceneInput {
  title?: string;
  kind?: ArtifactKind;
  template?: TemplateKind;
  nodes: ImportedNodeInput[];
  edges?: ImportedEdgeInput[];
}

const PRIMITIVES = new Set<Primitive>(['box', 'ellipse', 'diamond', 'parallelogram', 'document', 'database', 'text', 'image', 'path', 'group']);
const TEMPLATES = new Set<TemplateKind>(['mobile', 'tablet', 'desktop', 'design']);
const KINDS = new Set<ArtifactKind>(['ui-wireframe', 'architecture', 'flow', 'design-doc', 'ai-rd-system', 'mixed']);

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function nodeBounds(input: ImportedNodeInput, index: number): Bounds {
  if (input.bounds && finite(input.bounds.x) && finite(input.bounds.y) && finite(input.bounds.width) && finite(input.bounds.height)) {
    return { x: input.bounds.x, y: input.bounds.y, width: input.bounds.width, height: input.bounds.height };
  }
  if (finite(input.x) && finite(input.y) && finite(input.width) && finite(input.height)) {
    return { x: input.x, y: input.y, width: input.width, height: input.height };
  }
  throw new Error(`node ${index + 1} needs numeric x, y, width, and height (or a bounds object).`);
}

function bumpCounter(current: number, id: string, prefix: string): number {
  const match = new RegExp(`^${prefix}(\\d+)$`).exec(id);
  return match ? Math.max(current, Number(match[1]) + 1) : current;
}

export function normalizeImportedScene(input: ImportedSceneInput): Artifact {
  if (!input || !Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new Error('importScene needs at least one node.');
  }
  if (input.nodes.length > 200) throw new Error('importScene is limited to 200 nodes.');

  const template = input.template && TEMPLATES.has(input.template) ? input.template : 'design';
  const artifact = createArtifact(template, input.title?.trim() || 'Imported scene', false);
  artifact.kind = input.kind && KINDS.has(input.kind) ? input.kind : template === 'design' ? 'mixed' : 'ui-wireframe';
  artifact.metadata.createdBy = 'agent';
  artifact.metadata.updatedBy = 'agent';
  artifact.metadata.importedVia = 'scene-import';

  const usedIds = new Set<string>();
  for (const [index, entry] of input.nodes.entries()) {
    const bounds = nodeBounds(entry, index);
    if (bounds.width < 1 || bounds.height < 1) throw new Error(`node ${index + 1} width and height must be at least 1.`);
    const primitiveRaw = (entry.primitive ?? entry.type ?? 'box').toLowerCase();
    const primitive = (PRIMITIVES as Set<string>).has(primitiveRaw) ? (primitiveRaw as Primitive) : 'box';
    let id = entry.id?.trim() || allocateNodeId(artifact);
    while (usedIds.has(id)) id = `${id}x`;
    usedIds.add(id);
    artifact.metadata.nextNode = bumpCounter(artifact.metadata.nextNode ?? 1, id, 'n');
    artifact.nodes.push(makeNode(id, primitive, bounds, {
      role: entry.role ?? 'unknown',
      label: entry.label ?? '',
      parentId: entry.parentId ?? null,
      zIndex: finite(entry.zIndex) ? entry.zIndex : 10 + index,
      source: 'agent',
      confidence: 0.8,
      state: entry.state,
      style: {
        cornerRadius: finite(entry.cornerRadius) ? Math.max(0, entry.cornerRadius) : undefined,
        cornerSmoothing: finite(entry.cornerSmoothing) ? Math.min(100, Math.max(0, entry.cornerSmoothing)) : undefined
      },
      points: primitive === 'path' && Array.isArray(entry.points) ? entry.points.filter((point) => finite(point?.x) && finite(point?.y)) : undefined
    }));
  }

  const nodeIds = new Set(artifact.nodes.map((node) => node.id));
  for (const node of artifact.nodes) {
    if (node.parentId && !nodeIds.has(node.parentId)) node.parentId = null;
  }

  for (const entry of input.edges ?? []) {
    const fromId = entry.fromId && nodeIds.has(entry.fromId) ? entry.fromId : null;
    const toId = entry.toId && nodeIds.has(entry.toId) ? entry.toId : null;
    const fromNode = fromId ? artifact.nodes.find((node) => node.id === fromId) : undefined;
    const toNode = toId ? artifact.nodes.find((node) => node.id === toId) : undefined;
    const from: Point = entry.from && finite(entry.from.x) && finite(entry.from.y)
      ? entry.from
      : fromNode
        ? { x: fromNode.bounds.x + fromNode.bounds.width, y: fromNode.bounds.y + fromNode.bounds.height / 2 }
        : { x: 0, y: 0 };
    const to: Point = entry.to && finite(entry.to.x) && finite(entry.to.y)
      ? entry.to
      : toNode
        ? { x: toNode.bounds.x, y: toNode.bounds.y + toNode.bounds.height / 2 }
        : { x: from.x + 120, y: from.y };
    if (!fromId && !toId && !(entry.from && entry.to)) continue;
    let id = entry.id?.trim() || allocateEdgeId(artifact);
    while (artifact.edges.some((edge) => edge.id === id)) id = `${id}x`;
    artifact.metadata.nextEdge = bumpCounter(artifact.metadata.nextEdge ?? 1, id, 'e');
    const kind = entry.kind === 'line' ? 'line' : 'arrow';
    artifact.edges.push(makeEdge(id, kind, from, to, {
      role: entry.role ?? 'unknown',
      label: entry.label ?? '',
      fromId,
      toId,
      source: 'agent',
      confidence: 0.8
    }));
  }

  return artifact;
}
