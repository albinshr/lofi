import { describe, expect, it } from 'vitest';
import { evaluateContractQuality } from '../src/contractquality';
import { generateProjectArtifact } from '../src/project';
import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode } from '../src/scene';
import { approveVersion, createImplementationHandoff, createVersionHistory } from '../src/versions';

function uiArtifact() {
  return createArtifact('desktop', 'Test artifact', false);
}

describe('contract quality evaluation', () => {
  it('flags fully floating arrows as high severity and one-ended arrows as medium', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode('n1', 'box', { x: 0, y: 0, width: 100, height: 60 }, { role: 'button', label: 'Save' }));
    artifact.edges.push(makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 100, y: 100 }));
    artifact.edges.push(makeEdge('e2', 'arrow', { x: 0, y: 0 }, { x: 100, y: 100 }, { fromId: 'n1' }));

    const findings = evaluateContractQuality(artifact);
    const floating = findings.find((finding) => finding.rule === 'floating-edge');
    const partial = findings.find((finding) => finding.rule === 'floating-edge-endpoint');

    expect(floating?.severity).toBe('high');
    expect(floating?.targetIds).toEqual(['e1']);
    expect(floating?.suggestion).toBeTruthy();
    expect(partial?.severity).toBe('medium');
    expect(partial?.targetIds).toEqual(['e2']);
  });

  it('flags unlabeled interactive controls and unknown roles', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode('n1', 'box', { x: 0, y: 0, width: 100, height: 44 }, { role: 'button', label: '' }));
    artifact.nodes.push(makeNode('n2', 'box', { x: 0, y: 100, width: 100, height: 44 }, { role: 'unknown', label: 'Mystery' }));

    const findings = evaluateContractQuality(artifact);
    expect(findings.find((finding) => finding.rule === 'unlabeled-interactive')).toMatchObject({ severity: 'high', targetIds: ['n1'] });
    expect(findings.find((finding) => finding.rule === 'unknown-role')).toMatchObject({ severity: 'medium', targetIds: ['n2'] });
  });

  it('flags duplicate sibling interactive labels but not distinct ones', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode('n1', 'box', { x: 0, y: 0, width: 100, height: 44 }, { role: 'button', label: 'Save' }));
    artifact.nodes.push(makeNode('n2', 'box', { x: 0, y: 60, width: 100, height: 44 }, { role: 'button', label: 'Save' }));
    artifact.nodes.push(makeNode('n3', 'box', { x: 0, y: 120, width: 100, height: 44 }, { role: 'button', label: 'Cancel' }));

    const duplicates = evaluateContractQuality(artifact).filter((finding) => finding.rule === 'duplicate-label');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].targetIds).toEqual(['n1', 'n2']);
  });

  it('flags overlapping interactive controls but ignores containment', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode('screen', 'group', { x: 0, y: 0, width: 800, height: 600 }, { role: 'screen.desktop', label: 'Screen' }));
    artifact.nodes.push(makeNode('n1', 'box', { x: 100, y: 100, width: 120, height: 44 }, { role: 'button', label: 'One', parentId: 'screen' }));
    artifact.nodes.push(makeNode('n2', 'box', { x: 150, y: 110, width: 120, height: 44 }, { role: 'button', label: 'Two', parentId: 'screen' }));

    const findings = evaluateContractQuality(artifact);
    const overlap = findings.find((finding) => finding.rule === 'overlapping-interactive');
    expect(overlap?.severity).toBe('high');
    expect(overlap?.targetIds).toEqual(['n1', 'n2']);
    expect(findings.filter((finding) => finding.rule === 'overlapping-interactive')).toHaveLength(1);
  });

  it('flags ui wireframes with no primary action and records open questions', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode('n1', 'text', { x: 0, y: 0, width: 200, height: 24 }, { role: 'doc.title', label: 'Read only' }));
    artifact.nodes.push(makeNode('n2', 'text', { x: 0, y: 40, width: 200, height: 24 }, { role: 'doc.question', label: 'Who approves?' }));

    const findings = evaluateContractQuality(artifact);
    expect(findings.find((finding) => finding.rule === 'no-primary-action')?.severity).toBe('medium');
    expect(findings.find((finding) => finding.rule === 'unresolved-question')).toMatchObject({ severity: 'low', targetIds: ['n2'] });
  });

  it('reports zero high-severity findings for generated canonical internal tools', () => {
    for (const prompt of [
      'customer support console for ticket triage',
      'CRM pipeline for sales deals',
      'operations dashboard for agent monitoring',
      'admin CRUD inventory review queue'
    ]) {
      const findings = evaluateContractQuality(generateProjectArtifact(prompt));
      expect(findings.filter((finding) => finding.severity === 'high'), prompt).toHaveLength(0);
    }
  });

  it('reports zero high-severity findings across every archetype and template', () => {
    const bases = [
      'support console for ticket triage',
      'CRM pipeline for sales deals',
      'operations dashboard for agent monitoring',
      'admin CRUD inventory review queue',
      'kanban board for sprint tasks',
      'approval flow for expense requests',
      'intake form for vendor onboarding'
    ];
    for (const base of bases) {
      for (const prefix of ['', 'mobile ', 'tablet ']) {
        const prompt = `${prefix}${base}`;
        const findings = evaluateContractQuality(generateProjectArtifact(prompt));
        const high = findings.filter((finding) => finding.severity === 'high');
        expect(high, `${prompt}: ${high.map((finding) => `${finding.rule}(${finding.targetIds.join(',')})`).join('; ')}`).toHaveLength(0);
      }
    }
  });

  it('produces stable ordering by severity, rule, and target', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode('n1', 'box', { x: 0, y: 0, width: 100, height: 44 }, { role: 'button', label: '' }));
    artifact.edges.push(makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 50, y: 50 }));

    const first = evaluateContractQuality(artifact);
    const second = evaluateContractQuality(artifact);
    expect(first).toEqual(second);
    expect(first[0].severity).toBe('high');
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });
});

describe('implementation handoff findings', () => {
  it('embeds findings in machine-readable data and advisory markdown', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode(allocateNodeId(artifact), 'box', { x: 0, y: 0, width: 100, height: 44 }, { role: 'button', label: 'Save' }));
    artifact.edges.push(makeEdge(allocateEdgeId(artifact), 'arrow', { x: 0, y: 0 }, { x: 80, y: 80 }));
    const history = approveVersion(createVersionHistory(artifact, 'generated', 'initial'), 'v1');

    const handoff = createImplementationHandoff(history);

    expect(handoff.findings.some((finding) => finding.rule === 'floating-edge')).toBe(true);
    expect(handoff.agentBriefMarkdown).toContain('## Contract findings (advisory)');
    expect(handoff.agentBriefMarkdown).toContain('floating-edge');
    expect(handoff.agentBriefMarkdown).toContain('do not replace canvas approval');
  });

  it('reports no findings for a clean approved scene', () => {
    const artifact = uiArtifact();
    artifact.nodes.push(makeNode(allocateNodeId(artifact), 'box', { x: 0, y: 0, width: 100, height: 44 }, { role: 'button', label: 'Save' }));
    const history = approveVersion(createVersionHistory(artifact, 'generated', 'initial'), 'v1');

    const handoff = createImplementationHandoff(history);
    expect(handoff.findings).toHaveLength(0);
    expect(handoff.agentBriefMarkdown).toContain('## Contract findings (advisory)');
    expect(handoff.agentBriefMarkdown).toContain('- None.');
  });
});
