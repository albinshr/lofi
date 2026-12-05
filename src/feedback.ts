import { aiRoleForPhrase, inferAiEdgeRole, type AiNodeRole } from './ai';
import { buildMockRefinement, type PatchOp, type RefinementPreview } from './agent';
import { center } from './geometry';
import { makeEdge, makeNode } from './scene';
import type { Artifact, SceneNode } from './types';

const ADD_ROLE_PATTERNS: Array<[AiNodeRole, RegExp, string]> = [
  ['ai.objective', /\bobjective\b/, 'Research objective'],
  ['ai.hypothesis', /\bhypothesis\b/, 'Hypothesis'],
  ['ai.dataset', /\b(dataset|data set|corpus)\b/, 'Dataset'],
  ['ai.data-pipeline', /\bdata pipeline\b/, 'Data pipeline'],
  ['ai.experiment', /\bexperiment\b/, 'Experiment'],
  ['ai.training-run', /\btraining run\b/, 'Training run'],
  ['ai.model', /\bmodel\b/, 'Model'],
  ['ai.checkpoint', /\bcheckpoint\b/, 'Checkpoint'],
  ['ai.evaluation', /\bevaluation\b/, 'Evaluation'],
  ['ai.metric', /\bmetric\b/, 'Metric'],
  ['ai.agent', /\bagent\b/, 'Agent'],
  ['ai.researcher', /\bresearcher\b/, 'Researcher'],
  ['ai.feedback', /\bfeedback\b/, 'Feedback'],
  ['ai.compute', /\bcompute\b/, 'Compute'],
  ['ai.storage', /\bstorage\b/, 'Storage'],
  ['ai.output', /\boutput\b/, 'Output']
];

