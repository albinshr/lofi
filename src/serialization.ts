import { boundsIntersect, edgeEndpoints } from './geometry';
import { DEFAULT_NODE_LAYOUT, DEFAULT_NODE_STYLE } from './types';
import type { Artifact, Bounds, IntentNote, Point, SceneEdge, SceneNode, StrokePoint } from './types';

const INTENT_NOTE_STATUSES = new Set<IntentNote['status']>(['open', 'queued', 'interpreting', 'preview-ready', 'applied', 'dismissed', 'stale']);
const ACTIVE_INTENT_NOTE_STATUSES = new Set<IntentNote['status']>(['open', 'queued', 'interpreting', 'preview-ready', 'stale']);
const ARTIFACT_KINDS = new Set<Artifact['kind']>(['ui-wireframe', 'architecture', 'flow', 'design-doc', 'ai-rd-system', 'mixed']);
const TEMPLATE_KINDS = new Set<Artifact['template']>(['mobile', 'tablet', 'desktop', 'design']);
const ARTIFACT_STATUSES = new Set<Artifact['status']>(['draft', 'ready']);
const SOURCES = new Set(['user', 'agent', 'template']);
const OPERATIONAL_METADATA_KEYS = new Set(['updatedBy', 'nextNode', 'nextEdge', 'nextNote', 'approvedVersionId']);

export type ProjectionMode = 'summary' | 'diff' | 'selection' | 'viewport' | 'full';

export interface ProjectionOptions {
  base?: Artifact;
  selection?: string[];
  viewport?: Bounds;
}

export type CompactNode = Record<string, unknown> & { id: string; primitive: string };
export type CompactEdge = Record<string, unknown> & { id: string; kind: string };
export type CompactIntentNote = Record<string, unknown> & { id: string; body: string; createdRev: number };
export type CompactArtifact = Record<string, unknown> & { id: string; nodes: CompactNode[]; edges: CompactEdge[] };

export interface SceneArtifactDiff {
  kind?: Artifact['kind'];
  template?: Artifact['template'];
  title?: string;
  status?: Artifact['status'];
}

export type SceneMetadataDiff = Record<string, string | number | null | undefined>;

export interface SceneDiff {
  sinceRev: number;
  rev: number;
  upsertNodes: CompactNode[];
  upsertEdges: CompactEdge[];
  deleteNodes: string[];
  deleteEdges: string[];
  artifact?: SceneArtifactDiff;
  metadata?: SceneMetadataDiff;
  upsertIntentNotes?: CompactIntentNote[];
  deleteIntentNotes?: string[];
  replaceIntentNotes?: CompactIntentNote[];
  nextNote?: number;
}

export function toCompactArtifact(artifact: Artifact): CompactArtifact {
  const compact: CompactArtifact = {
    id: artifact.id,
    kind: artifact.kind,
    template: artifact.template,
    title: artifact.title,
    rev: artifact.rev,
    nodes: artifact.nodes.map(compactNode),
    edges: artifact.edges.map(compactEdge),
    metadata: compactMetadata(artifact)
  };
  if (artifact.status !== 'draft') compact.status = artifact.status;
  if (artifact.intentNotes && artifact.intentNotes.length > 0) compact.intentNotes = artifact.intentNotes.map(compactIntentNote);
  return compact;
}

function compactIntentNote(note: IntentNote): CompactIntentNote {
  const output: CompactIntentNote = { id: note.id, body: note.body, createdRev: note.createdRev };
  if (note.targetIds.length > 0) output.targetIds = [...note.targetIds];
  if (note.anchor) output.anchor = exactPoint(note.anchor);
  if (note.status !== 'open') output.status = note.status;
  if (note.resolution) {
    const resolution: Record<string, unknown> = {};
    if (note.resolution.rev !== undefined) resolution.rev = note.resolution.rev;
    if (note.resolution.versionId !== undefined) resolution.versionId = note.resolution.versionId;
    if (note.resolution.summary !== undefined) resolution.summary = note.resolution.summary;
    if (note.resolution.confidence !== undefined) resolution.confidence = roundConfidence(note.resolution.confidence);
    if (Object.keys(resolution).length > 0) output.resolution = resolution;
  }
  return output;
}

