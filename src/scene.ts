import { edgeEndpoints } from './geometry';
import { DEFAULT_NODE_LAYOUT, DEFAULT_NODE_STYLE, TEMPLATES } from './types';
import type { Artifact, ArtifactKind, Bounds, IntentNote, Point, Primitive, SceneEdge, SceneNode, Source, TemplateKind } from './types';

export function cloneArtifact(artifact: Artifact): Artifact {
  return structuredClone(artifact);
}

export function createArtifact(template: TemplateKind, title = 'Untitled artifact', includeTemplateRegions = true): Artifact {
  const artifact: Artifact = {
    id: 'a1',
    kind: template === 'design' ? 'mixed' : 'ui-wireframe',
    template,
    title,
    status: 'draft',
    rev: 0,
    nodes: [],
    edges: [],
    metadata: { createdBy: 'user', updatedBy: 'user', nextNode: 1, nextEdge: 1 }
  };
  if (includeTemplateRegions) addTemplateRegions(artifact);
  return artifact;
}

function addTemplateRegions(artifact: Artifact): void {
  const add = (role: string, bounds: Bounds): void => {
    artifact.nodes.push(makeNode(allocateNodeId(artifact), 'box', bounds, {
      role,
      source: 'template',
      zIndex: 0,
      confidence: 1,
      style: { stroke: 'grid', fill: 'paper', strokeWidth: 1 }
    }));
  };
  if (artifact.template === 'mobile') {
    add('navigation.header', { x: 0, y: 0, width: 390, height: 56 });
    add('content.scroll', { x: 0, y: 56, width: 390, height: 724 });
    add('navigation.bottom', { x: 0, y: 780, width: 390, height: 64 });
  }
  if (artifact.template === 'tablet') {
    add('navigation.header', { x: 0, y: 0, width: 834, height: 64 });
    add('content.scroll', { x: 0, y: 64, width: 834, height: 976 });
    add('navigation.bottom', { x: 0, y: 1040, width: 834, height: 72 });
  }
  if (artifact.template === 'desktop') {
    add('browser.chrome', { x: 0, y: 0, width: 1440, height: 40 });
    add('navigation.header', { x: 0, y: 40, width: 1440, height: 64 });
    add('content.main', { x: 64, y: 104, width: 1312, height: 716 });
    add('footer', { x: 0, y: 820, width: 1440, height: 80 });
  }
}

export function allocateNodeId(artifact: Artifact): string {
  const id = `n${artifact.metadata.nextNode ?? artifact.nodes.length + 1}`;
  artifact.metadata.nextNode = (artifact.metadata.nextNode ?? artifact.nodes.length + 1) + 1;
  return id;
}

export function allocateEdgeId(artifact: Artifact): string {
  const id = `e${artifact.metadata.nextEdge ?? artifact.edges.length + 1}`;
  artifact.metadata.nextEdge = (artifact.metadata.nextEdge ?? artifact.edges.length + 1) + 1;
  return id;
}

export function allocateIntentNoteId(artifact: Artifact): string {
  const existing = (artifact.intentNotes ?? []).map((note) => note.id);
  const highest = existing.reduce((max, id) => {
    if (!/^c\d+$/.test(id)) return max;
    return Math.max(max, Number(id.slice(1)));
  }, 0);
  const metadataNext = artifact.metadata.nextNote;
  const counter = Number.isInteger(metadataNext) && Number.isFinite(metadataNext) && (metadataNext as number) >= 1 ? metadataNext as number : 1;
  const next = Math.max(counter, highest + 1);
  artifact.metadata.nextNote = next + 1;
  return `c${next}`;
}

interface IntentNoteOptions {
  targetIds?: string[];
  anchor?: Point;
  status?: IntentNote['status'];
  resolution?: IntentNote['resolution'];
}

export function makeIntentNote(id: string, body: string, createdRev: number, options: IntentNoteOptions = {}): IntentNote {
  return {
    id,
    body,
    targetIds: options.targetIds ? [...options.targetIds] : [],
    anchor: options.anchor ? { x: options.anchor.x, y: options.anchor.y } : undefined,
    createdRev,
    status: options.status ?? 'open',
    resolution: options.resolution ? { ...options.resolution } : undefined
  };
}

