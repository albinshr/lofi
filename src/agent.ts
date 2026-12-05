import { inferAiEdgeRole, inferAiNodeRole } from './ai';
import { cloneArtifact } from './scene';
import { syncScreenParents } from './screens';
import { coordinationStateEquivalent, scenesEquivalent } from './versions';
import { distanceToBounds, hasEdgeEndpointCycle } from './geometry';
import { hydrateCompactArtifact, type CompactArtifact } from './serialization';
import { isScreenNode } from './types';
import type { Artifact, IntentNote, Point, SceneEdge, SceneNode } from './types';

interface PatchOpProvenance {
  sourceNoteId?: string;
}

export type PatchOp =
  | (PatchOpProvenance & { op: 'move'; id: string; x: number; y: number })
  | (PatchOpProvenance & { op: 'resize'; id: string; width: number; height: number })
  | (PatchOpProvenance & { op: 'set'; id: string; field: 'role' | 'label' | 'status' | 'intent' | 'parentId'; value: string })
  | (PatchOpProvenance & { op: 'connect'; edge: string; from?: string | null; to?: string | null })
  | (PatchOpProvenance & { op: 'addNode'; node: SceneNode })
  | (PatchOpProvenance & { op: 'addEdge'; edge: SceneEdge })
  | (PatchOpProvenance & { op: 'remove'; id: string })
  | (PatchOpProvenance & { op: 'replaceArtifact'; artifact: Artifact | CompactArtifact });

export interface ScenePatch {
  baseRev: number;
  ops: PatchOp[];
}

export interface IntentNotePreviewGroup {
  noteId: string;
  recognizedInput: string[];
  inferredActions: string[];
  affectedTargets: string[];
  uncertainty: string[];
  rationale?: string;
}

export interface IntentNoteProvenanceSnapshot {
  id: string;
  body: string;
  targetIds: string[];
  status: IntentNote['status'];
}

export interface ReplacementNoteChanges {
  added: string[];
  removed: string[];
  changed: string[];
  unresolvedRemoved: string[];
}

export interface RefinementPreview {
  id: string;
  baseRev: number;
  recognizedInput: string[];
  inferredActions: string[];
  affectedTargets: string[];
  uncertainty: string[];
  changeList: string[];
  patch: ScenePatch;
  confidence: number;
  note?: string;
  sourceNoteIds?: string[];
  sourceNoteSnapshots?: IntentNoteProvenanceSnapshot[];
  coordinationDigest?: string;
  noteGroups?: IntentNotePreviewGroup[];
  noteChanges?: ReplacementNoteChanges;
  resultArtifact?: Artifact;
}

export function buildMockRefinement(artifact: Artifact): RefinementPreview {
  const ops: PatchOp[] = [];
  const changes: string[] = [];
  const targets = new Set<string>();
  const uncertainty: string[] = [];

  const queueMove = (node: SceneNode, x: number, y: number, reason: string): void => {
    const existing = ops.find((op) => op.op === 'move' && op.id === node.id);
    if (existing && existing.op === 'move') {
      existing.x = Math.round(x);
      existing.y = Math.round(y);
    } else {
      ops.push({ op: 'move', id: node.id, x: Math.round(x), y: Math.round(y) });
    }
    targets.add(node.id);
    if (!changes.includes(reason)) changes.push(reason);
  };
  const proposedPositions = new Map<string, Point>();
  const proposedRoles = new Map<string, string>();

  for (const node of artifact.nodes) {
    if (node.source === 'template' || isScreenNode(node)) continue;
    if (node.primitive !== 'text' && node.primitive !== 'path') {
      const x = Math.round(node.bounds.x / 24) * 24;
      const y = Math.round(node.bounds.y / 24) * 24;
      if ((x !== node.bounds.x || y !== node.bounds.y) && Math.abs(x - node.bounds.x) <= 12 && Math.abs(y - node.bounds.y) <= 12) {
        queueMove(node, x, y, `aligned ${node.id} to the 24px template grid`);
      }
    }
    proposedPositions.set(node.id, {
      x: (ops.find((op) => op.op === 'move' && op.id === node.id) as { x: number; y: number } | undefined)?.x ?? node.bounds.x,
      y: (ops.find((op) => op.op === 'move' && op.id === node.id) as { x: number; y: number } | undefined)?.y ?? node.bounds.y
    });

    const inferred = inferRole(node);
    if (inferred && inferred.role !== node.role) {
      ops.push({ op: 'set', id: node.id, field: 'role', value: inferred.role });
      proposedRoles.set(node.id, inferred.role);
      targets.add(node.id);
      changes.push(`inferred ${node.id} as ${inferred.role}`);
      if (inferred.confidence < 0.8) uncertainty.push(`${node.id}: role ${inferred.role} is uncertain (${inferred.confidence})`);
    }
  }

  proposeHorizontalSpacing(artifact, proposedPositions, queueMove);

  for (const edge of artifact.edges) {
    if (edge.kind !== 'arrow') continue;
    let fromId = edge.fromId;
    let toId = edge.toId;
    if (!fromId) fromId = nearestNodeId(artifact, edge.from, 24, [edge.toId ?? '']);
    if (!toId) toId = nearestNodeId(artifact, edge.to, 24, [fromId ?? '']);
    if (fromId !== edge.fromId || toId !== edge.toId) {
      if (fromId && toId && fromId !== toId) {
        ops.push({ op: 'connect', edge: edge.id, from: fromId, to: toId });
        targets.add(edge.id);
        targets.add(fromId);
        targets.add(toId);
        changes.push(`connected ${edge.id} from ${fromId} to ${toId}`);
      } else {
        uncertainty.push(`${edge.id}: endpoint connection remains ambiguous`);
      }
    }

    const sourceRole = fromId ? proposedRoles.get(fromId) ?? artifact.nodes.find((node) => node.id === fromId)?.role : undefined;
    const targetRole = toId ? proposedRoles.get(toId) ?? artifact.nodes.find((node) => node.id === toId)?.role : undefined;
    const inferredEdge = inferAiEdgeRole(edge.label, sourceRole, targetRole);
    if (inferredEdge && inferredEdge.role !== edge.role) {
      ops.push({ op: 'set', id: edge.id, field: 'role', value: inferredEdge.role });
      targets.add(edge.id);
      changes.push(`inferred ${edge.id} as ${inferredEdge.role}`);
      if (inferredEdge.confidence < 0.8) uncertainty.push(`${edge.id}: role ${inferredEdge.role} is uncertain (${inferredEdge.confidence})`);
    }
  }

  const recognized = [
    `${artifact.nodes.length} nodes (${artifact.nodes.filter((node) => node.source !== 'template').length} user-created)`,
    `${artifact.edges.length} edges`,
    ...artifact.nodes.filter((node) => node.label).slice(0, 5).map((node) => `${node.id}: “${node.label}”`)
  ];
  if (ops.length === 0) uncertainty.push('no safe deterministic refinement found');
  const confidence = ops.length === 0 ? 0.5 : 0.78;
  return {
    id: `preview-${artifact.rev}`,
    baseRev: artifact.rev,
    recognizedInput: recognized,
    inferredActions: ops.length === 0 ? ['inspect the scene without changing it'] : ['align nearby shapes', 'normalize repeated spacing', 'infer conservative semantic roles', 'connect unambiguous floating arrows'],
    affectedTargets: [...targets].sort(),
    uncertainty,
    changeList: changes,
    patch: { baseRev: artifact.rev, ops },
    confidence
  };
}