export function parseIntentNote(input: unknown): IntentNote {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('intent note must be an object');
  const candidate = input as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || candidate.id === '') throw new Error('intent note id must be a nonempty string');
  if (typeof candidate.body !== 'string' || candidate.body.trim() === '') throw new Error(`intent note ${candidate.id} body must be a nonempty string`);
  if (!Number.isInteger(candidate.createdRev) || Number(candidate.createdRev) < 0) throw new Error(`intent note ${candidate.id} createdRev must be a nonnegative integer`);
  const targetIds = candidate.targetIds ?? [];
  if (!Array.isArray(targetIds) || targetIds.some((id) => typeof id !== 'string' || id === '')) throw new Error(`intent note ${candidate.id} targetIds must be an array of nonempty strings`);
  if (new Set(targetIds).size !== targetIds.length) throw new Error(`intent note ${candidate.id} targetIds contains duplicates`);
  const status = candidate.status ?? 'open';
  if (!INTENT_NOTE_STATUSES.has(status as IntentNote['status'])) throw new Error(`intent note ${candidate.id} status is invalid: ${String(status)}`);
  let anchor: Point | undefined;
  if (candidate.anchor !== undefined) {
    const point = candidate.anchor as Point;
    if (!point || typeof point !== 'object' || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error(`intent note ${candidate.id} anchor is malformed`);
    anchor = exactPoint(point);
  }
  let resolution: IntentNote['resolution'];
  if (candidate.resolution !== undefined) {
    const input2 = candidate.resolution as Record<string, unknown>;
    if (!input2 || typeof input2 !== 'object' || Array.isArray(input2)) throw new Error(`intent note ${candidate.id} resolution is malformed`);
    resolution = {};
    if (input2.rev !== undefined) {
      if (!Number.isInteger(input2.rev) || Number(input2.rev) < 0) throw new Error(`intent note ${candidate.id} resolution rev must be a nonnegative integer`);
      resolution.rev = Number(input2.rev);
    }
    if (input2.versionId !== undefined) {
      if (typeof input2.versionId !== 'string') throw new Error(`intent note ${candidate.id} resolution versionId must be a string`);
      resolution.versionId = input2.versionId;
    }
    if (input2.summary !== undefined) {
      if (typeof input2.summary !== 'string') throw new Error(`intent note ${candidate.id} resolution summary must be a string`);
      resolution.summary = input2.summary;
    }
    if (input2.confidence !== undefined) {
      if (!Number.isFinite(input2.confidence) || Number(input2.confidence) < 0 || Number(input2.confidence) > 1) throw new Error(`intent note ${candidate.id} resolution confidence must be between 0 and 1`);
      resolution.confidence = Number(input2.confidence);
    }
    if (Object.keys(resolution).length === 0) resolution = undefined;
  }
  return {
    id: candidate.id,
    body: candidate.body,
    targetIds: [...targetIds],
    anchor,
    createdRev: Number(candidate.createdRev),
    status: status as IntentNote['status'],
    resolution
  };
}

function compactMetadata(artifact: Artifact): Record<string, unknown> {
  const metadata: Record<string, unknown> = { ...artifact.metadata };
  if (metadata.createdBy === 'user') delete metadata.createdBy;
  if (metadata.updatedBy === 'user') delete metadata.updatedBy;
  return metadata;
}

function semanticMetadataEntries(metadata: Artifact['metadata']): Array<[string, string | number]> {
  return Object.entries(metadata).filter((entry): entry is [string, string | number] => !OPERATIONAL_METADATA_KEYS.has(entry[0]) && entry[1] !== undefined);
}

function diffSemanticMetadata(base: Artifact['metadata'], current: Artifact['metadata']): SceneMetadataDiff | undefined {
  const baseEntries = new Map(semanticMetadataEntries(base));
  const currentEntries = new Map(semanticMetadataEntries(current));
  const diff: SceneMetadataDiff = {};
  for (const [key, value] of currentEntries) {
    if (baseEntries.get(key) !== value) diff[key] = value;
  }
  for (const key of baseEntries.keys()) {
    if (!currentEntries.has(key)) diff[key] = null;
  }
  return Object.keys(diff).length > 0 ? diff : undefined;
}

function validateArtifactDiff(input: SceneArtifactDiff): void {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('diff artifact must be an object');
  const allowed = new Set(['kind', 'template', 'title', 'status']);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) throw new Error(`diff artifact field is unsupported: ${key}`);
  }
  if (input.kind !== undefined && !ARTIFACT_KINDS.has(input.kind)) throw new Error(`diff artifact kind is invalid: ${String(input.kind)}`);
  if (input.template !== undefined && !TEMPLATE_KINDS.has(input.template)) throw new Error(`diff artifact template is invalid: ${String(input.template)}`);
  if (input.title !== undefined && typeof input.title !== 'string') throw new Error('diff artifact title must be a string');
  if (input.status !== undefined && !ARTIFACT_STATUSES.has(input.status)) throw new Error(`diff artifact status is invalid: ${String(input.status)}`);
}

function validateMetadataDiff(input: SceneMetadataDiff): void {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('diff metadata must be an object');
  for (const [key, value] of Object.entries(input)) {
    if (key === '') throw new Error('diff metadata keys must be nonempty strings');
    if (OPERATIONAL_METADATA_KEYS.has(key)) throw new Error(`diff metadata field is operational and cannot be patched: ${key}`);
    if (key === 'createdBy' && (typeof value !== 'string' || !SOURCES.has(value))) throw new Error(`diff metadata createdBy is invalid: ${String(value)}`);
    if (value === null || value === undefined) continue;
    if (typeof value !== 'string' && typeof value !== 'number') throw new Error(`diff metadata ${key} must be a string, number, null, or undefined`);
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`diff metadata ${key} must be finite`);
  }
}

