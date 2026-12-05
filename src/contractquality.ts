import type { Artifact, SceneNode } from './types';

export type ContractFindingSeverity = 'high' | 'medium' | 'low';

export interface ContractFinding {
  severity: ContractFindingSeverity;
  rule: string;
  targetIds: string[];
  message: string;
  suggestion: string;
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'input',
  'dropdown',
  'checkbox',
  'radio',
  'toggle',
  'switch',
  'slider',
  'link',
  'navigation.item'
]);

const SEVERITY_RANK: Record<ContractFindingSeverity, number> = { high: 0, medium: 1, low: 2 };

function overlapArea(a: SceneNode['bounds'], b: SceneNode['bounds']): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

function isAncestor(nodes: Map<string, SceneNode>, ancestorId: string, nodeId: string): boolean {
  let current = nodes.get(nodeId)?.parentId ?? null;
  let depth = 0;
  while (current && depth < 32) {
    if (current === ancestorId) return true;
    current = nodes.get(current)?.parentId ?? null;
    depth += 1;
  }
  return false;
}

export function evaluateContractQuality(artifact: Artifact): ContractFinding[] {
  const findings: ContractFinding[] = [];
  const nodesById = new Map(artifact.nodes.map((node) => [node.id, node]));
  const objectIds = new Set([...artifact.nodes.map((node) => node.id), ...artifact.edges.map((edge) => edge.id)]);
  const visible = artifact.nodes.filter((node) => node.source !== 'template');

  for (const edge of artifact.edges) {
    const fromConnected = Boolean(edge.fromId && objectIds.has(edge.fromId));
    const toConnected = Boolean(edge.toId && objectIds.has(edge.toId));
    if (!fromConnected && !toConnected) {
      findings.push({
        severity: 'high',
        rule: 'floating-edge',
        targetIds: [edge.id],
        message: `arrow ${edge.id} is not connected at either end, so its meaning is ambiguous`,
        suggestion: 'connect the arrow to the objects it relates, or erase it if it was only a sketch annotation'
      });
    } else if (!fromConnected || !toConnected) {
      findings.push({
        severity: 'medium',
        rule: 'floating-edge-endpoint',
        targetIds: [edge.id],
        message: `arrow ${edge.id} has one unconnected end`,
        suggestion: 'attach the loose end to its target object or erase the arrow'
      });
    }
  }

  for (const node of visible) {
    if (INTERACTIVE_ROLES.has(node.role) && !node.label.trim()) {
      findings.push({
        severity: 'high',
        rule: 'unlabeled-interactive',
        targetIds: [node.id],
        message: `${node.role} ${node.id} has no label, so its purpose is unclear`,
        suggestion: 'add a short user-facing label describing what the control does'
      });
    }
    if (node.role === 'unknown') {
      findings.push({
        severity: 'medium',
        rule: 'unknown-role',
        targetIds: [node.id],
        message: `object ${node.id}${node.label.trim() ? ` “${node.label.trim()}”` : ''} has no semantic role`,
        suggestion: 'assign a semantic role (button, input, card, list, …) or leave the object as a sketch annotation'
      });
    }
    if (node.role === 'doc.question' && node.label.trim()) {
      findings.push({
        severity: 'low',
        rule: 'unresolved-question',
        targetIds: [node.id],
        message: `open question: ${node.label.trim()}`,
        suggestion: 'resolve the question before implementation or carry it as accepted risk'
      });
    }
  }

  const interactive = visible.filter((node) => INTERACTIVE_ROLES.has(node.role));
  const siblingGroups = new Map<string, SceneNode[]>();
  for (const node of interactive) {
    const key = node.parentId ?? '';
    siblingGroups.set(key, [...(siblingGroups.get(key) ?? []), node]);
  }
  for (const group of siblingGroups.values()) {
    const byLabel = new Map<string, SceneNode[]>();
    for (const node of group) {
      const label = node.label.trim().toLowerCase();
      if (!label) continue;
      byLabel.set(label, [...(byLabel.get(label) ?? []), node]);
    }
    for (const [label, duplicates] of byLabel) {
      if (duplicates.length < 2) continue;
      findings.push({
        severity: 'medium',
        rule: 'duplicate-label',
        targetIds: duplicates.map((node) => node.id).sort(),
        message: `${duplicates.length} sibling controls share the label “${label}”, so agents cannot tell them apart`,
        suggestion: 'rename the controls so each interactive element has a distinct label'
      });
    }
  }

  for (let index = 0; index < interactive.length; index += 1) {
    for (let other = index + 1; other < interactive.length; other += 1) {
      const a = interactive[index];
      const b = interactive[other];
      if (isAncestor(nodesById, a.id, b.id) || isAncestor(nodesById, b.id, a.id)) continue;
      const overlap = overlapArea(a.bounds, b.bounds);
      const smaller = Math.min(a.bounds.width * a.bounds.height, b.bounds.width * b.bounds.height);
      if (smaller > 0 && overlap / smaller > 0.3) {
        findings.push({
          severity: 'high',
          rule: 'overlapping-interactive',
          targetIds: [a.id, b.id].sort(),
          message: `interactive controls ${a.id} and ${b.id} overlap, so hit targets are ambiguous`,
          suggestion: 'separate the controls or resize them so only one control owns each point'
        });
      }
    }
  }

  if (artifact.kind === 'ui-wireframe' && visible.length > 0 && !interactive.some((node) => node.role === 'button')) {
    findings.push({
      severity: 'medium',
      rule: 'no-primary-action',
      targetIds: [],
      message: 'the wireframe has no button, so there is no obvious primary action',
      suggestion: 'add a primary action button or record why the screen intentionally has none'
    });
  }

  findings.sort((a, b) => (
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || a.rule.localeCompare(b.rule)
    || (a.targetIds[0] ?? '').localeCompare(b.targetIds[0] ?? '')
  ));
  return findings;
}
