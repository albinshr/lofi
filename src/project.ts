import type { RefinementPreview } from './agent';
import { generateAiRdArtifact } from './ai';
import { allocateNodeId, createArtifact, makeNode } from './scene';
import type { Artifact } from './types';

export function isAiResearchPrompt(prompt: string): boolean {
  const normalized = prompt.toLowerCase();
  const interfaceIntent = /\b(app|application|interface|ui|ux|wireframe|screen|dashboard|website|web app|mobile|desktop|landing page)\b/.test(normalized);
  if (interfaceIntent) return false;
  return /\b(ai|ml|machine learning|model|research|experiment|training|evaluation|dataset|checkpoint|agentic)\b/.test(normalized);
}

function promptTitle(prompt: string, fallback: string): string {
  const firstLine = prompt.trim().split(/[\n.!?]/)[0]?.trim() ?? '';
  if (!firstLine) return fallback;
  if (firstLine.length <= 56) return firstLine;
  const truncated = firstLine.slice(0, 53);
  const lastSpace = truncated.lastIndexOf(' ');
  return `${truncated.slice(0, lastSpace > 28 ? lastSpace : 53).trimEnd()}...`;
}

export function generateUiWireframeArtifact(prompt: string): Artifact {
  const tablet = /\b(tablet|ipad)\b/i.test(prompt);
  const mobile = !tablet && /\b(mobile|ios|android|phone)\b/i.test(prompt);
  const template = tablet ? 'tablet' : mobile ? 'mobile' : 'desktop';
  const artifact = createArtifact(template, promptTitle(prompt, 'UI wireframe'), true);
  artifact.metadata.createdBy = 'agent';
  artifact.metadata.updatedBy = 'agent';
  artifact.metadata.prompt = prompt.trim();

  const width = template === 'tablet' ? 834 : template === 'mobile' ? 390 : 1440;
  const margin = template === 'tablet' ? 24 : template === 'mobile' ? 16 : 64;
  const top = template === 'tablet' ? 88 : template === 'mobile' ? 72 : 120;
  const contentWidth = width - margin * 2;
  const title = promptTitle(prompt, 'Screen title');
  const add = (role: string, label: string, x: number, y: number, w: number, h: number, primitive: 'box' | 'text' = 'box') => {
    artifact.nodes.push(makeNode(allocateNodeId(artifact), primitive, { x, y, width: w, height: h }, {
      role,
      label,
      source: 'agent',
      confidence: 0.82
    }));
  };

  add('doc.title', title, margin, top, Math.min(360, contentWidth), 32, 'text');
  add('input', 'Search or input', margin, top + 56, contentWidth, template === 'mobile' ? 44 : 48);
  add('card', 'Primary content', margin, top + 124, contentWidth, template === 'tablet' ? 300 : template === 'mobile' ? 180 : 260);
  add('button', 'Primary action', margin, top + (template === 'tablet' ? 448 : template === 'mobile' ? 328 : 408), template === 'mobile' ? 160 : 192, 44);
  return artifact;
}

export function generateProjectArtifact(prompt: string): Artifact {
  return isAiResearchPrompt(prompt) ? generateAiRdArtifact(prompt) : generateUiWireframeArtifact(prompt);
}

export function buildGeneratedReplacementPreview(base: Artifact, generated: Artifact, options: { reservedIds?: Iterable<string> } = {}): RefinementPreview {
  const replacement = rebaseGeneratedArtifactIds(base, generated, options.reservedIds ?? []);
  const prompt = typeof generated.metadata.prompt === 'string' ? generated.metadata.prompt : generated.title;
  const website = typeof generated.metadata.sourceUrl === 'string';
  const sceneImport = generated.metadata.importedVia === 'scene-import' || generated.metadata.importedVia === 'wf-file';
  const kindLabel = website ? 'website wireframe' : replacement.kind === 'ai-rd-system' ? 'AI R&D system diagram' : 'UI wireframe';
  const affectedTargets = [...base.nodes.map((node) => node.id), ...base.edges.map((edge) => edge.id)].sort();
  const objectSummary = `${replacement.nodes.length} ${replacement.nodes.length === 1 ? 'node' : 'nodes'} and ${replacement.edges.length} ${replacement.edges.length === 1 ? 'edge' : 'edges'}`;
  const keyLabels = [...new Set(
    replacement.nodes
      .filter((node) => node.source !== 'template' && node.label.trim())
      .map((node) => node.label.trim().replace(/\s+/g, ' '))
  )].slice(0, 4);
  return {
    id: `replace-preview-${base.rev}`,
    baseRev: base.rev,
    recognizedInput: [
      `existing artifact: ${base.nodes.length} nodes and ${base.edges.length} edges`,
      website ? `website URL: “${prompt}”` : sceneImport ? `imported scene: “${prompt}”` : `new project prompt: “${prompt}”`,
      `incoming ${kindLabel}: “${replacement.title}” (${replacement.template}, ${objectSummary})`,
      ...(keyLabels.length ? [`incoming labels: ${keyLabels.join(', ')}`] : [])
    ],
    inferredActions: [`replace the working copy with “${replacement.title}”, a ${replacement.template} ${kindLabel}`],
    affectedTargets,
    uncertainty: ['replacement changes the working copy; immutable versions preserve the previous artifact'],
    changeList: [`replaced “${base.title}” with “${replacement.title}” (${objectSummary})`],
    patch: { baseRev: base.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] },
    confidence: 0.86,
    note: website ? `replace with website wireframe: ${prompt}` : `replace with generated wireframe: ${prompt}`
  };
}