function compactNode(node: SceneNode): CompactNode {
  const output: CompactNode = {
    id: node.id,
    primitive: node.primitive,
    bounds: exactBounds(node.bounds)
  };
  if (node.role !== 'unknown') output.role = node.role;
  if (node.label !== '') output.label = node.label;
  if (node.parentId !== null) output.parentId = node.parentId;
  if (node.zIndex !== 10) output.zIndex = node.zIndex;
  if (node.source !== 'user') output.source = node.source;
  if (node.status !== 'draft') output.status = node.status;
  if (node.confidence !== 1) output.confidence = roundConfidence(node.confidence);
  if (node.intent !== 'artifact') output.intent = node.intent;
  if (node.state) output.state = node.state;
  const style: Record<string, unknown> = {};
  if (node.style.stroke !== DEFAULT_NODE_STYLE.stroke) style.stroke = node.style.stroke;
  if (node.style.fill !== DEFAULT_NODE_STYLE.fill) style.fill = node.style.fill;
  if (node.style.strokeWidth !== DEFAULT_NODE_STYLE.strokeWidth) style.strokeWidth = node.style.strokeWidth;
  if (node.style.cornerRadius !== undefined) style.cornerRadius = node.style.cornerRadius;
  if (node.style.cornerSmoothing !== undefined) style.cornerSmoothing = node.style.cornerSmoothing;
  if (Object.keys(style).length > 0) output.style = style;
  const layout: Record<string, unknown> = {};
  if (node.layout.snapped !== DEFAULT_NODE_LAYOUT.snapped) layout.snapped = node.layout.snapped;
  if (node.layout.snapTarget) layout.snapTarget = node.layout.snapTarget;
  if (node.layout.sizeQuantum) layout.sizeQuantum = node.layout.sizeQuantum;
  if (node.layout.constraints.length > 0) layout.constraints = node.layout.constraints;
  if (Object.keys(layout).length > 0) output.layout = layout;
  if (node.points && node.points.length > 0) output.points = node.points.map(exactPoint);
  return output;
}

function compactEdge(edge: SceneEdge): CompactEdge {
  const output: CompactEdge = { id: edge.id, kind: edge.kind };
  if (edge.role !== 'unknown') output.role = edge.role;
  if (edge.label !== '') output.label = edge.label;
  if (edge.fromId) output.fromId = edge.fromId;
  if (edge.toId) output.toId = edge.toId;
  if (!edge.fromId) output.from = exactPoint(edge.from);
  if (!edge.toId) output.to = exactPoint(edge.to);
  if (edge.fromId && edge.fromAnchor) output.fromAnchor = exactPoint(edge.fromAnchor);
  if (edge.toId && edge.toAnchor) output.toAnchor = exactPoint(edge.toAnchor);
  if (edge.direction !== 'forward') output.direction = edge.direction;
  if (edge.source !== 'user') output.source = edge.source;
  if (edge.status !== 'draft') output.status = edge.status;
  if (edge.confidence !== 1) output.confidence = roundConfidence(edge.confidence);
  if (edge.intent !== 'artifact') output.intent = edge.intent;
  if (edge.strokeWidth !== undefined && edge.strokeWidth !== 2) output.strokeWidth = edge.strokeWidth;
  return output;
}

export function serializeArtifact(artifact: Artifact): string {
  return JSON.stringify(toCompactArtifact(artifact), null, 2);
}

export function parseArtifact(json: string): Artifact {
  return hydrateCompactArtifact(JSON.parse(json) as Partial<CompactArtifact>);
}

export function hydrateCompactArtifact(compact: Partial<CompactArtifact>): Artifact {
  const artifact: Artifact = {
    id: String(compact.id ?? 'a1'),
    kind: (compact.kind as Artifact['kind']) ?? 'mixed',
    template: (compact.template as Artifact['template']) ?? 'design',
    title: String(compact.title ?? 'Untitled artifact'),
    status: compact.status === 'ready' ? 'ready' : 'draft',
    rev: Number(compact.rev ?? 0),
    nodes: Array.isArray(compact.nodes) ? compact.nodes.map(parseNode) : [],
    edges: Array.isArray(compact.edges) ? compact.edges.map(parseEdge) : [],
    metadata: {
      createdBy: 'user',
      updatedBy: 'user',
      nextNode: 1,
      nextEdge: 1,
      ...(compact.metadata as Artifact['metadata'] | undefined)
    }
  };
  artifact.metadata.nextNode = Math.max(Number(artifact.metadata.nextNode ?? 1), nextCounter(artifact.nodes.map((node) => node.id), 'n'));
  artifact.metadata.nextEdge = Math.max(Number(artifact.metadata.nextEdge ?? 1), nextCounter(artifact.edges.map((edge) => edge.id), 'e'));
  if (compact.intentNotes !== undefined && !Array.isArray(compact.intentNotes)) throw new Error('intentNotes must be an array');
  if (Array.isArray(compact.intentNotes)) {
    if (compact.intentNotes.length > 0) artifact.intentNotes = compact.intentNotes.map(parseIntentNote);
    const seen = new Set<string>();
    for (const note of artifact.intentNotes ?? []) {
      if (seen.has(note.id)) throw new Error(`duplicate intent note id ${note.id}`);
      seen.add(note.id);
    }
  }
  const nextNote = artifact.metadata.nextNote;
  if (nextNote !== undefined && (typeof nextNote !== 'number' || !Number.isInteger(nextNote) || nextNote < 1)) {
    throw new Error('metadata.nextNote must be a positive integer');
  }
  if ((artifact.intentNotes?.length ?? 0) > 0 || nextNote !== undefined) {
    artifact.metadata.nextNote = Math.max(nextNote ?? 1, nextCounter((artifact.intentNotes ?? []).map((note) => note.id), 'c'));
  }
  return artifact;
}