export function buildFeedbackRefinement(artifact: Artifact, feedback: string): RefinementPreview {
  const text = feedback.trim();
  if (!text || /\b(clean up|tidy|align|refine)\b/i.test(text)) return buildMockRefinement(artifact);

  const ops: PatchOp[] = [];
  const changes: string[] = [];
  const uncertainty: string[] = [];
  const actions: string[] = [];
  const targets = new Set<string>();
  const usedNodeIds = new Set(artifact.nodes.map((node) => node.id));
  const usedEdgeIds = new Set(artifact.edges.map((edge) => edge.id));
  const addedNodes: SceneNode[] = [];
  let nextNodeCounter = Number(artifact.metadata.nextNode ?? artifact.nodes.length + 1);
  let nextEdgeCounter = Number(artifact.metadata.nextEdge ?? artifact.edges.length + 1);

  const allocateNodeId = (): string => {
    while (usedNodeIds.has(`n${nextNodeCounter}`)) nextNodeCounter += 1;
    const id = `n${nextNodeCounter}`;
    nextNodeCounter += 1;
    usedNodeIds.add(id);
    return id;
  };
  const allocateEdgeId = (): string => {
    while (usedEdgeIds.has(`e${nextEdgeCounter}`)) nextEdgeCounter += 1;
    const id = `e${nextEdgeCounter}`;
    nextEdgeCounter += 1;
    usedEdgeIds.add(id);
    return id;
  };
  const nodes = (): SceneNode[] => [...artifact.nodes, ...addedNodes];
  const nodeForRole = (role: AiNodeRole): SceneNode | undefined => nodes().find((node) => node.role === role);
  const ensureNode = (role: AiNodeRole, label: string): SceneNode => {
    const existing = nodeForRole(role);
    if (existing) return existing;
    const right = nodes().reduce((highest, node) => Math.max(highest, node.bounds.x + node.bounds.width), 0);
    const top = nodes().reduce((lowest, node) => Math.min(lowest, node.bounds.y), 0);
    const node = makeNode(allocateNodeId(), 'box', { x: right + 96, y: top + addedNodes.length * 96, width: 192, height: 72 }, {
      role,
      label,
      source: 'agent',
      confidence: 0.84,
      zIndex: 10 + nodes().length
    });
    addedNodes.push(node);
    ops.push({ op: 'addNode', node });
    targets.add(node.id);
    changes.push(`added ${label} as ${role}`);
    return node;
  };
  const hasEdge = (fromId: string, toId: string, role: string): boolean => {
    const existing = artifact.edges.some((edge) => edge.fromId === fromId && edge.toId === toId && edge.role === role);
    const staged = ops.some((op) => op.op === 'addEdge' && op.edge.fromId === fromId && op.edge.toId === toId && op.edge.role === role);
    return existing || staged;
  };
  const connect = (from: SceneNode, to: SceneNode, role: string, label: string): void => {
    if (from.id === to.id || hasEdge(from.id, to.id, role)) return;
    const edge = makeEdge(allocateEdgeId(), 'arrow', center(from.bounds), center(to.bounds), {
      role,
      label,
      fromId: from.id,
      toId: to.id,
      source: 'agent',
      confidence: 0.82
    });
    ops.push({ op: 'addEdge', edge });
    targets.add(edge.id);
    targets.add(from.id);
    targets.add(to.id);
    changes.push(`connected ${from.label || from.id} to ${to.label || to.id} as ${role}`);
  };

  parseRename(text, artifact, ops, changes, targets, uncertainty);

  if (artifact.kind !== 'ai-rd-system') {
    for (const clause of splitFeedbackClauses(text)) {
      parseUiCorrections(clause, artifact, ops, changes, targets, uncertainty, actions, allocateNodeId, usedNodeIds, addedNodes, connect);
    }
    const removedIds = new Set(ops.filter((op) => op.op === 'remove').map((op) => op.id));
    if (removedIds.size > 0) {
      const orphanedMoves = new Set<string>();
      for (let index = ops.length - 1; index >= 0; index -= 1) {
        const op = ops[index];
        if (op.op === 'addNode' && op.node.parentId && removedIds.has(op.node.parentId)) {
          ops.splice(index, 1);
          const orphanIndex = addedNodes.findIndex((node) => node.id === op.node.id);
          if (orphanIndex >= 0) addedNodes.splice(orphanIndex, 1);
          usedNodeIds.delete(op.node.id);
          uncertainty.push(`skipped adding ${op.node.label || op.node.id}: its container is removed by the same feedback`);
        }
        if (op.op === 'set' && op.field === 'parentId' && removedIds.has(op.value)) {
          ops.splice(index, 1);
          orphanedMoves.add(op.id);
          uncertainty.push(`skipped moving ${op.id} into a container removed by the same feedback`);
        }
      }
      if (orphanedMoves.size > 0) {
        for (let index = ops.length - 1; index >= 0; index -= 1) {
          const op = ops[index];
          if (op.op === 'move' && orphanedMoves.has(op.id) && !ops.some((other) => other.op === 'set' && other.id === op.id && other.field === 'parentId')) {
            ops.splice(index, 1);
          }
        }
      }
    }
  }

  const negatedAdd = /\b(do not|don't|dont)\s+(add|include)\b/i.test(text);
  const addMatch = /(?:\badd\b|\binclude\b)([\s\S]*)/i.exec(text);
  if (addMatch && !negatedAdd) {
    for (const [role, pattern, label] of ADD_ROLE_PATTERNS) {
      if (!pattern.test(addMatch[1])) continue;
      if (nodeForRole(role)) {
        uncertainty.push(`${label} already exists; keeping it unchanged`);
      } else {
        ensureNode(role, label);
        actions.push(`add missing ${label} block`);
      }
    }
  }

  if (/\b(feedback loop|feeds? back|close the loop|loop back)\b/i.test(text)) {
    const feedbackNode = ensureNode('ai.feedback', 'Feedback');
    const resultNode = nodeForRole('ai.evaluation') ?? nodeForRole('ai.metric');
    const experimentNode = nodeForRole('ai.experiment') ?? nodeForRole('ai.training-run');
    if (resultNode) connect(resultNode, feedbackNode, 'ai.feeds-back', 'feedback');
    else uncertainty.push('no evaluation or metric block found for the feedback loop');
    if (experimentNode) connect(feedbackNode, experimentNode, 'ai.triggers', 'next experiment');
    else uncertainty.push('no experiment or training-run block found for the feedback loop');
    actions.push('close the evaluation feedback loop');
  }

  if (artifact.kind === 'ai-rd-system') parseConnect(text, nodes(), connect, uncertainty, actions);

  const uniqueActions = [...new Set(actions)];
  if (ops.length === 0) {
    uncertainty.push('no safe deterministic interpretation for feedback; no changes staged');
  }
  return {
    id: `preview-${artifact.rev}`,
    baseRev: artifact.rev,
    recognizedInput: [`feedback: “${text}”`, `${artifact.nodes.length} nodes`, `${artifact.edges.length} edges`],
    inferredActions: ops.length === 0 ? ['inspect the feedback without changing the scene'] : uniqueActions,
    affectedTargets: [...targets].sort(),
    uncertainty,
    changeList: changes,
    patch: { baseRev: artifact.rev, ops },
    confidence: ops.length === 0 ? 0.5 : 0.82
  };
}

function parseRename(
  text: string,
  artifact: Artifact,
  ops: PatchOp[],
  changes: string[],
  targets: Set<string>,
  uncertainty: string[]
): void {
  const match = /\brename\s+["“]([^"”]+)["”]\s+to\s+["“]([^"”]+)["”]/i.exec(text)
    ?? /\brename\s+([^"’\s][^"”]*?)\s+to\s+([^"’\s][^"”]*?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (!match) return;
  const [, fromLabel, toLabel] = match.map((part) => (part ?? '').trim().replace(/[.!?]+$/, ''));
  const matches = artifact.nodes.filter((node) => node.label.toLowerCase() === fromLabel.toLowerCase());
  if (matches.length === 0) {
    uncertainty.push(`rename source “${fromLabel}” not found; no label changed`);
    return;
  }
  let target = matches[0];
  if (matches.length > 1) {
    const scored = matches.map((node) => {
      let score = 100;
      if (node.role.startsWith('navigation.')) score -= 5;
      if (node.primitive === 'text') score -= 10;
      return { node, score };
    });
    const best = Math.max(...scored.map((entry) => entry.score));
    const winners = scored.filter((entry) => entry.score === best);
    if (winners.length !== 1) {
      uncertainty.push(`rename source “${fromLabel}” is not unique; no label changed`);
      return;
    }
    target = winners[0].node;
  }
  ops.push({ op: 'set', id: target.id, field: 'label', value: toLabel });
  targets.add(target.id);
  changes.push(`renamed ${target.id} to “${toLabel}”`);
}

function parseConnect(
  text: string,
  nodes: SceneNode[],
  connect: (from: SceneNode, to: SceneNode, role: string, label: string) => void,
  uncertainty: string[],
  actions: string[]
): void {
  const match = /\bconnect\s+([a-z0-9 -]+?)\s+(?:to|into|back to)\s+([a-z0-9 -]+?)(?:[.!?]|$)/i.exec(text);
  if (!match) return;
  const fromRole = aiRoleForPhrase(match[1]);
  const toRole = aiRoleForPhrase(match[2]);
  if (!fromRole || !toRole) {
    uncertainty.push('connect request does not name two known semantic blocks');
    return;
  }
  const from = nodes.find((node) => node.role === fromRole);
  const to = nodes.find((node) => node.role === toRole);
  if (!from || !to) {
    uncertainty.push(`connect request targets missing blocks: ${fromRole} or ${toRole}`);
    return;
  }
  const inferred = inferAiEdgeRole('', from.role, to.role);
  if (!inferred) {
    uncertainty.push(`edge meaning from ${fromRole} to ${toRole} is uncertain; leaving it unconnected`);
    return;
  }
  connect(from, to, inferred.role, inferred.role.replace(/^ai\./, '').replace(/-/g, ' '));
  actions.push(`connect ${fromRole} to ${toRole}`);
}



const UI_CONTROL_TYPES = new Set(['panel', 'button', 'field', 'dropdown', 'input', 'list', 'card', 'section', 'search', 'title', 'header', 'sidebar', 'column']);

function roleMatchesUiType(role: string, type: string): boolean {
  if (type === 'panel') return role === 'content.panel' || role === 'section';
  if (type === 'field') return role === 'input' || role === 'dropdown';
  if (type === 'search') return role === 'input';
  if (type === 'title') return role === 'doc.title';
  if (type === 'header') return role === 'navigation.header';
  if (type === 'sidebar') return role === 'navigation.sidebar';
  return role === type;
}

function normalizeUiWords(text: string): string {
  return text.toLowerCase().trim().replace(/\s+/g, ' ').replace(/^the\s+/, '');
}

function depluralize(text: string): string {
  return text.replace(/(\w)s\b/g, '$1');
}

interface UiResolution {
  node?: SceneNode;
  nodes?: SceneNode[];
  ambiguous?: boolean;
}

const UI_ORDINALS: Record<string, number> = {
  first: 0, second: 1, third: 2, fourth: 3, fifth: 4, sixth: 5,
  '1st': 0, '2nd': 1, '3rd': 2, '4th': 3, '5th': 4, '6th': 5
};

function coreIncludesWordBoundary(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
}

function resolveUiTarget(artifact: Artifact, rawPhrase: string): UiResolution {
  let phrase = normalizeUiWords(rawPhrase).replace(/\bsearch (?:bar|box|field)\b/g, 'search');
  if (!phrase) return {};
  if (/^(?:it|this|that|them|they|these|those|one)$/.test(phrase)) return {};
  let position: 'right' | 'left' | 'top' | 'bottom' | null = null;
  const positionMatch = /^(.+?)\s+on the (right|left|top|bottom)$/.exec(phrase);
  if (positionMatch) {
    phrase = positionMatch[1];
    position = positionMatch[2] as 'right' | 'left' | 'top' | 'bottom';
  }
  const words = phrase.split(' ');
  const lastWord = words[words.length - 1];
  const pluralType = !UI_CONTROL_TYPES.has(lastWord) && UI_CONTROL_TYPES.has(depluralize(lastWord));
  const typeHint = UI_CONTROL_TYPES.has(lastWord) ? lastWord : pluralType ? depluralize(lastWord) : null;
  let core = typeHint && words.length > 1 ? words.slice(0, -1).join(' ') : typeHint ? '' : phrase;
  let ordinal: number | null = null;
  const coreWords = core.split(' ');
  if (coreWords.length > 0) {
    if (coreWords[0] === 'last') {
      ordinal = -1;
      coreWords.shift();
      core = coreWords.join(' ');
    } else if (coreWords[0] in UI_ORDINALS) {
      ordinal = UI_ORDINALS[coreWords[0]];
      coreWords.shift();
      core = coreWords.join(' ');
    }
  }

  const matchesTypeHint = (node: SceneNode): boolean => {
    if (typeHint === 'column') {
      if (node.role !== 'card') return false;
      const parent = artifact.nodes.find((candidate) => candidate.id === node.parentId);
      return parent?.role === 'content.main';
    }
    return typeHint ? roleMatchesUiType(node.role, typeHint) : false;
  };

  let pool = artifact.nodes.filter((node) => node.source !== 'template' && node.label.trim());
  if (typeHint) {
    const typed = pool.filter((node) => matchesTypeHint(node));
    if (typed.length > 0) pool = typed;
    else {
      const structural = artifact.nodes.filter((node) => matchesTypeHint(node));
      if (structural.length > 0) pool = structural;
    }
  }

  const scored: Array<{ node: SceneNode; score: number }> = [];
  for (const node of pool) {
    const label = node.label.trim().toLowerCase().replace(/\s+/g, ' ');
    let score = 0;
    if (!core) score = 50;
    else if (label === core) score = 100;
    else if (depluralize(label) === depluralize(core)) score = 95;
    else if (coreIncludesWordBoundary(label, core)) score = 70;
    else if (core.split(' ').length - label.split(' ').length <= 2 && coreIncludesWordBoundary(core, label)) score = 65;
    if (score === 0) continue;
    if (node.role.startsWith('navigation.')) score -= 5;
    if (node.primitive === 'text') score -= 10;
    scored.push({ node, score });
  }
  if (scored.length === 0) return {};
  const best = Math.max(...scored.map((entry) => entry.score));
  const winners = scored.filter((entry) => entry.score === best);
  if (ordinal !== null) {
    const ordered = winners.map((entry) => entry.node).sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
    const index = ordinal === -1 ? ordered.length - 1 : ordinal;
    if (index < 0 || index >= ordered.length) return {};
    return { node: ordered[index] };
  }
  if (winners.length === 1) return { node: winners[0].node };
  if (position && winners.length > 1) {
    const center = (node: SceneNode) => position === 'left' || position === 'right'
      ? node.bounds.x + node.bounds.width / 2
      : node.bounds.y + node.bounds.height / 2;
    const sorted = winners.map((entry) => entry.node).sort((a, b) => center(a) - center(b));
    return { node: position === 'right' || position === 'bottom' ? sorted[sorted.length - 1] : sorted[0] };
  }
  if (pluralType && !core && winners.length > 1) {
    return { nodes: winners.map((entry) => entry.node).sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x) };
  }
  const titleWinner = winners.filter((entry) => entry.node.label === artifact.title);
  if (titleWinner.length === 1) return { node: titleWinner[0].node };
  return { ambiguous: true };
}

function collectDescendants(artifact: Artifact, rootId: string): string[] {
  const result: string[] = [];
  let frontier = [rootId];
  while (frontier.length > 0) {
    const children = artifact.nodes.filter((node) => node.parentId && frontier.includes(node.parentId)).map((node) => node.id);
    result.push(...children);
    frontier = children;
  }
  return result;
}

function splitFeedbackClauses(text: string): string[] {
  const sentences = text.split(/[;.!?]+/).map((clause) => clause.trim()).filter(Boolean);
  const clauses: string[] = [];
  const boundaryPattern = /(?:\s+and\s+|,\s+)(?=(?:also\s+|then\s+)?(?:remove|delete|move|make|add|swap|duplicate|rename|connect|disconnect|put|shift|drop|lose|get|take|shrink|grow|widen|shorten)\b)|(?:\s+and\s+)(?=(?:the\s+)?[^,.!?]+?\s(?:is|are|looks?|seems?|feels?)\s)/i;
  for (const sentence of sentences) {
    const parts = [];
    let rest = sentence;
    while (rest) {
      const boundary = boundaryPattern.exec(rest);
      if (!boundary || boundary.index === 0) {
        parts.push(rest);
        break;
      }
      parts.push(rest.slice(0, boundary.index));
      rest = rest.slice(boundary.index + boundary[0].length);
    }
    for (const part of parts) {
      const trimmed = part.trim().replace(/^(?:please\s+)?(?:(?:could|can|would)\s+you\s+)?/i, '').replace(/\s+please\s*$/i, '').replace(/^and\s+/i, '');
      if (trimmed) clauses.push(trimmed);
    }
  }
  return clauses.length > 0 ? clauses : [text.trim()];
}

function parseUiCorrections(
  text: string,
  artifact: Artifact,
  ops: PatchOp[],
  changes: string[],
  targets: Set<string>,
  uncertainty: string[],
  actions: string[],
  allocateNodeId: () => string,
  usedNodeIds: Set<string>,
  addedNodes: SceneNode[],
  connectUi: (from: SceneNode, to: SceneNode, role: string, label: string) => void
): void {
  const edgeRemoveMatch = /\b(?:remove|delete|disconnect)\s+(?:the\s+)?(?:arrow|edge|connection|line)\s+from\s+((?:the\s+)?[^,.!?]+?)\s+to\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (edgeRemoveMatch) {
    const fromResolution = resolveUiTarget(artifact, edgeRemoveMatch[1]);
    const toResolution = resolveUiTarget(artifact, edgeRemoveMatch[2]);
    if (!fromResolution.node || !toResolution.node) {
      uncertainty.push('edge removal endpoints not found; nothing removed');
    } else {
      const edge = artifact.edges.find((entry) => entry.fromId === fromResolution.node!.id && entry.toId === toResolution.node!.id);
      if (!edge) {
        uncertainty.push(`no edge connects ${fromResolution.node.label || fromResolution.node.id} to ${toResolution.node.label || toResolution.node.id}`);
      } else {
        ops.push({ op: 'remove', id: edge.id });
        targets.add(edge.id);
        targets.add(fromResolution.node.id);
        targets.add(toResolution.node.id);
        changes.push(`removed the edge from ${fromResolution.node.label || fromResolution.node.id} to ${toResolution.node.label || toResolution.node.id}`);
        actions.push(`disconnect ${fromResolution.node.label || fromResolution.node.id} from ${toResolution.node.label || toResolution.node.id}`);
      }
    }
  }

  const shouldConnect = /^((?:the\s+)?[^,.!?]+?)\s+should\s+connect\s+to\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (shouldConnect) {
    text = `connect ${shouldConnect[1]} to ${shouldConnect[2]}`;
  }
  const notNeeded = /^(?:we\s+)?(?:do not|don't|do es not)\s+need\s+(.+?)(?:\s*[.!?]?\s*$)/i.exec(text)
    ?? /^(?:we\s+)?don\u2019t\s+need\s+(.+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (notNeeded) {
    text = `remove ${notNeeded[1]}`;
  }
  const swapPositions = /^swap the positions of (.+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (swapPositions) {
    text = `swap ${swapPositions[1]}`;
  }
  const shiftMove = /^(?:shift|put)\s+(.+)$/i.exec(text);
  if (shiftMove) {
    text = `move ${shiftMove[1]}`;
  }
  const multiResize = /^make\s+((?:the\s+)?[^,.!?]+?)\s+(taller|shorter|wider|narrower|bigger|smaller)\s+and\s+((?:the\s+)?[^,.!?]+?)\s+(taller|shorter|wider|narrower|bigger|smaller)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (multiResize) {
    parseUiCorrections(`make ${multiResize[1]} ${multiResize[2]}`, artifact, ops, changes, targets, uncertainty, actions, allocateNodeId, usedNodeIds, addedNodes, connectUi);
    parseUiCorrections(`make ${multiResize[3]} ${multiResize[4]}`, artifact, ops, changes, targets, uncertainty, actions, allocateNodeId, usedNodeIds, addedNodes, connectUi);
    return;
  }
  const positionalShould = /^((?:the\s+)?[^,.!?]+?)\s+(?:should|needs to|has to|must)\s+be\s+(above|below)\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (positionalShould) {
    text = `move ${positionalShould[1]} ${positionalShould[2]} ${positionalShould[3]}`;
  }
  const desireResize = /^i\s+want\s+((?:the\s+)?[^,.!?]+?)\s+to\s+be\s+(taller|shorter|wider|narrower|bigger|smaller)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (desireResize) {
    text = `make ${desireResize[1]} ${desireResize[2]}`;
  }
  const desireMove = /^i\s+want\s+((?:the\s+)?[^,.!?]+?)\s+(above|below)\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (!positionalShould && desireMove) {
    text = `move ${desireMove[1]} ${desireMove[2]} ${desireMove[3]}`;
  }

  const OBSERVATIONAL_DIRECTIONS: Record<string, string> = {
    small: 'bigger',
    cramped: 'bigger',
    big: 'smaller',
    large: 'smaller',
    narrow: 'wider',
    wide: 'narrower',
    short: 'taller',
    tall: 'shorter'
  };
  const observational = /^((?:the\s+)?[^,.!?]+?)\s+(?:is|are|looks?|seems?|feels?)(?:\s+(?:really|way|far|much|a\s+bit|little|bit))?\s*too\s+(small|cramped|big|large|narrow|wide|short|tall)(?:\s*[.!?]?\s*$)/i.exec(text)
    ?? /^((?:the\s+)?[^,.!?]+?)\s+(?:looks?|seems?|feels?)\s+(small|cramped|big|large|narrow|wide|short|tall)(?:\s*[.!?]?\s*$)/i.exec(text);
  const synonymResized = observational
    ? `make ${observational[1]} ${OBSERVATIONAL_DIRECTIONS[observational[2].toLowerCase()]}`
    : text
      .replace(/\bshrink\s+((?:the\s+)?[^,.!?]+?)\s*$/i, 'make $1 smaller')
      .replace(/\bgrow\s+((?:the\s+)?[^,.!?]+?)\s*$/i, 'make $1 bigger')
      .replace(/\bwiden\s+((?:the\s+)?[^,.!?]+?)\s*$/i, 'make $1 wider')
      .replace(/\bshorten\s+((?:the\s+)?[^,.!?]+?)\s*$/i, 'make $1 shorter');
  if (synonymResized !== text) {
    text = synonymResized;
  }

  const removeMatch = edgeRemoveMatch ? null : /\b(?:remove|delete|get rid of|take out|take away|lose|drop)\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (removeMatch) {
    const removePhrase = removeMatch[1];
    const conjunctionParts = /\s+and\s+/i.test(removePhrase) ? removePhrase.split(/\s+and\s+/i).map((part) => part.trim()).filter(Boolean) : [];
    let resolution = resolveUiTarget(artifact, removePhrase);
    if (!resolution.node && !resolution.nodes && conjunctionParts.length > 1) {
      const partResolutions = conjunctionParts.map((part) => part.split(/\s+/).length <= 5 ? resolveUiTarget(artifact, part) : {});
      if (partResolutions.every((part) => part.node)) {
        resolution = { nodes: partResolutions.map((part) => part.node!) };
      }
    }
    const removeTargets = resolution.nodes ?? (resolution.node ? [resolution.node] : []);
    if (resolution.ambiguous) {
      uncertainty.push(`removal target “${removeMatch[1].trim()}” is ambiguous; no objects removed`);
    } else if (removeTargets.length === 0) {
      uncertainty.push(`removal target “${removeMatch[1].trim()}” not found in the scene`);
    } else {
      for (const removeNode of removeTargets) {
        const descendants = collectDescendants(artifact, removeNode.id);
        for (const id of [removeNode.id, ...descendants]) {
          if (!ops.some((op) => op.op === 'remove' && op.id === id)) {
            ops.push({ op: 'remove', id });
            targets.add(id);
          }
        }
        changes.push(`removed ${removeNode.label || removeNode.id}${descendants.length ? ` and ${descendants.length} contained object(s)` : ''}`);
        actions.push(`remove ${removeNode.label || removeNode.id}`);
      }
    }
  }

  const moveMatch = /\bmove\s+((?:the\s+)?[^,.!?]+?)\s+(above|below)\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (moveMatch) {
    const targetResolution = resolveUiTarget(artifact, moveMatch[1]);
    const anchorResolution = resolveUiTarget(artifact, moveMatch[3]);
    if (targetResolution.ambiguous || anchorResolution.ambiguous) {
      uncertainty.push('move request is ambiguous; nothing moved');
    } else if (!targetResolution.node || !anchorResolution.node) {
      uncertainty.push(`move request targets a missing object: “${moveMatch[1].trim()}” or “${moveMatch[3].trim()}”`);
    } else if (targetResolution.node.id === anchorResolution.node.id) {
      uncertainty.push('move request positions an object relative to itself; nothing moved');
    } else {
      const moving = targetResolution.node;
      const anchor = anchorResolution.node;
      const y = moveMatch[2].toLowerCase() === 'above'
        ? anchor.bounds.y - moving.bounds.height - 16
        : anchor.bounds.y + anchor.bounds.height + 16;
      ops.push({ op: 'move', id: moving.id, x: anchor.bounds.x, y });
      targets.add(moving.id);
      changes.push(`moved ${moving.label || moving.id} ${moveMatch[2].toLowerCase()} ${anchor.label || anchor.id}`);
      actions.push(`move ${moving.label || moving.id} ${moveMatch[2].toLowerCase()} ${anchor.label || anchor.id}`);
    }
  }

  const reparentMatch = /\bmove\s+((?:the\s+)?[^,.!?]+?)\s+(?:into|inside|in to)\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (reparentMatch) {
    const targetResolution = resolveUiTarget(artifact, reparentMatch[1]);
    const containerResolution = resolveUiTarget(artifact, reparentMatch[2]);
    if (targetResolution.ambiguous || containerResolution.ambiguous) {
      uncertainty.push('move-into request is ambiguous; nothing moved');
    } else if (!targetResolution.node || !containerResolution.node) {
      uncertainty.push(`move-into request targets a missing object: “${reparentMatch[1].trim()}” or “${reparentMatch[2].trim()}”`);
    } else if (targetResolution.node.id === containerResolution.node.id) {
      uncertainty.push('cannot move an object into itself; nothing moved');
    } else {
      const moving = targetResolution.node;
      const container = containerResolution.node;
      const interiorWidth = Math.max(24, container.bounds.width - 32);
      const interiorHeight = Math.max(24, container.bounds.height - 32);
      if (moving.bounds.width > interiorWidth || moving.bounds.height > interiorHeight) {
        ops.push({ op: 'resize', id: moving.id, width: Math.min(moving.bounds.width, interiorWidth), height: Math.min(moving.bounds.height, interiorHeight) });
      }
      const fittedWidth = Math.min(moving.bounds.width, interiorWidth);
      const fittedHeight = Math.min(moving.bounds.height, interiorHeight);
      const nx = container.bounds.x + 16;
      const ny = container.bounds.y + container.bounds.height - fittedHeight - 16;
      const dx = nx - moving.bounds.x;
      const dy = ny - moving.bounds.y;
      ops.push({ op: 'set', id: moving.id, field: 'parentId', value: container.id });
      ops.push({ op: 'move', id: moving.id, x: nx, y: ny });
      for (const descendantId of collectDescendants(artifact, moving.id)) {
        const descendant = artifact.nodes.find((node) => node.id === descendantId)!;
        ops.push({ op: 'move', id: descendant.id, x: descendant.bounds.x + dx, y: descendant.bounds.y + dy });
        targets.add(descendant.id);
      }
      targets.add(moving.id);
      targets.add(container.id);
      changes.push(`moved ${moving.label || moving.id} into ${container.label || container.id}`);
      actions.push(`move ${moving.label || moving.id} into ${container.label || container.id}`);
    }
  }

  const absMoveMatch = /\bmove\s+((?:the\s+)?[^,.!?]+?)\s+to\s+the\s+(right|left|top|bottom)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (absMoveMatch) {
    const resolution = resolveUiTarget(artifact, absMoveMatch[1]);
    if (resolution.ambiguous) {
      uncertainty.push('move request is ambiguous; nothing moved');
    } else if (!resolution.node) {
      uncertainty.push(`move target “${absMoveMatch[1].trim()}” not found in the scene`);
    } else {
      const moving = resolution.node;
      const parent = artifact.nodes.find((candidate) => candidate.id === moving.parentId);
      const inset = 16;
      const minX = parent ? parent.bounds.x + inset : Math.min(...artifact.nodes.map((node) => node.bounds.x));
      const minY = parent ? parent.bounds.y + inset : Math.min(...artifact.nodes.map((node) => node.bounds.y));
      const maxRight = parent ? parent.bounds.x + parent.bounds.width - inset : Math.max(...artifact.nodes.map((node) => node.bounds.x + node.bounds.width));
      const maxBottom = parent ? parent.bounds.y + parent.bounds.height - inset : Math.max(...artifact.nodes.map((node) => node.bounds.y + node.bounds.height));
      const direction = absMoveMatch[2].toLowerCase();
      const x = direction === 'right' ? Math.max(minX, maxRight - moving.bounds.width) : direction === 'left' ? minX : moving.bounds.x;
      const y = direction === 'bottom' ? Math.max(minY, maxBottom - moving.bounds.height) : direction === 'top' ? minY : moving.bounds.y;
      ops.push({ op: 'move', id: moving.id, x, y });
      targets.add(moving.id);
      changes.push(`moved ${moving.label || moving.id} to the ${direction}`);
      actions.push(`move ${moving.label || moving.id} to the ${direction}`);
    }
  }

  const resizeMatch = /\bmake\s+((?:the\s+)?[^,.!?]+?)\s+(taller|shorter|wider|narrower|bigger|smaller)(?:\s*[.!?]?\s*$)/i.exec(text)
    ?? /^((?:the\s+)?[^,.!?]+?)\s+(?:should|needs to|has to|must)\s+be\s+(taller|shorter|wider|narrower|bigger|smaller)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (resizeMatch) {
    const resolution = resolveUiTarget(artifact, resizeMatch[1]);
    const resizeTargets = resolution.nodes ?? (resolution.node ? [resolution.node] : []);
    if (resolution.ambiguous) {
      uncertainty.push('resize target is ambiguous; nothing resized');
    } else if (resizeTargets.length === 0) {
      uncertainty.push(`resize target “${resizeMatch[1].trim()}” not found in the scene`);
    } else {
      const direction = resizeMatch[2].toLowerCase();
      for (const resizeNode of resizeTargets) {
        let width = resizeNode.bounds.width + (direction === 'wider' ? 96 : direction === 'narrower' ? -96 : direction === 'bigger' ? Math.round(resizeNode.bounds.width * 0.2) : direction === 'smaller' ? -Math.round(resizeNode.bounds.width * 0.2) : 0);
        let height = resizeNode.bounds.height + (direction === 'taller' ? 48 : direction === 'shorter' ? -48 : direction === 'bigger' ? Math.round(resizeNode.bounds.height * 0.2) : direction === 'smaller' ? -Math.round(resizeNode.bounds.height * 0.2) : 0);
        const parent = artifact.nodes.find((candidate) => candidate.id === resizeNode.parentId);
        let shiftX = 0;
        let shiftY = 0;
        if (parent) {
          const parentRight = parent.bounds.x + parent.bounds.width;
          const parentBottom = parent.bounds.y + parent.bounds.height;
          if (width > resizeNode.bounds.width && resizeNode.bounds.x + width > parentRight) {
            const deficit = resizeNode.bounds.x + width - parentRight;
            let leftBoundary = parent.bounds.x;
            for (const sibling of artifact.nodes) {
              if (sibling.id === resizeNode.id || sibling.parentId !== resizeNode.parentId) continue;
              if (sibling.bounds.y + sibling.bounds.height <= resizeNode.bounds.y || sibling.bounds.y >= resizeNode.bounds.y + resizeNode.bounds.height) continue;
              const siblingRight = sibling.bounds.x + sibling.bounds.width;
              if (siblingRight <= resizeNode.bounds.x && siblingRight > leftBoundary) leftBoundary = siblingRight;
            }
            shiftX = Math.min(deficit, Math.max(0, resizeNode.bounds.x - leftBoundary));
            width = Math.min(width, parentRight - resizeNode.bounds.x + shiftX);
          }
          if (height > resizeNode.bounds.height && resizeNode.bounds.y + height > parentBottom) {
            const deficit = resizeNode.bounds.y + height - parentBottom;
            let topBoundary = parent.bounds.y;
            for (const sibling of artifact.nodes) {
              if (sibling.id === resizeNode.id || sibling.parentId !== resizeNode.parentId) continue;
              if (sibling.bounds.x + sibling.bounds.width <= resizeNode.bounds.x || sibling.bounds.x >= resizeNode.bounds.x + resizeNode.bounds.width) continue;
              const siblingBottom = sibling.bounds.y + sibling.bounds.height;
              if (siblingBottom <= resizeNode.bounds.y && siblingBottom > topBoundary) topBoundary = siblingBottom;
            }
            shiftY = Math.min(deficit, Math.max(0, resizeNode.bounds.y - topBoundary));
            height = Math.min(height, parentBottom - resizeNode.bounds.y + shiftY);
          }
        }
        if (width < 24 || height < 24) {
          uncertainty.push(`resizing ${resizeNode.label || resizeNode.id} ${direction} would make it too small`);
        } else if (width === resizeNode.bounds.width && height === resizeNode.bounds.height) {
          uncertainty.push(`${resizeNode.label || resizeNode.id} is already at the edge of its container; nothing resized`);
        } else {
          if (shiftX > 0 || shiftY > 0) {
            ops.push({ op: 'move', id: resizeNode.id, x: resizeNode.bounds.x - shiftX, y: resizeNode.bounds.y - shiftY });
            for (const descendantId of collectDescendants(artifact, resizeNode.id)) {
              const descendant = artifact.nodes.find((node) => node.id === descendantId)!;
              ops.push({ op: 'move', id: descendant.id, x: descendant.bounds.x - shiftX, y: descendant.bounds.y - shiftY });
            }
          }
          ops.push({ op: 'resize', id: resizeNode.id, width, height });
          targets.add(resizeNode.id);
          changes.push(`made ${resizeNode.label || resizeNode.id} ${direction}`);
          actions.push(`make ${resizeNode.label || resizeNode.id} ${direction}`);
        }
      }
    }
  }

  const connectMatch = /\bconnect\s+((?:the\s+)?[^,.!?]+?)\s+to\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (connectMatch) {
    const fromResolution = resolveUiTarget(artifact, connectMatch[1]);
    const toResolution = resolveUiTarget(artifact, connectMatch[2]);
    if (fromResolution.ambiguous || toResolution.ambiguous) {
      uncertainty.push('connect request is ambiguous; nothing connected');
    } else if (!fromResolution.node || !toResolution.node) {
      uncertainty.push(`connect request targets a missing object: “${connectMatch[1].trim()}” or “${connectMatch[2].trim()}”`);
    } else if (fromResolution.node.id === toResolution.node.id) {
      uncertainty.push('connect request names the same object twice; nothing connected');
    } else {
      connectUi(fromResolution.node, toResolution.node, 'flow', '');
      actions.push(`connect ${fromResolution.node.label || fromResolution.node.id} to ${toResolution.node.label || toResolution.node.id}`);
    }
  }

  const swapMatch = /\bswap\s+((?:the\s+)?[^,.!?]+?)\s+and\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (swapMatch) {
    const first = resolveUiTarget(artifact, swapMatch[1]);
    const second = resolveUiTarget(artifact, swapMatch[2]);
    if (first.ambiguous || second.ambiguous) {
      uncertainty.push('swap request is ambiguous; nothing moved');
    } else if (!first.node || !second.node) {
      uncertainty.push(`swap request targets a missing object: “${swapMatch[1].trim()}” or “${swapMatch[2].trim()}”`);
    } else if (first.node.id === second.node.id) {
      uncertainty.push('swap request names the same object twice; nothing moved');
    } else {
      ops.push({ op: 'move', id: first.node.id, x: second.node.bounds.x, y: second.node.bounds.y });
      ops.push({ op: 'move', id: second.node.id, x: first.node.bounds.x, y: first.node.bounds.y });
      targets.add(first.node.id);
      targets.add(second.node.id);
      changes.push(`swapped ${first.node.label || first.node.id} with ${second.node.label || second.node.id}`);
      actions.push(`swap ${first.node.label || first.node.id} and ${second.node.label || second.node.id}`);
    }
  }

  const duplicateMatch = /\bduplicate\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (duplicateMatch) {
    const resolution = resolveUiTarget(artifact, duplicateMatch[1]);
    if (resolution.ambiguous) {
      uncertainty.push('duplicate target is ambiguous; nothing duplicated');
    } else if (!resolution.node) {
      uncertainty.push(`duplicate target “${duplicateMatch[1].trim()}” not found in the scene`);
    } else {
      const source = resolution.node;
      const descendantIds = collectDescendants(artifact, source.id);
      const subtree = [source, ...descendantIds.map((id) => artifact.nodes.find((node) => node.id === id)!).filter(Boolean)];
      const idMap = new Map<string, string>();
      const dy = source.bounds.height + 12;
      for (const original of subtree) {
        const copy = makeNode(allocateNodeId(), original.primitive, {
          x: original.bounds.x,
          y: original.bounds.y + dy,
          width: original.bounds.width,
          height: original.bounds.height
        }, {
          role: original.role,
          label: original.label,
          source: 'agent',
          confidence: 0.8,
          zIndex: original.zIndex + 1
        });
        idMap.set(original.id, copy.id);
        addedNodes.push(copy);
      }
      for (const original of subtree) {
        const copy = addedNodes.find((node) => node.id === idMap.get(original.id))!;
        const remapped = { ...copy, parentId: original.id === source.id ? original.parentId : original.parentId ? idMap.get(original.parentId) ?? original.parentId : original.parentId };
        const index = addedNodes.indexOf(copy);
        addedNodes[index] = remapped;
        ops.push({ op: 'addNode', node: remapped });
        targets.add(remapped.id);
      }
      targets.add(source.id);
      changes.push(`duplicated ${source.label || source.id}${descendantIds.length ? ` with ${descendantIds.length} contained object(s)` : ''}`);
      actions.push(`duplicate ${source.label || source.id}`);
    }
  }

  const addControlMatch = /\badd\s+(?:a|an)\s+(?:(\w+)\s+)?(button|input|field|dropdown|card)\s+(?:(?:labeled|labelled|called|named)\s+["“]?([^"”,.!?]+?)["”]?\s+)?(?:to|into|in)\s+((?:the\s+)?[^,.!?]+?)(?:\s*[.!?]?\s*$)/i.exec(text);
  if (addControlMatch) {
    const resolution = resolveUiTarget(artifact, addControlMatch[4]);
    if (resolution.ambiguous) {
      uncertainty.push('add target container is ambiguous; nothing added');
    } else if (!resolution.node) {
      uncertainty.push(`add target container “${addControlMatch[4].trim()}” not found in the scene`);
    } else {
      const role = addControlMatch[2].toLowerCase() === 'field' ? 'input' : addControlMatch[2].toLowerCase();
      const label = (addControlMatch[3] ?? addControlMatch[1] ?? role).trim().replace(/^\w/, (c) => c.toUpperCase());
      const container = resolution.node;
      const width = Math.min(220, container.bounds.width - 24);
      const node = makeNode(allocateNodeId(), 'box', {
        x: container.bounds.x + 12,
        y: container.bounds.y + container.bounds.height - 60,
        width,
        height: role === 'button' ? 44 : 40
      }, {
        role,
        label,
        parentId: container.id,
        source: 'agent',
        confidence: 0.8,
        zIndex: container.zIndex + 1
      });
      addedNodes.push(node);
      ops.push({ op: 'addNode', node });
      targets.add(node.id);
      targets.add(container.id);
      changes.push(`added ${role} “${label}” to ${container.label || container.id}`);
      actions.push(`add ${role} “${label}” to ${container.label || container.id}`);
    }
  }
}