function proposeHorizontalSpacing(
  artifact: Artifact,
  positions: Map<string, Point>,
  queueMove: (node: SceneNode, x: number, y: number, reason: string) => void
): void {
  const candidates = artifact.nodes
    .filter((node) => node.source !== 'template' && !isScreenNode(node) && ['box', 'ellipse', 'image'].includes(node.primitive))
    .sort((a, b) => (positions.get(a.id)?.x ?? a.bounds.x) - (positions.get(b.id)?.x ?? b.bounds.x));
  let best: SceneNode[] = [];
  let current: SceneNode[] = [];
  for (const node of candidates) {
    const previous = current[current.length - 1];
    if (!previous || horizontallyRelated(previous, node, positions)) {
      current.push(node);
    } else {
      if (current.length > best.length) best = current;
      current = [node];
    }
  }
  if (current.length > best.length) best = current;
  if (best.length < 3) return;

  const gaps: number[] = [];
  for (let i = 1; i < best.length; i += 1) {
    const before = best[i - 1];
    const after = best[i];
    const beforeX = positions.get(before.id)?.x ?? before.bounds.x;
    const afterX = positions.get(after.id)?.x ?? after.bounds.x;
    gaps.push(afterX - (beforeX + before.bounds.width));
  }
  if (gaps.some((gap) => gap < 0 || gap > 240)) return;
  const minGap = Math.min(...gaps);
  const maxGap = Math.max(...gaps);
  if (maxGap - minGap > 12 || maxGap - minGap === 0) return;
  const targetGap = Math.max(8, Math.round((gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length) / 8) * 8);
  let cursor = positions.get(best[0].id)?.x ?? best[0].bounds.x;
  for (let i = 1; i < best.length; i += 1) {
    const previous = best[i - 1];
    const node = best[i];
    const x = cursor + previous.bounds.width + targetGap;
    const y = positions.get(node.id)?.y ?? node.bounds.y;
    const currentX = positions.get(node.id)?.x ?? node.bounds.x;
    if (Math.round(x) !== Math.round(currentX)) {
      queueMove(node, x, y, `normalized horizontal spacing for ${best.map((entry) => entry.id).join(', ')}`);
    }
    cursor = x;
  }
}

function horizontallyRelated(a: SceneNode, b: SceneNode, positions: Map<string, Point>): boolean {
  if (a.primitive !== b.primitive) return false;
  if (Math.abs(a.bounds.height - b.bounds.height) > 24) return false;
  const ay = positions.get(a.id)?.y ?? a.bounds.y;
  const by = positions.get(b.id)?.y ?? b.bounds.y;
  const overlap = Math.min(ay + a.bounds.height, by + b.bounds.height) - Math.max(ay, by);
  return overlap / Math.max(1, Math.min(a.bounds.height, b.bounds.height)) >= 0.35;
}