function parseNode(input: CompactNode): SceneNode {
  const style = (input.style ?? {}) as Partial<SceneNode['style']>;
  const layout = (input.layout ?? {}) as Partial<SceneNode['layout']>;
  return {
    id: String(input.id),
    primitive: input.primitive as SceneNode['primitive'],
    role: String(input.role ?? 'unknown'),
    label: String(input.label ?? ''),
    bounds: exactBounds((input.bounds ?? { x: 0, y: 0, width: 24, height: 24 }) as SceneNode['bounds']),
    parentId: (input.parentId as string | null) ?? null,
    zIndex: Number(input.zIndex ?? 10),
    source: (input.source as SceneNode['source']) ?? 'user',
    status: (input.status as SceneNode['status']) ?? 'draft',
    confidence: Number(input.confidence ?? 1),
    style: { ...DEFAULT_NODE_STYLE, ...style },
    layout: {
      snapped: Boolean(layout.snapped ?? false),
      snapTarget: layout.snapTarget,
      sizeQuantum: layout.sizeQuantum,
      constraints: Array.isArray(layout.constraints) ? layout.constraints : []
    },
    intent: (input.intent as SceneNode['intent']) ?? 'artifact',
    state: typeof input.state === 'string' ? input.state : undefined,
    points: Array.isArray(input.points) ? (input.points as Point[]).map(exactPoint) : undefined,
    rawStroke: Array.isArray(input.rawStroke) ? (input.rawStroke as StrokePoint[]).map((point) => ({ ...exactPoint(point), t: point.t })) : undefined
  };
}

function parseEdge(input: CompactEdge): SceneEdge {
  return {
    id: String(input.id),
    kind: input.kind as SceneEdge['kind'],
    role: String(input.role ?? 'unknown'),
    label: String(input.label ?? ''),
    fromId: (input.fromId as string | null) ?? null,
    toId: (input.toId as string | null) ?? null,
    from: exactPoint((input.from ?? { x: 0, y: 0 }) as Point),
    to: exactPoint((input.to ?? { x: 0, y: 0 }) as Point),
    fromAnchor: input.fromAnchor ? exactPoint(input.fromAnchor as Point) : undefined,
    toAnchor: input.toAnchor ? exactPoint(input.toAnchor as Point) : undefined,
    direction: 'forward',
    source: (input.source as SceneEdge['source']) ?? 'user',
    status: (input.status as SceneEdge['status']) ?? 'draft',
    confidence: Number(input.confidence ?? 1),
    intent: (input.intent as SceneEdge['intent']) ?? 'artifact',
    strokeWidth: typeof input.strokeWidth === 'number' ? input.strokeWidth : undefined
  };
}

function nextCounter(ids: string[], prefix: string): number {
  const max = ids.reduce((highest, id) => {
    if (!id.startsWith(prefix)) return highest;
    return Math.max(highest, Number(id.slice(prefix.length)) || 0);
  }, 0);
  return max + 1;
}

function effectiveNextNote(artifact: Artifact): number {
  const metadataNext = artifact.metadata.nextNote;
  const counter = typeof metadataNext === 'number' && Number.isInteger(metadataNext) && metadataNext >= 1 ? metadataNext : 1;
  return Math.max(counter, nextCounter((artifact.intentNotes ?? []).map((note) => note.id), 'c'));
}

function exactBounds(bounds: SceneNode['bounds']): SceneNode['bounds'] {
  return {
    x: bounds.x,
    y: bounds.y,
    width: Math.max(1e-12, bounds.width),
    height: Math.max(1e-12, bounds.height)
  };
}

function exactPoint(point: Point): Point {
  return { x: point.x, y: point.y };
}

function roundConfidence(value: number): number {
  return Math.round(value * 100) / 100;
}

export function summaryMarkdown(artifact: Artifact): string {
  const lines = summaryHeader(artifact);
  appendSummaryEntries(lines, artifact.nodes, artifact.edges);
  return lines.join('\n');
}

