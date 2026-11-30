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

  parseConnect(text, nodes(), connect, uncertainty, actions);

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
  const match = /\brename\s+["“]([^"”]+)["”]\s+to\s+["“]([^"”]+)["”]/i.exec(text);
  if (!match) return;
  const [, fromLabel, toLabel] = match;
  const matches = artifact.nodes.filter((node) => node.label.toLowerCase() === fromLabel.toLowerCase());
  if (matches.length !== 1) {
    uncertainty.push(`rename source “${fromLabel}” is not unique; no label changed`);
    return;
  }
  ops.push({ op: 'set', id: matches[0].id, field: 'label', value: toLabel });
  targets.add(matches[0].id);
  changes.push(`renamed ${matches[0].id} to “${toLabel}”`);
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