function inferRole(node: SceneNode): { role: string; confidence: number } | undefined {
  const label = node.label.trim().toLowerCase();
  if (node.primitive !== 'text') {
    const aiRole = inferAiNodeRole(node.label);
    if (aiRole) return aiRole;
  }
  if (node.primitive === 'ellipse' && /%$/.test(label)) return { role: 'progress', confidence: 0.84 };
  if (node.primitive === 'box' && /^(save|submit|send|start|continue|sign in|log in|cancel|ok)$/i.test(label)) return { role: 'button', confidence: 0.86 };
  if (node.primitive === 'image') return { role: 'image', confidence: 0.9 };
  if (node.primitive === 'text') {
    if (label.endsWith('?')) return { role: 'doc.question', confidence: 0.82 };
    if (/^(todo|task):/.test(label)) return { role: 'doc.todo', confidence: 0.82 };
    if (/^(decision|decided):/.test(label)) return { role: 'doc.decision', confidence: 0.82 };
    if (node.bounds.height <= 32 && label.length > 0 && label.length < 60) return { role: 'doc.title', confidence: 0.68 };
    if (node.bounds.height > 48) return { role: 'doc.paragraph', confidence: 0.74 };
  }
  return undefined;
}

function nearestNodeId(artifact: Artifact, point: Point, radius: number, exclude: string[]): string | null {
  const hits = artifact.nodes
    .filter((node) => !exclude.includes(node.id) && node.source !== 'template' && node.primitive !== 'text' && node.primitive !== 'path')
    .map((node) => ({ node, distance: distanceToBounds(point, node.bounds) }))
    .filter((entry) => entry.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
  return (hits.find((entry) => !isScreenNode(entry.node)) ?? hits[0])?.node.id ?? null;
}

export interface PatchApplicationResult {
  artifact: Artifact;
  visualChanged: boolean;
  coordinationChanged: boolean;
}

const PRIMITIVES = new Set(['box', 'ellipse', 'diamond', 'parallelogram', 'document', 'database', 'text', 'image', 'path', 'group']);
const EDGE_KINDS = new Set(['line', 'arrow']);
const SOURCES = new Set(['user', 'agent', 'template']);
const NODE_STATUSES = new Set(['draft', 'proposed', 'refined']);
const INTENTS = new Set(['artifact', 'command', 'parameter', 'target', 'context', 'unknown']);
const ARTIFACT_KINDS = new Set(['ui-wireframe', 'architecture', 'flow', 'design-doc', 'ai-rd-system', 'mixed']);
const TEMPLATE_KINDS = new Set(['mobile', 'tablet', 'desktop', 'design']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requireNonemptyString(value: unknown, label: string): void {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a nonempty string`);
}

function requireFiniteNumber(value: unknown, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
}

function requirePositiveNumber(value: unknown, label: string): void {
  requireFiniteNumber(value, label);
  if ((value as number) <= 0) throw new Error(`${label} must be greater than zero`);
}

function requireEnum(value: unknown, allowed: Set<string>, label: string): void {
  if (typeof value !== 'string' || !allowed.has(value)) throw new Error(`${label} is invalid`);
}

function requirePoint(value: unknown, label: string): void {
  if (!isRecord(value)) throw new Error(`${label} is missing or malformed`);
  requireFiniteNumber(value.x, `${label}.x`);
  requireFiniteNumber(value.y, `${label}.y`);
}

function requireOptionalPoint(value: unknown, label: string): void {
  if (value !== undefined) requirePoint(value, label);
}

function requireBounds(value: unknown, label: string): void {
  if (!isRecord(value)) throw new Error(`${label} is missing or malformed`);
  requireFiniteNumber(value.x, `${label}.x`);
  requireFiniteNumber(value.y, `${label}.y`);
  requirePositiveNumber(value.width, `${label}.width`);
  requirePositiveNumber(value.height, `${label}.height`);
}

function requireNullableId(value: unknown, label: string): void {
  if (value === null) return;
  requireNonemptyString(value, label);
}

function requirePointList(value: unknown, label: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  value.forEach((point, index) => {
    requirePoint(point, `${label}[${index}]`);
    if (isRecord(point) && point.t !== undefined) requireFiniteNumber(point.t, `${label}[${index}].t`);
  });
}

function validateSceneNodeShape(input: unknown, context: string): void {
  if (!isRecord(input)) throw new Error(`${context} must be an object`);
  requireNonemptyString(input.id, `${context} id`);
  requireEnum(input.primitive, PRIMITIVES, `${context} primitive`);
  if (typeof input.role !== 'string') throw new Error(`${context} role must be a string`);
  if (typeof input.label !== 'string') throw new Error(`${context} label must be a string`);
  requireBounds(input.bounds, `${context} bounds`);
  requireNullableId(input.parentId, `${context} parentId`);
  requireFiniteNumber(input.zIndex, `${context} zIndex`);
  requireEnum(input.source, SOURCES, `${context} source`);
  requireEnum(input.status, NODE_STATUSES, `${context} status`);
  requireFiniteNumber(input.confidence, `${context} confidence`);
  requireEnum(input.intent, INTENTS, `${context} intent`);
  if (input.state !== undefined && typeof input.state !== 'string') throw new Error(`${context} state must be a string`);

  if (!isRecord(input.style)) throw new Error(`${context} style is missing or malformed`);
  requireNonemptyString(input.style.stroke, `${context} style.stroke`);
  if (typeof input.style.fill !== 'string') throw new Error(`${context} style.fill must be a string`);
  requirePositiveNumber(input.style.strokeWidth, `${context} style.strokeWidth`);
  if (input.style.cornerRadius !== undefined) requireFiniteNumber(input.style.cornerRadius, `${context} style.cornerRadius`);
  if (input.style.cornerSmoothing !== undefined) requireFiniteNumber(input.style.cornerSmoothing, `${context} style.cornerSmoothing`);

  if (!isRecord(input.layout)) throw new Error(`${context} layout is missing or malformed`);
  if (typeof input.layout.snapped !== 'boolean') throw new Error(`${context} layout.snapped must be a boolean`);
  if (input.layout.snapTarget !== undefined) requireNonemptyString(input.layout.snapTarget, `${context} layout.snapTarget`);
  if (input.layout.sizeQuantum !== undefined) requirePositiveNumber(input.layout.sizeQuantum, `${context} layout.sizeQuantum`);
  if (!Array.isArray(input.layout.constraints) || input.layout.constraints.some((constraint) => typeof constraint !== 'string')) {
    throw new Error(`${context} layout.constraints must be an array of strings`);
  }
  requirePointList(input.points, `${context} points`);
  requirePointList(input.rawStroke, `${context} rawStroke`);
}

function validateSceneEdgeShape(input: unknown, context: string): void {
  if (!isRecord(input)) throw new Error(`${context} must be an object`);
  requireNonemptyString(input.id, `${context} id`);
  requireEnum(input.kind, EDGE_KINDS, `${context} kind`);
  if (typeof input.role !== 'string') throw new Error(`${context} role must be a string`);
  if (typeof input.label !== 'string') throw new Error(`${context} label must be a string`);
  requireNullableId(input.fromId, `${context} fromId`);
  requireNullableId(input.toId, `${context} toId`);
  requirePoint(input.from, `${context} from endpoint`);
  requirePoint(input.to, `${context} to endpoint`);
  requireOptionalPoint(input.fromAnchor, `${context} fromAnchor`);
  requireOptionalPoint(input.toAnchor, `${context} toAnchor`);
  if (input.direction !== 'forward') throw new Error(`${context} direction is invalid`);
  requireEnum(input.source, SOURCES, `${context} source`);
  requireEnum(input.status, NODE_STATUSES, `${context} status`);
  requireFiniteNumber(input.confidence, `${context} confidence`);
  requireEnum(input.intent, INTENTS, `${context} intent`);
  if (input.strokeWidth !== undefined) requirePositiveNumber(input.strokeWidth, `${context} strokeWidth`);
}

function objectIdExists(artifact: Artifact, id: string): boolean {
  return artifact.nodes.some((node) => node.id === id)
    || artifact.edges.some((edge) => edge.id === id)
    || (artifact.intentNotes ?? []).some((note) => note.id === id);
}

function validateObjectGraph(artifact: Artifact, context: string): void {
  const objectIds = new Set<string>();
  const addId = (id: string, label: string): void => {
    if (!id) throw new Error(`${context} contains ${label} without an id`);
    if (objectIds.has(id)) throw new Error(`${context} has duplicate object id ${id}`);
    objectIds.add(id);
  };
  for (const node of artifact.nodes) addId(node.id, 'a node');
  for (const edge of artifact.edges) addId(edge.id, 'an edge');
  for (const note of artifact.intentNotes ?? []) addId(note.id, 'an intent note');

  const nodeIds = new Set(artifact.nodes.map((node) => node.id));
  const endpointTargetIds = new Set([...artifact.nodes.map((node) => node.id), ...artifact.edges.map((edge) => edge.id)]);
  for (const node of artifact.nodes) {
    if (node.parentId && !nodeIds.has(node.parentId)) throw new Error(`${context} has dangling parent ${node.parentId} on node ${node.id}`);
  }
  for (const edge of artifact.edges) {
    if ((edge.fromId && !endpointTargetIds.has(edge.fromId)) || (edge.toId && !endpointTargetIds.has(edge.toId))) {
      throw new Error(`${context} has dangling endpoint on edge ${edge.id}`);
    }
  }
  if (hasEdgeEndpointCycle(artifact)) throw new Error(`${context} has cyclic edge endpoint references`);
}

function endpointTargetExists(artifact: Artifact, id: string): boolean {
  return artifact.nodes.some((node) => node.id === id) || artifact.edges.some((edge) => edge.id === id);
}

function validatePatchShape(patch: ScenePatch): void {
  if (!isRecord(patch)) throw new Error('patch must be an object');
  if (!Number.isInteger(patch.baseRev) || patch.baseRev < 0) throw new Error('patch baseRev must be a nonnegative integer');
  if (!Array.isArray(patch.ops)) throw new Error('patch ops must be an array');
  patch.ops.forEach((op, index) => {
    const label = `patch op ${index + 1}`;
    if (!isRecord(op) || typeof op.op !== 'string') throw new Error(`${label} is malformed`);
    if (op.sourceNoteId !== undefined && (typeof op.sourceNoteId !== 'string' || op.sourceNoteId.trim() === '')) {
      throw new Error('patch sourceNoteId must be a nonempty string');
    }
    if (op.op === 'move') {
      requireNonemptyString(op.id, `${label} move id`);
      requireFiniteNumber(op.x, `${label} move x`);
      requireFiniteNumber(op.y, `${label} move y`);
      return;
    }
    if (op.op === 'resize') {
      requireNonemptyString(op.id, `${label} resize id`);
      requirePositiveNumber(op.width, `${label} resize width`);
      requirePositiveNumber(op.height, `${label} resize height`);
      return;
    }
    if (op.op === 'set') {
      requireNonemptyString(op.id, `${label} set id`);
      if (!['role', 'label', 'status', 'intent', 'parentId'].includes(String(op.field))) throw new Error(`${label} set field is invalid`);
      if (typeof op.value !== 'string') throw new Error(`${label} set value must be a string`);
      if (op.field === 'status') requireEnum(op.value, NODE_STATUSES, `${label} status value`);
      if (op.field === 'intent') requireEnum(op.value, INTENTS, `${label} intent value`);
      return;
    }
    if (op.op === 'connect') {
      requireNonemptyString(op.edge, `${label} connect edge id`);
      for (const end of ['from', 'to'] as const) {
        const value = op[end];
        if (value !== undefined && value !== null) requireNonemptyString(value, `${label} connect ${end}`);
      }
      return;
    }
    if (op.op === 'addNode') {
      validateSceneNodeShape(op.node, `${label} addNode node`);
      return;
    }
    if (op.op === 'addEdge') {
      validateSceneEdgeShape(op.edge, `${label} addEdge edge`);
      return;
    }
    if (op.op === 'remove') {
      requireNonemptyString(op.id, `${label} remove id`);
      return;
    }
    if (op.op === 'replaceArtifact') {
      validateCompactReplacementShape(op.artifact);
      return;
    }
    throw new Error(`${label} has unknown op ${String(op.op)}`);
  });
}

function validateCompactReplacementShape(input: unknown): void {
  if (!isRecord(input)) throw new Error('replacement artifact must be an object');
  if (!Array.isArray(input.nodes)) throw new Error('replacement artifact nodes must be an array');
  if (!Array.isArray(input.edges)) throw new Error('replacement artifact edges must be an array');
  if (input.id !== undefined) requireNonemptyString(input.id, 'replacement artifact id');
  if (input.kind !== undefined) requireEnum(input.kind, ARTIFACT_KINDS, 'replacement artifact kind');
  if (input.template !== undefined) requireEnum(input.template, TEMPLATE_KINDS, 'replacement artifact template');
  if (input.title !== undefined && typeof input.title !== 'string') throw new Error('replacement artifact title must be a string');
  if (input.status !== undefined && input.status !== 'draft' && input.status !== 'ready') throw new Error('replacement artifact status is invalid');
  if (input.rev !== undefined && (!Number.isInteger(input.rev) || Number(input.rev) < 0)) throw new Error('replacement artifact rev must be a nonnegative integer');
  if (input.metadata !== undefined) validateCompactArtifactMetadata(input.metadata);

  input.nodes.forEach((node, index) => {
    const label = `replacement node ${index + 1}`;
    if (!isRecord(node)) throw new Error(`${label} must be an object`);
    requireNonemptyString(node.id, `${label} id`);
    if (node.primitive !== undefined) requireEnum(node.primitive, PRIMITIVES, `${label} primitive`);
    requireBounds(node.bounds === undefined ? node : node.bounds, `${label} bounds`);
    if (node.role !== undefined && typeof node.role !== 'string') throw new Error(`${label} role must be a string`);
    if (node.label !== undefined && typeof node.label !== 'string') throw new Error(`${label} label must be a string`);
    if (node.parentId !== undefined && node.parentId !== null) requireNonemptyString(node.parentId, `${label} parentId`);
    if (node.state !== undefined && typeof node.state !== 'string') throw new Error(`${label} state must be a string`);
    if (node.zIndex !== undefined) requireFiniteNumber(node.zIndex, `${label} zIndex`);
    if (node.confidence !== undefined) requireFiniteNumber(node.confidence, `${label} confidence`);
    if (node.source !== undefined) requireEnum(node.source, SOURCES, `${label} source`);
    if (node.status !== undefined) requireEnum(node.status, NODE_STATUSES, `${label} status`);
    if (node.intent !== undefined) requireEnum(node.intent, INTENTS, `${label} intent`);
    if (node.style !== undefined) validateCompactNodeStyle(node.style, `${label} style`);
    if (node.layout !== undefined) validateCompactNodeLayout(node.layout, `${label} layout`);
    requirePointList(node.points, `${label} points`);
    requirePointList(node.rawStroke, `${label} rawStroke`);
  });

  input.edges.forEach((edge, index) => {
    const label = `replacement edge ${index + 1}`;
    if (!isRecord(edge)) throw new Error(`${label} must be an object`);
    requireNonemptyString(edge.id, `${label} id`);
    requireEnum(edge.kind, EDGE_KINDS, `${label} kind`);
    if (edge.role !== undefined && typeof edge.role !== 'string') throw new Error(`${label} role must be a string`);
    if (edge.label !== undefined && typeof edge.label !== 'string') throw new Error(`${label} label must be a string`);
    if (edge.fromId !== undefined && edge.fromId !== null) requireNonemptyString(edge.fromId, `${label} fromId`);
    if (edge.toId !== undefined && edge.toId !== null) requireNonemptyString(edge.toId, `${label} toId`);
    if (edge.direction !== undefined && edge.direction !== 'forward') throw new Error(`${label} direction is invalid`);
    if (!edge.fromId && edge.from === undefined) throw new Error(`${label} from endpoint is missing`);
    if (!edge.toId && edge.to === undefined) throw new Error(`${label} to endpoint is missing`);
    if (edge.from !== undefined) requirePoint(edge.from, `${label} from endpoint`);
    if (edge.to !== undefined) requirePoint(edge.to, `${label} to endpoint`);
    requireOptionalPoint(edge.fromAnchor, `${label} fromAnchor`);
    requireOptionalPoint(edge.toAnchor, `${label} toAnchor`);
    if (edge.confidence !== undefined) requireFiniteNumber(edge.confidence, `${label} confidence`);
    if (edge.strokeWidth !== undefined) requirePositiveNumber(edge.strokeWidth, `${label} strokeWidth`);
    if (edge.source !== undefined) requireEnum(edge.source, SOURCES, `${label} source`);
    if (edge.status !== undefined) requireEnum(edge.status, NODE_STATUSES, `${label} status`);
    if (edge.intent !== undefined) requireEnum(edge.intent, INTENTS, `${label} intent`);
  });
}

function validateCompactArtifactMetadata(metadata: unknown): void {
  if (!isRecord(metadata)) throw new Error('replacement artifact metadata is malformed');
  if (metadata.createdBy !== undefined) requireEnum(metadata.createdBy, SOURCES, 'replacement artifact metadata.createdBy');
  if (metadata.updatedBy !== undefined) requireEnum(metadata.updatedBy, SOURCES, 'replacement artifact metadata.updatedBy');
  for (const key of ['nextNode', 'nextEdge', 'nextNote'] as const) {
    if (metadata[key] !== undefined && (!Number.isInteger(metadata[key]) || Number(metadata[key]) < 1)) {
      throw new Error(`replacement artifact metadata.${key} must be a positive integer`);
    }
  }
  for (const [key, value] of Object.entries(metadata)) {
    if (value !== undefined && typeof value !== 'string' && typeof value !== 'number') {
      throw new Error(`replacement artifact metadata.${key} must be a string or number`);
    }
  }
}

function validateCompactNodeStyle(style: unknown, label: string): void {
  if (!isRecord(style)) throw new Error(`${label} is malformed`);
  if (style.stroke !== undefined) requireNonemptyString(style.stroke, `${label}.stroke`);
  if (style.fill !== undefined && typeof style.fill !== 'string') throw new Error(`${label}.fill must be a string`);
  if (style.strokeWidth !== undefined) requirePositiveNumber(style.strokeWidth, `${label}.strokeWidth`);
  if (style.cornerRadius !== undefined) requireFiniteNumber(style.cornerRadius, `${label}.cornerRadius`);
  if (style.cornerSmoothing !== undefined) requireFiniteNumber(style.cornerSmoothing, `${label}.cornerSmoothing`);
}

function validateCompactNodeLayout(layout: unknown, label: string): void {
  if (!isRecord(layout)) throw new Error(`${label} is malformed`);
  if (layout.snapped !== undefined && typeof layout.snapped !== 'boolean') throw new Error(`${label}.snapped must be a boolean`);
  if (layout.snapTarget !== undefined) requireNonemptyString(layout.snapTarget, `${label}.snapTarget`);
  if (layout.sizeQuantum !== undefined) requirePositiveNumber(layout.sizeQuantum, `${label}.sizeQuantum`);
  if (layout.constraints !== undefined && (!Array.isArray(layout.constraints) || layout.constraints.some((constraint) => typeof constraint !== 'string'))) {
    throw new Error(`${label}.constraints must be an array of strings`);
  }
}

function validateReplacementArtifactShape(artifact: Artifact): void {
  requireNonemptyString(artifact.id, 'replacement artifact id');
  requireEnum(artifact.kind, ARTIFACT_KINDS, 'replacement artifact kind');
  requireEnum(artifact.template, TEMPLATE_KINDS, 'replacement artifact template');
  if (typeof artifact.title !== 'string') throw new Error('replacement artifact title must be a string');
  if (artifact.status !== 'draft' && artifact.status !== 'ready') throw new Error('replacement artifact status is invalid');
  if (!Number.isInteger(artifact.rev) || artifact.rev < 0) throw new Error('replacement artifact rev must be a nonnegative integer');
  artifact.nodes.forEach((node, index) => validateSceneNodeShape(node, `replacement node ${node.id || index + 1}`));
  artifact.edges.forEach((edge, index) => validateSceneEdgeShape(edge, `replacement edge ${edge.id || index + 1}`));
  if (!isRecord(artifact.metadata)) throw new Error('replacement artifact metadata is malformed');
  requireEnum(artifact.metadata.createdBy, SOURCES, 'replacement artifact metadata.createdBy');
  requireEnum(artifact.metadata.updatedBy, SOURCES, 'replacement artifact metadata.updatedBy');
  if (!Number.isInteger(artifact.metadata.nextNode) || artifact.metadata.nextNode < 1) throw new Error('replacement artifact metadata.nextNode must be a positive integer');
  if (!Number.isInteger(artifact.metadata.nextEdge) || artifact.metadata.nextEdge < 1) throw new Error('replacement artifact metadata.nextEdge must be a positive integer');
  if (artifact.metadata.nextNote !== undefined && (!Number.isInteger(artifact.metadata.nextNote) || artifact.metadata.nextNote < 1)) {
    throw new Error('replacement artifact metadata.nextNote must be a positive integer');
  }
}

function withNormalizedCompactNodeBounds(input: Record<string, unknown>): Record<string, unknown> {
  return {
    ...input,
    nodes: (input.nodes as Array<Record<string, unknown>>).map((node) => {
      const normalized: Record<string, unknown> = { ...node, primitive: node.primitive ?? 'box' };
      if (normalized.bounds === undefined) {
        normalized.bounds = { x: node.x, y: node.y, width: node.width, height: node.height };
      }
      return normalized;
    })
  };
}

function hydrateValidatedReplacementArtifact(input: unknown): Artifact {
  validateCompactReplacementShape(input);
  const replacement = hydrateCompactArtifact(withNormalizedCompactNodeBounds(input as Record<string, unknown>) as Partial<CompactArtifact>);
  validateReplacementArtifactShape(replacement);
  validateObjectGraph(replacement, 'replacement artifact');
  return replacement;
}

function validatePatchNoteProvenance(artifact: Artifact, patch: ScenePatch): boolean {
  let hasProvenance = false;
  for (const op of patch.ops) {
    if (!op.sourceNoteId) continue;
    hasProvenance = true;
    const note = artifact.intentNotes?.find((entry) => entry.id === op.sourceNoteId);
    if (!note) throw new Error(`patch sourceNoteId ${op.sourceNoteId} does not match an existing intent note`);
    if (note.status === 'applied' || note.status === 'dismissed' || note.resolution) {
      throw new Error(`patch sourceNoteId ${op.sourceNoteId} is already resolved`);
    }
  }
  return hasProvenance;
}

export function applyPatchWithResult(
  artifact: Artifact,
  patch: ScenePatch,
  options: { allowNoteProvenanceEffect?: boolean } = {}
): PatchApplicationResult {
  validatePatchShape(patch);
  if (patch.baseRev !== artifact.rev) throw new Error(`stale patch: baseRev ${patch.baseRev}, scene rev ${artifact.rev}`);
  const provenanceCoordinationEffect = validatePatchNoteProvenance(artifact, patch) || options.allowNoteProvenanceEffect === true;
  const next = cloneArtifact(artifact);
  for (const op of patch.ops) {
    if (op.op === 'move') {
      const node = next.nodes.find((entry) => entry.id === op.id);
      if (!node) throw new Error(`patch targets missing node ${op.id}`);
      const x = Math.round(op.x);
      const y = Math.round(op.y);
      if (node.bounds.x !== x || node.bounds.y !== y) {
        node.bounds.x = x;
        node.bounds.y = y;
        markRefined(node);
      }
    }
    if (op.op === 'resize') {
      const node = next.nodes.find((entry) => entry.id === op.id);
      if (!node) throw new Error(`patch targets missing node ${op.id}`);
      const width = Math.max(1, Math.round(op.width));
      const height = Math.max(1, Math.round(op.height));
      if (node.bounds.width !== width || node.bounds.height !== height) {
        node.bounds.width = width;
        node.bounds.height = height;
        markRefined(node);
      }
    }
    if (op.op === 'set') {
      const node = next.nodes.find((entry) => entry.id === op.id);
      const edge = next.edges.find((entry) => entry.id === op.id);
      if (!node && !edge) throw new Error(`patch targets missing object ${op.id}`);
      const target = (node ?? edge) as SceneNode | SceneEdge;
      if ((target as unknown as Record<string, string>)[op.field] !== op.value) {
        if (op.field === 'role') target.role = op.value;
        if (op.field === 'label') target.label = op.value;
        if (op.field === 'status') target.status = op.value as SceneNode['status'];
        if (op.field === 'intent') target.intent = op.value as SceneNode['intent'];
        if (op.field === 'parentId') {
          if (!node) throw new Error(`patch cannot reparent edge ${op.id}`);
          if (op.value === node.id) throw new Error(`patch cannot parent node ${op.id} to itself`);
          const parent = next.nodes.find((entry) => entry.id === op.value);
          if (!parent) throw new Error(`patch reparents node ${op.id} to missing parent ${op.value}`);
          let cursor: string | null | undefined = parent.parentId;
          let depth = 0;
          while (cursor && depth < 64) {
            if (cursor === node.id) throw new Error(`patch reparenting node ${op.id} would create a cycle`);
            cursor = next.nodes.find((entry) => entry.id === cursor)?.parentId;
            depth += 1;
          }
          node.parentId = op.value;
        }
        markRefined(target);
      }
    }
    if (op.op === 'connect') {
      const edge = next.edges.find((entry) => entry.id === op.edge);
      if (!edge) throw new Error(`patch targets missing edge ${op.edge}`);
      if ((typeof op.from === 'string' && !endpointTargetExists(next, op.from)) || (typeof op.to === 'string' && !endpointTargetExists(next, op.to))) {
        throw new Error(`patch connects edge ${op.edge} to a missing node`);
      }
      const fromId = op.from === undefined ? edge.fromId : op.from;
      const toId = op.to === undefined ? edge.toId : op.to;
      if (edge.fromId !== fromId || edge.toId !== toId) {
        if (edge.fromId !== fromId) edge.fromAnchor = undefined;
        if (edge.toId !== toId) edge.toAnchor = undefined;
        edge.fromId = fromId;
        edge.toId = toId;
        markRefined(edge);
      }
    }
    if (op.op === 'replaceArtifact') {
      const replacement = hydrateValidatedReplacementArtifact(op.artifact);
      for (const node of replacement.nodes) {
        if (node.rawStroke !== undefined) continue;
        const localRawStroke = artifact.nodes.find((entry) => entry.id === node.id)?.rawStroke;
        if (localRawStroke) node.rawStroke = structuredClone(localRawStroke);
      }
      next.kind = replacement.kind;
      next.template = replacement.template;
      next.title = replacement.title;
      next.status = 'draft';
      next.nodes = replacement.nodes;
      next.edges = replacement.edges;
      next.intentNotes = replacement.intentNotes ? structuredClone(replacement.intentNotes) : undefined;
      const nextNote = mergedNoteCounter(next.metadata.nextNote, replacement.metadata.nextNote, next.intentNotes ?? []);
      next.metadata = {
        ...replacement.metadata,
        createdBy: replacement.metadata.createdBy ?? next.metadata.createdBy,
        updatedBy: replacement.metadata.updatedBy ?? next.metadata.updatedBy,
        nextNode: Math.max(Number(next.metadata.nextNode ?? 1), Number(replacement.metadata.nextNode ?? 1)),
        nextEdge: Math.max(Number(next.metadata.nextEdge ?? 1), Number(replacement.metadata.nextEdge ?? 1)),
        ...(nextNote !== undefined ? { nextNote } : {})
      };
    }
    if (op.op === 'addNode') {
      if (objectIdExists(next, op.node.id)) throw new Error(`patch reuses object id ${op.node.id}`);
      next.nodes.push(structuredClone(op.node));
    }
    if (op.op === 'addEdge') {
      if (objectIdExists(next, op.edge.id)) throw new Error(`patch reuses object id ${op.edge.id}`);
      if (
        (op.edge.fromId && op.edge.fromId !== op.edge.id && !endpointTargetExists(next, op.edge.fromId))
        || (op.edge.toId && op.edge.toId !== op.edge.id && !endpointTargetExists(next, op.edge.toId))
      ) {
        throw new Error(`patch adds edge ${op.edge.id} with a missing endpoint node`);
      }
      next.edges.push(structuredClone(op.edge));
    }
    if (op.op === 'remove') {
      const hasTarget = next.nodes.some((node) => node.id === op.id) || next.edges.some((edge) => edge.id === op.id);
      if (!hasTarget) throw new Error(`patch targets missing object ${op.id}`);
      next.nodes = next.nodes.filter((node) => node.id !== op.id);
      next.edges = next.edges.filter((edge) => edge.id !== op.id && edge.fromId !== op.id && edge.toId !== op.id);
    }
  }
  validateObjectGraph(next, 'patched artifact');
  next.status = 'draft';
  next.metadata.updatedBy = 'agent';
  next.metadata.nextNode = Math.max(Number(next.metadata.nextNode ?? 1), nextIdCounter(next.nodes.map((node) => node.id), 'n'));
  next.metadata.nextEdge = Math.max(Number(next.metadata.nextEdge ?? 1), nextIdCounter(next.edges.map((edge) => edge.id), 'e'));
  if (next.metadata.nextNote !== undefined || (next.intentNotes?.length ?? 0) > 0) {
    next.metadata.nextNote = Math.max(validCounter(next.metadata.nextNote), nextIdCounter((next.intentNotes ?? []).map((note) => note.id), 'c'));
  }
  const synced = syncScreenParents(next);
  const visualChanged = !scenesEquivalent(artifact, synced);
  const coordinationChanged = !coordinationStateEquivalent(artifact, synced);
  if (patch.ops.length > 0 && !visualChanged && !coordinationChanged && !provenanceCoordinationEffect) throw new Error('patch has no effect');
  synced.rev = visualChanged ? artifact.rev + 1 : artifact.rev;
  return { artifact: synced, visualChanged, coordinationChanged };
}

export function applyPatch(artifact: Artifact, patch: ScenePatch): Artifact {
  return applyPatchWithResult(artifact, patch).artifact;
}

function validCounter(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : 1;
}

function mergedNoteCounter(current: unknown, replacement: unknown, notes: Artifact['intentNotes']): number | undefined {
  if (current === undefined && replacement === undefined && (notes?.length ?? 0) === 0) return undefined;
  return Math.max(validCounter(current), validCounter(replacement), nextIdCounter((notes ?? []).map((note) => note.id), 'c'));
}

function nextIdCounter(ids: string[], prefix: string): number {
  return ids.reduce((highest, id) => {
    if (!id.startsWith(prefix)) return highest;
    return Math.max(highest, Number(id.slice(prefix.length)) || 0);
  }, 0) + 1;
}

function markRefined(object: SceneNode | SceneEdge): void {
  object.status = 'refined';
}