function viewportSummaryMarkdown(artifact: Artifact, viewport: Bounds): string {
  const selected = selectViewportScene(artifact, viewport);
  const omittedNodes = artifact.nodes.length - selected.nodes.length;
  const omittedEdges = artifact.edges.length - selected.edges.length;
  const lines = summaryHeader(artifact);
  if (omittedNodes > 0 || omittedEdges > 0 || selected.contextNodes.length > 0) {
    lines.push(`viewport: ${compactNumber(viewport.x)},${compactNumber(viewport.y)} ${compactNumber(viewport.width)}×${compactNumber(viewport.height)}`);
    lines.push(`viewport detail: ${selected.nodes.length} nodes (${selected.contextNodes.length} context), ${selected.edges.length} edges; omitted ${omittedNodes} nodes, ${omittedEdges} edges`);
  }
  appendSummaryEntries(lines, selected.nodes, selected.edges, new Set(selected.contextNodes.map((node) => node.id)));
  return lines.join('\n');
}

function summaryHeader(artifact: Artifact): string[] {
  return [
    `# ${artifact.title}`,
    `template: ${artifact.template}; kind: ${artifact.kind}; rev: ${artifact.rev}`,
    `nodes: ${artifact.nodes.length}; edges: ${artifact.edges.length}`
  ];
}

function appendSummaryEntries(lines: string[], nodes: SceneNode[], edges: SceneEdge[], contextNodeIds: Set<string> = new Set()): void {
  for (const node of nodes) {
    const label = node.label ? ` “${node.label}”` : '';
    const context = contextNodeIds.has(node.id) ? ' [context]' : '';
    lines.push(`- ${node.id}: ${node.primitive}/${node.role}${label}${context} @ ${node.bounds.x},${node.bounds.y} ${node.bounds.width}×${node.bounds.height}`);
  }
  for (const edge of edges) {
    lines.push(`- ${edge.id}: ${edge.kind}/${edge.role} ${edge.fromId ?? 'floating'} -> ${edge.toId ?? 'floating'}`);
  }
}

export function diffArtifacts(base: Artifact, current: Artifact): SceneDiff {
  const baseNodes = new Map(base.nodes.map((node) => [node.id, node]));
  const currentNodes = new Map(current.nodes.map((node) => [node.id, node]));
  const baseEdges = new Map(base.edges.map((edge) => [edge.id, edge]));
  const currentEdges = new Map(current.edges.map((edge) => [edge.id, edge]));
  const upsertNodes = current.nodes.filter((node) => JSON.stringify(compactNode(node)) !== JSON.stringify(baseNodes.get(node.id) ? compactNode(baseNodes.get(node.id)!) : undefined)).map(compactNode);
  const upsertEdges = current.edges.filter((edge) => JSON.stringify(compactEdge(edge)) !== JSON.stringify(baseEdges.get(edge.id) ? compactEdge(baseEdges.get(edge.id)!) : undefined)).map(compactEdge);
  const nextNote = effectiveNextNote(current);
  const artifactDiff: SceneArtifactDiff = {};
  if (base.kind !== current.kind) artifactDiff.kind = current.kind;
  if (base.template !== current.template) artifactDiff.template = current.template;
  if (base.title !== current.title) artifactDiff.title = current.title;
  if (base.status !== current.status) artifactDiff.status = current.status;
  const metadataDiff = diffSemanticMetadata(base.metadata, current.metadata);
  return {
    sinceRev: base.rev,
    rev: current.rev,
    upsertNodes,
    upsertEdges,
    deleteNodes: [...baseNodes.keys()].filter((id) => !currentNodes.has(id)),
    deleteEdges: [...baseEdges.keys()].filter((id) => !currentEdges.has(id)),
    ...(Object.keys(artifactDiff).length > 0 ? { artifact: artifactDiff } : {}),
    ...(metadataDiff ? { metadata: metadataDiff } : {}),
    replaceIntentNotes: (current.intentNotes ?? []).map(compactIntentNote),
    nextNote
  };
}

