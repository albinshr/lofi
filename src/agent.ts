import { inferAiEdgeRole, inferAiNodeRole } from './ai';
import { cloneArtifact } from './scene';
import { syncScreenParents } from './screens';
import { scenesEquivalent } from './versions';
import { distanceToBounds } from './geometry';
import { hydrateCompactArtifact, type CompactArtifact } from './serialization';
import { isScreenNode } from './types';
import type { Artifact, Point, SceneEdge, SceneNode } from './types';

export type PatchOp =
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'resize'; id: string; width: number; height: number }
  | { op: 'set'; id: string; field: 'role' | 'label' | 'status' | 'intent'; value: string }
  | { op: 'connect'; edge: string; from?: string | null; to?: string | null }
  | { op: 'addNode'; node: SceneNode }
  | { op: 'addEdge'; edge: SceneEdge }
  | { op: 'remove'; id: string }
  | { op: 'replaceArtifact'; artifact: Artifact | CompactArtifact };

export interface ScenePatch {
  baseRev: number;
  ops: PatchOp[];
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

export function applyPatch(artifact: Artifact, patch: ScenePatch): Artifact {
  if (patch.baseRev !== artifact.rev) throw new Error(`stale patch: baseRev ${patch.baseRev}, scene rev ${artifact.rev}`);
  const next = cloneArtifact(artifact);
  let patchHasEffect = false;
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
        patchHasEffect = true;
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
        patchHasEffect = true;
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
        markRefined(target);
        patchHasEffect = true;
      }
    }
    if (op.op === 'connect') {
      const edge = next.edges.find((entry) => entry.id === op.edge);
      if (!edge) throw new Error(`patch targets missing edge ${op.edge}`);
      if ((typeof op.from === 'string' && !next.nodes.some((node) => node.id === op.from)) || (typeof op.to === 'string' && !next.nodes.some((node) => node.id === op.to))) {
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
        patchHasEffect = true;
      }
    }
    if (op.op === 'replaceArtifact') {
      const replacement = hydrateCompactArtifact(op.artifact as Partial<CompactArtifact>);
      for (const node of replacement.nodes) {
        if (node.rawStroke !== undefined) continue;
        const localRawStroke = artifact.nodes.find((entry) => entry.id === node.id)?.rawStroke;
        if (localRawStroke) node.rawStroke = structuredClone(localRawStroke);
      }
      validateReplacementArtifact(replacement);
      next.kind = replacement.kind;
      next.template = replacement.template;
      next.title = replacement.title;
      next.status = 'draft';
      next.nodes = replacement.nodes;
      next.edges = replacement.edges;
      next.metadata = {
        ...replacement.metadata,
        createdBy: replacement.metadata.createdBy ?? next.metadata.createdBy,
        updatedBy: replacement.metadata.updatedBy ?? next.metadata.updatedBy,
        nextNode: Math.max(Number(next.metadata.nextNode ?? 1), Number(replacement.metadata.nextNode ?? 1)),
        nextEdge: Math.max(Number(next.metadata.nextEdge ?? 1), Number(replacement.metadata.nextEdge ?? 1))
      };
      patchHasEffect = patchHasEffect || !scenesEquivalent(artifact, next);
    }
    if (op.op === 'addNode') {
      if (!op.node?.id) throw new Error('addNode patch op needs a node id');
      if (next.nodes.some((node) => node.id === op.node.id)) throw new Error(`patch reuses node id ${op.node.id}`);
      next.nodes.push(structuredClone(op.node));
      patchHasEffect = true;
    }
    if (op.op === 'addEdge') {
      if (!op.edge?.id) throw new Error('addEdge patch op needs an edge id');
      if (next.edges.some((edge) => edge.id === op.edge.id)) throw new Error(`patch reuses edge id ${op.edge.id}`);
      if ((op.edge.fromId && !next.nodes.some((node) => node.id === op.edge.fromId)) || (op.edge.toId && !next.nodes.some((node) => node.id === op.edge.toId))) {
        throw new Error(`patch adds edge ${op.edge.id} with a missing endpoint node`);
      }
      next.edges.push(structuredClone(op.edge));
      patchHasEffect = true;
    }
    if (op.op === 'remove') {
      const hasTarget = next.nodes.some((node) => node.id === op.id) || next.edges.some((edge) => edge.id === op.id);
      if (!hasTarget) throw new Error(`patch targets missing object ${op.id}`);
      next.nodes = next.nodes.filter((node) => node.id !== op.id);
      next.edges = next.edges.filter((edge) => edge.id !== op.id && edge.fromId !== op.id && edge.toId !== op.id);
      patchHasEffect = true;
    }
  }
  next.status = 'draft';
  next.rev = artifact.rev + 1;
  next.metadata.updatedBy = 'agent';
  next.metadata.nextNode = Math.max(Number(next.metadata.nextNode ?? 1), nextIdCounter(next.nodes.map((node) => node.id), 'n'));
  next.metadata.nextEdge = Math.max(Number(next.metadata.nextEdge ?? 1), nextIdCounter(next.edges.map((edge) => edge.id), 'e'));
  const synced = syncScreenParents(next);
  if (patch.ops.length > 0 && (!patchHasEffect || scenesEquivalent(artifact, synced))) throw new Error('patch has no effect');
  return synced;
}

function nextIdCounter(ids: string[], prefix: string): number {
  return ids.reduce((highest, id) => {
    if (!id.startsWith(prefix)) return highest;
    return Math.max(highest, Number(id.slice(prefix.length)) || 0);
  }, 0) + 1;
}

function validateReplacementArtifact(artifact: Artifact): void {
  const objectIds = new Set<string>();
  for (const node of artifact.nodes) {
    if (!node.id) throw new Error('replacement artifact contains a node without an id');
    if (objectIds.has(node.id)) throw new Error(`replacement artifact has duplicate object id ${node.id}`);
    objectIds.add(node.id);
  }
  for (const edge of artifact.edges) {
    if (!edge.id) throw new Error('replacement artifact contains an edge without an id');
    if (objectIds.has(edge.id)) throw new Error(`replacement artifact has duplicate object id ${edge.id}`);
    objectIds.add(edge.id);
  }

  const nodeIds = new Set(artifact.nodes.map((node) => node.id));
  for (const node of artifact.nodes) {
    if (node.parentId && !nodeIds.has(node.parentId)) throw new Error(`replacement artifact has dangling parent ${node.parentId} on node ${node.id}`);
  }
  for (const edge of artifact.edges) {
    if ((edge.fromId && !nodeIds.has(edge.fromId)) || (edge.toId && !nodeIds.has(edge.toId))) {
      throw new Error(`replacement artifact has dangling endpoint on edge ${edge.id}`);
    }
  }
}

function markRefined(object: SceneNode | SceneEdge): void {
  object.status = 'refined';
}