function rebaseGeneratedArtifactIds(base: Artifact, generated: Artifact, reservedIds: Iterable<string>): Artifact {
  const replacement = structuredClone(generated);
  let nextNode = Math.max(Number(base.metadata.nextNode ?? 1), nextCounter(base.nodes.map((node) => node.id), 'n'));
  let nextEdge = Math.max(Number(base.metadata.nextEdge ?? 1), nextCounter(base.edges.map((edge) => edge.id), 'e'));
  let nextNote = Math.max(Number(base.metadata.nextNote ?? 1), nextCounter((base.intentNotes ?? []).map((note) => note.id), 'c'));
  const usedIds = new Set(reservedIds);
  for (const node of base.nodes) usedIds.add(node.id);
  for (const edge of base.edges) usedIds.add(edge.id);
  for (const note of base.intentNotes ?? []) usedIds.add(note.id);

  const notes = replacement.intentNotes ?? [];
  const incomingCounts = new Map<string, number>();
  for (const object of [...replacement.nodes, ...replacement.edges, ...notes]) {
    if (object.id) incomingCounts.set(object.id, (incomingCounts.get(object.id) ?? 0) + 1);
  }
  const preservedIds = new Set<string>();
  for (const [id, count] of incomingCounts) {
    if (count === 1 && !usedIds.has(id)) preservedIds.add(id);
  }
  for (const id of preservedIds) usedIds.add(id);

  const nodeIds = new Map<string, string>();
  const edgeIds = new Map<string, string>();
  for (const node of replacement.nodes) {
    let id = node.id;
    if (!id || !preservedIds.has(id)) {
      do {
        id = `n${nextNode}`;
        nextNode += 1;
      } while (usedIds.has(id));
    }
    usedIds.add(id);
    nodeIds.set(node.id, id);
    node.id = id;
  }
  for (const edge of replacement.edges) {
    let id = edge.id;
    if (!id || !preservedIds.has(id)) {
      do {
        id = `e${nextEdge}`;
        nextEdge += 1;
      } while (usedIds.has(id));
    }
    usedIds.add(id);
    edgeIds.set(edge.id, id);
    edge.id = id;
  }
  for (const note of notes) {
    let id = note.id;
    if (!id || !preservedIds.has(id)) {
      do {
        id = `c${nextNote}`;
        nextNote += 1;
      } while (usedIds.has(id));
    }
    usedIds.add(id);
    note.id = id;
  }
  for (const node of replacement.nodes) {
    if (node.parentId) node.parentId = nodeIds.get(node.parentId) ?? node.parentId;
  }
  for (const edge of replacement.edges) {
    if (edge.fromId) edge.fromId = nodeIds.get(edge.fromId) ?? edgeIds.get(edge.fromId) ?? edge.fromId;
    if (edge.toId) edge.toId = nodeIds.get(edge.toId) ?? edgeIds.get(edge.toId) ?? edge.toId;
  }
  for (const note of notes) {
    note.targetIds = note.targetIds.map((targetId) => nodeIds.get(targetId) ?? edgeIds.get(targetId) ?? targetId);
  }
  replacement.metadata.nextNode = Math.max(nextNode, nextCounter(replacement.nodes.map((node) => node.id), 'n'));
  replacement.metadata.nextEdge = Math.max(nextEdge, nextCounter(replacement.edges.map((edge) => edge.id), 'e'));
  if (notes.length > 0 || replacement.metadata.nextNote !== undefined) {
    replacement.metadata.nextNote = Math.max(nextNote, Number(replacement.metadata.nextNote ?? 1), nextCounter(notes.map((note) => note.id), 'c'));
  }
  return replacement;
}

function nextCounter(ids: string[], prefix: string): number {
  return ids.reduce((highest, id) => {
    if (!id.startsWith(prefix)) return highest;
    return Math.max(highest, Number(id.slice(prefix.length)) || 0);
  }, 0) + 1;
}