export function applySceneDiff(base: Artifact, diff: SceneDiff): Artifact {
  if (diff.sinceRev !== base.rev) throw new Error(`stale diff: sinceRev ${diff.sinceRev}, scene rev ${base.rev}`);
  if (diff.artifact !== undefined) validateArtifactDiff(diff.artifact);
  if (diff.metadata !== undefined) validateMetadataDiff(diff.metadata);
  if (diff.replaceIntentNotes !== undefined && !Array.isArray(diff.replaceIntentNotes)) throw new Error('diff replaceIntentNotes must be an array');
  if (diff.replaceIntentNotes !== undefined && (diff.upsertIntentNotes !== undefined || diff.deleteIntentNotes !== undefined)) throw new Error('diff replaceIntentNotes cannot be combined with upsertIntentNotes or deleteIntentNotes');
  if (diff.upsertIntentNotes !== undefined && !Array.isArray(diff.upsertIntentNotes)) throw new Error('diff upsertIntentNotes must be an array');
  if (diff.deleteIntentNotes !== undefined && (!Array.isArray(diff.deleteIntentNotes) || diff.deleteIntentNotes.some((id) => typeof id !== 'string' || id === ''))) throw new Error('diff deleteIntentNotes must be an array of nonempty strings');
  if (diff.upsertIntentNotes && new Set(diff.upsertIntentNotes.map((note) => note?.id)).size !== diff.upsertIntentNotes.length) throw new Error('diff upsertIntentNotes contains duplicate intent note ids');
  if (diff.replaceIntentNotes && new Set(diff.replaceIntentNotes.map((note) => note?.id)).size !== diff.replaceIntentNotes.length) throw new Error('diff replaceIntentNotes contains duplicate intent note ids');
  if (diff.nextNote !== undefined && (!Number.isInteger(diff.nextNote) || diff.nextNote < 1)) throw new Error('diff nextNote must be a positive integer');
  const replacementNotes = diff.replaceIntentNotes?.map(parseIntentNote);
  const next = structuredClone(base);
  const upsertNodes = new Map(diff.upsertNodes.map((node) => [node.id, parseNode(node)]));
  const upsertEdges = new Map(diff.upsertEdges.map((edge) => [edge.id, parseEdge(edge)]));
  const upsertNotes = new Map((diff.upsertIntentNotes ?? []).map((note) => [note.id, parseIntentNote(note)]));
  const deleteNodes = new Set(diff.deleteNodes);
  const deleteEdges = new Set(diff.deleteEdges);
  const deleteNotes = new Set(diff.deleteIntentNotes ?? []);

  next.nodes = base.nodes
    .filter((node) => !deleteNodes.has(node.id))
    .map((node) => upsertNodes.get(node.id) ?? structuredClone(node));
  for (const [id, node] of upsertNodes) {
    if (!base.nodes.some((entry) => entry.id === id)) next.nodes.push(node);
  }

  next.edges = base.edges
    .filter((edge) => !deleteEdges.has(edge.id))
    .map((edge) => upsertEdges.get(edge.id) ?? structuredClone(edge));
  for (const [id, edge] of upsertEdges) {
    if (!base.edges.some((entry) => entry.id === id)) next.edges.push(edge);
  }

  if (replacementNotes !== undefined) {
    next.intentNotes = replacementNotes.length > 0 ? replacementNotes : undefined;
  } else if (diff.upsertIntentNotes !== undefined || diff.deleteIntentNotes !== undefined) {
    const notes = (base.intentNotes ?? [])
      .filter((note) => !deleteNotes.has(note.id))
      .map((note) => upsertNotes.get(note.id) ?? structuredClone(note));
    for (const [id, note] of upsertNotes) {
      if (!notes.some((entry) => entry.id === id)) notes.push(note);
    }
    next.intentNotes = notes.length > 0 ? notes : undefined;
  }

  if (diff.artifact) {
    if (diff.artifact.kind !== undefined) next.kind = diff.artifact.kind;
    if (diff.artifact.template !== undefined) next.template = diff.artifact.template;
    if (diff.artifact.title !== undefined) next.title = diff.artifact.title;
    if (diff.artifact.status !== undefined) next.status = diff.artifact.status;
  }
  if (diff.metadata) {
    for (const [key, value] of Object.entries(diff.metadata)) {
      if (value === null || value === undefined) delete next.metadata[key];
      else next.metadata[key] = value;
    }
  }

  next.rev = diff.rev;
  next.metadata.nextNode = Math.max(Number(next.metadata.nextNode ?? 1), nextCounter(next.nodes.map((node) => node.id), 'n'));
  next.metadata.nextEdge = Math.max(Number(next.metadata.nextEdge ?? 1), nextCounter(next.edges.map((edge) => edge.id), 'e'));
  if (next.metadata.nextNote !== undefined || (next.intentNotes?.length ?? 0) > 0 || diff.nextNote !== undefined) {
    const metadataNext = typeof next.metadata.nextNote === 'number' && Number.isInteger(next.metadata.nextNote) && next.metadata.nextNote >= 1 ? next.metadata.nextNote : 1;
    next.metadata.nextNote = Math.max(metadataNext, diff.nextNote ?? 1, nextCounter((next.intentNotes ?? []).map((note) => note.id), 'c'));
  }
  return next;
}

function diffProjection(artifact: Artifact, base?: Artifact) {
  return { mode: 'diff', ...(base ? diffArtifacts(base, artifact) : { rev: artifact.rev, upsertNodes: [], upsertEdges: [], deleteNodes: [], deleteEdges: [] }) };
}