interface NodeOptions {
  role?: string;
  label?: string;
  parentId?: string | null;
  zIndex?: number;
  source?: Source;
  status?: SceneNode['status'];
  confidence?: number;
  style?: Partial<SceneNode['style']>;
  intent?: SceneNode['intent'];
  state?: string;
  points?: Point[];
  rawStroke?: SceneNode['rawStroke'];
  snapped?: boolean;
  sizeQuantum?: number;
}

export function makeNode(id: string, primitive: Primitive, bounds: Bounds, options: NodeOptions = {}): SceneNode {
  return {
    id,
    primitive,
    role: options.role ?? 'unknown',
    label: options.label ?? '',
    bounds: exactBounds(bounds),
    parentId: options.parentId ?? null,
    zIndex: options.zIndex ?? 10,
    source: options.source ?? 'user',
    status: options.status ?? 'draft',
    confidence: options.confidence ?? 1,
    style: { ...DEFAULT_NODE_STYLE, ...options.style },
    layout: {
      ...DEFAULT_NODE_LAYOUT,
      snapped: options.snapped ?? false,
      sizeQuantum: options.sizeQuantum,
      constraints: []
    },
    intent: options.intent ?? 'artifact',
    ...(options.state ? { state: options.state } : {}),
    points: options.points,
    rawStroke: options.rawStroke
  };
}

export function makeEdge(
  id: string,
  kind: SceneEdge['kind'],
  from: Point,
  to: Point,
  options: Partial<Pick<SceneEdge, 'role' | 'label' | 'fromId' | 'toId' | 'fromAnchor' | 'toAnchor' | 'source' | 'status' | 'confidence' | 'intent' | 'strokeWidth'>> = {}
): SceneEdge {
  return {
    id,
    kind,
    role: options.role ?? 'unknown',
    label: options.label ?? '',
    fromId: options.fromId ?? null,
    toId: options.toId ?? null,
    from: { x: from.x, y: from.y },
    to: { x: to.x, y: to.y },
    fromAnchor: options.fromAnchor ? { x: options.fromAnchor.x, y: options.fromAnchor.y } : undefined,
    toAnchor: options.toAnchor ? { x: options.toAnchor.x, y: options.toAnchor.y } : undefined,
    direction: 'forward',
    source: options.source ?? 'user',
    status: options.status ?? 'draft',
    confidence: options.confidence ?? 1,
    intent: options.intent ?? 'artifact',
    strokeWidth: options.strokeWidth
  };
}

export function exactBounds(bounds: Bounds): Bounds {
  return {
    x: bounds.x,
    y: bounds.y,
    width: Math.max(1e-12, bounds.width),
    height: Math.max(1e-12, bounds.height)
  };
}


export function translateArtifact(artifact: Artifact, dx: number, dy: number): Artifact {
  const next = cloneArtifact(artifact);
  for (const node of next.nodes) {
    node.bounds.x += dx;
    node.bounds.y += dy;
    node.points = node.points?.map((point) => ({ x: point.x + dx, y: point.y + dy }));
    node.rawStroke = node.rawStroke?.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy }));
  }
  for (const edge of next.edges) {
    edge.from = { x: edge.from.x + dx, y: edge.from.y + dy };
    edge.to = { x: edge.to.x + dx, y: edge.to.y + dy };
  }
  for (const note of next.intentNotes ?? []) {
    if (note.anchor) note.anchor = { x: note.anchor.x + dx, y: note.anchor.y + dy };
  }
  return next;
}

export function removeIds(artifact: Artifact, ids: string[]): Artifact {
  const next = cloneArtifact(artifact);
  next.nodes = next.nodes.filter((node) => !ids.includes(node.id));
  next.edges = next.edges.filter((edge) => !ids.includes(edge.id));
  for (const edge of next.edges) {
    const originalEdge = artifact.edges.find((entry) => entry.id === edge.id);
    const endpoints = originalEdge ? edgeEndpoints(artifact, originalEdge) : null;
    if (edge.fromId && ids.includes(edge.fromId)) {
      if (endpoints) edge.from = endpoints.from;
      edge.fromId = null;
      edge.fromAnchor = undefined;
    }
    if (edge.toId && ids.includes(edge.toId)) {
      if (endpoints) edge.to = endpoints.to;
      edge.toId = null;
      edge.toAnchor = undefined;
    }
  }
  return next;
}

export function artifactKindFor(template: TemplateKind): ArtifactKind {
  return template === 'design' ? 'mixed' : 'ui-wireframe';
}

export function templateSpec(artifact: Artifact) {
  return TEMPLATES[artifact.template];
}