export function buildProjection(
  artifact: Artifact,
  mode: ProjectionMode,
  options: ProjectionOptions = {}
): Record<string, unknown> {
  if (mode === 'summary') {
    if (!options.viewport) return { mode, rev: artifact.rev };
    const selected = selectViewportScene(artifact, options.viewport);
    return {
      mode,
      rev: artifact.rev,
      viewport: exactBounds(options.viewport),
      stats: {
        ...projectionStats(artifact, selected.nodes.length, selected.edges.length),
        visibleNodes: selected.visibleNodes.length,
        contextNodes: selected.contextNodes.length
      }
    };
  }

  if (mode === 'diff') return diffProjection(artifact, options.base);
  if (mode === 'selection') {
    const selection = new Set(options.selection ?? []);
    const selectedEdges = artifact.edges
      .filter((edge) => selection.has(edge.id) || (edge.fromId && selection.has(edge.fromId)) || (edge.toId && selection.has(edge.toId)));
    const referencedNodeIds = new Set(selection);
    for (const edge of selectedEdges) {
      if (edge.fromId) referencedNodeIds.add(edge.fromId);
      if (edge.toId) referencedNodeIds.add(edge.toId);
    }
    const includedNodeIds = expandNodeContext(artifact, referencedNodeIds);
    const nodes = artifact.nodes.filter((node) => includedNodeIds.has(node.id)).map(compactNode);
    const edges = selectedEdges.map(compactEdge);
    return {
      mode,
      rev: artifact.rev,
      nodes,
      edges,
      stats: {
        ...projectionStats(artifact, nodes.length, edges.length),
        contextNodes: nodes.length - artifact.nodes.filter((node) => selection.has(node.id)).length
      }
    };
  }
  if (mode === 'viewport') {
    const viewport = options.viewport ?? { x: 0, y: 0, width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER };
    const selected = selectViewportScene(artifact, viewport);
    return {
      mode,
      rev: artifact.rev,
      viewport: exactBounds(selected.viewport),
      nodes: selected.nodes.map(compactNode),
      edges: selected.edges.map(compactEdge),
      stats: {
        ...projectionStats(artifact, selected.nodes.length, selected.edges.length),
        visibleNodes: selected.visibleNodes.length,
        contextNodes: selected.contextNodes.length
      }
    };
  }
  return { mode, rev: artifact.rev, scene: toCompactArtifact(artifact) };
}

interface ViewportSceneSelection {
  viewport: Bounds;
  nodes: SceneNode[];
  visibleNodes: SceneNode[];
  contextNodes: SceneNode[];
  edges: SceneEdge[];
}

function projectionStats(artifact: Artifact, nodes: number, edges: number): Record<string, number> {
  return {
    nodes,
    edges,
    totalNodes: artifact.nodes.length,
    totalEdges: artifact.edges.length,
    omittedNodes: artifact.nodes.length - nodes,
    omittedEdges: artifact.edges.length - edges
  };
}

function selectViewportScene(artifact: Artifact, viewport: Bounds): ViewportSceneSelection {
  const visibleNodes = artifact.nodes.filter((node) => boundsIntersect(node.bounds, viewport));
  const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
  const edges = artifact.edges.filter((edge) => edgeIntersectsViewport(artifact, edge, viewport));
  const referencedNodeIds = new Set<string>();
  for (const edge of edges) {
    if (edge.fromId) referencedNodeIds.add(edge.fromId);
    if (edge.toId) referencedNodeIds.add(edge.toId);
  }
  const includedNodeIds = expandNodeContext(artifact, new Set([...visibleNodeIds, ...referencedNodeIds]));
  const nodes = artifact.nodes.filter((node) => includedNodeIds.has(node.id));
  const contextNodes = nodes.filter((node) => !visibleNodeIds.has(node.id));
  return { viewport, nodes, visibleNodes, contextNodes, edges };
}

function expandNodeContext(artifact: Artifact, rootIds: Set<string>): Set<string> {
  const byId = new Map(artifact.nodes.map((node) => [node.id, node]));
  const included = new Set<string>();
  const includeWithAncestors = (id: string): void => {
    if (included.has(id)) return;
    const node = byId.get(id);
    if (!node) return;
    included.add(id);
    if (node.parentId) includeWithAncestors(node.parentId);
  };
  for (const id of rootIds) includeWithAncestors(id);
  return included;
}

function edgeIntersectsViewport(artifact: Artifact, edge: SceneEdge, viewport: Bounds): boolean {
  const { from, to } = edgeEndpoints(artifact, edge);
  // Intersect the segment's parameter interval [0, 1] with each viewport axis.
  let enter = 0, exit = 1;
  for (const axis of ['x', 'y'] as const) {
    const min = viewport[axis], max = min + viewport[axis === 'x' ? 'width' : 'height'];
    const delta = to[axis] - from[axis];
    if (delta === 0) {
      if (from[axis] < min || from[axis] > max) return false;
    } else {
      const a = (min - from[axis]) / delta, b = (max - from[axis]) / delta;
      enter = Math.max(enter, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
    }
  }
  return enter <= exit;
}

function projectionSummaryMarkdown(artifact: Artifact, projection: Record<string, unknown>): string {
  const lines = [
    `# ${artifact.title}`,
    `template: ${artifact.template}; kind: ${artifact.kind}; rev: ${artifact.rev}`,
    `nodes: ${artifact.nodes.length}; edges: ${artifact.edges.length}`
  ];
  const stats = projection.stats as Record<string, number> | undefined;
  if (projection.mode === 'viewport') {
    const viewport = projection.viewport as Bounds | undefined;
    if (viewport) lines.push(`viewport: ${compactNumber(viewport.x)},${compactNumber(viewport.y)} ${compactNumber(viewport.width)}×${compactNumber(viewport.height)}`);
    if (stats) lines.push(`viewport payload: ${stats.nodes} nodes (${stats.contextNodes ?? 0} context), ${stats.edges} edges; omitted ${stats.omittedNodes} nodes, ${stats.omittedEdges} edges`);
    return lines.join('\n');
  }
  if (projection.mode === 'selection' && stats) {
    lines.push(`selection payload: ${stats.nodes} nodes, ${stats.edges} edges; omitted ${stats.omittedNodes} nodes, ${stats.omittedEdges} edges`);
    return lines.join('\n');
  }
  lines.push(`projection: ${String(projection.mode)}`);
  return lines.join('\n');
}

function compactNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function intentNoteTargetContext(artifact: Artifact, id: string): Record<string, unknown> | undefined {
  const node = artifact.nodes.find((entry) => entry.id === id);
  if (node) {
    const context: Record<string, unknown> = {
      id: node.id,
      type: 'node',
      primitive: node.primitive,
      bounds: exactBounds(node.bounds)
    };
    if (node.role !== 'unknown') context.role = node.role;
    if (node.label) context.label = node.label;
    if (node.parentId) context.parentId = node.parentId;
    return context;
  }
  const edge = artifact.edges.find((entry) => entry.id === id);
  if (!edge) return undefined;
  const context: Record<string, unknown> = { id: edge.id, type: 'edge', kind: edge.kind };
  if (edge.role !== 'unknown') context.role = edge.role;
  if (edge.label) context.label = edge.label;
  if (edge.fromId) context.fromId = edge.fromId;
  if (edge.toId) context.toId = edge.toId;
  return context;
}

function packetIntentNotes(artifact: Artifact): Array<Record<string, unknown>> {
  return (artifact.intentNotes ?? [])
    .filter((note) => ACTIVE_INTENT_NOTE_STATUSES.has(note.status))
    .map((note) => {
      const targetContext = note.targetIds
        .map((id) => intentNoteTargetContext(artifact, id))
        .filter((target): target is Record<string, unknown> => target !== undefined);
      return {
        id: note.id,
        body: note.body,
        targetIds: [...note.targetIds],
        createdRev: note.createdRev,
        status: note.status,
        ...(note.anchor ? { anchor: exactPoint(note.anchor) } : {}),
        ...(targetContext.length > 0 ? { targetContext } : {})
      };
    });
}

export function createAgentPacket(
  artifact: Artifact,
  intent: 'interpret' | 'refine' | 'implement' | 'review' = 'interpret',
  projectionMode: ProjectionMode = 'summary',
  options: ProjectionOptions = {}
): Record<string, unknown> {
  const diff = projectionMode === 'diff' ? diffProjection(artifact, options.base) : undefined;
  const projection = diff ?? buildProjection(artifact, projectionMode, options);
  let questionNodes: Array<CompactNode | SceneNode> = artifact.nodes;
  if (diff) questionNodes = diff.upsertNodes;
  else if (projectionMode === 'selection' || projectionMode === 'viewport') questionNodes = ((projection as Record<string, unknown>).nodes as CompactNode[] | undefined) ?? [];
  else if (projectionMode === 'summary' && options.viewport) questionNodes = selectViewportScene(artifact, options.viewport).nodes;
  const openQuestions = questionNodes.filter((node) => node.role === 'doc.question' && node.label).map((node) => ({ id: node.id, question: node.label }));
  const intentNotes = packetIntentNotes(artifact);
  return {
    format: 'wireframe-agent-packet/v1',
    intent,
    artifact: { id: artifact.id, rev: artifact.rev, kind: artifact.kind },
    scene: `wireframe://artifact/${artifact.id}/scene`,
    summaryMarkdown: diff
      ? `rev ${artifact.rev}: upsert ${diff.upsertNodes.length} nodes, ${diff.upsertEdges.length} edges; delete ${diff.deleteNodes.length} nodes, ${diff.deleteEdges.length} edges`
      : projectionMode === 'summary'
        ? options.viewport ? viewportSummaryMarkdown(artifact, options.viewport) : summaryMarkdown(artifact)
        : projectionSummaryMarkdown(artifact, projection as Record<string, unknown>),
    projection,
    ...(intentNotes.length > 0 ? { intentNotes } : {}),
    openQuestions
  };
}
