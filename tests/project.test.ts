import { describe, expect, it } from 'vitest';
import { applyPatch } from '../src/agent';
import { buildGeneratedReplacementPreview, generateProjectArtifact, internalToolArchetype } from '../src/project';
import { allocateNodeId, createArtifact, makeEdge, makeIntentNote, makeNode } from '../src/scene';
import { normalizeImportedScene } from '../src/sceneimport';
import { parseWf } from '../src/wf';
import type { Artifact } from '../src/types';

describe('generated artifact replacement', () => {
  it('stages replacement as a preview instead of mutating existing content', () => {
    const base = createArtifact('design', 'Existing artifact', false);
    base.rev = 7;
    base.nodes.push(makeNode(allocateNodeId(base), 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'User work' }));
    const generated = generateProjectArtifact('train a model with evaluation feedback');

    const preview = buildGeneratedReplacementPreview(base, generated);

    expect(preview.baseRev).toBe(7);
    expect(preview.patch.ops).toHaveLength(1);
    expect(preview.patch.ops[0].op).toBe('replaceArtifact');
    expect(preview.affectedTargets).toContain('n1');
    expect(preview.uncertainty[0]).toContain('immutable versions');
  });

  it('rebases generated ids and applies artifact-level fields', () => {
    const base = createArtifact('design', 'Existing artifact', false);
    base.rev = 7;
    base.nodes.push(makeNode(allocateNodeId(base), 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'User work' }));
    const generated = generateProjectArtifact('train a model with evaluation feedback');
    const preview = buildGeneratedReplacementPreview(base, generated);
    const op = preview.patch.ops[0];
    if (op.op !== 'replaceArtifact') throw new Error('expected replacement op');

    const replacement = op.artifact as Artifact;
    const baseIds = new Set(base.nodes.map((node) => node.id));
    const replacementIds = new Set(replacement.nodes.map((node) => node.id));
    expect([...replacementIds].some((id) => baseIds.has(id))).toBe(false);
    expect(replacement.edges.every((edge) => !edge.fromId || replacementIds.has(edge.fromId))).toBe(true);
    expect(replacement.edges.every((edge) => !edge.toId || replacementIds.has(edge.toId))).toBe(true);

    const replaced = applyPatch(base, preview.patch);
    expect(replaced.id).toBe(base.id);
    expect(replaced.rev).toBe(8);
    expect(replaced.kind).toBe('ai-rd-system');
    expect(replaced.metadata.prompt).toBe('train a model with evaluation feedback');
    expect(replaced.nodes).toHaveLength(op.artifact.nodes.length);
  });

  it('generates tablet wireframes from tablet prompts', () => {
    const artifact = generateProjectArtifact('tablet inventory app');
    expect(artifact.template).toBe('tablet');
    expect(artifact.nodes.some((node) => node.role === 'navigation.header' && node.bounds.width === 834)).toBe(true);
    expect(artifact.nodes.some((node) => node.role === 'button')).toBe(true);
  });

  it('preserves noncolliding semantic import ids through replacement staging', () => {
    const base = createArtifact('design', 'Existing artifact', false);
    base.nodes.push(makeNode(allocateNodeId(base), 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'User work' }));
    const generated = normalizeImportedScene({
      title: 'Replacement mobile',
      template: 'mobile',
      nodes: [
        { id: 'screen', primitive: 'group', role: 'screen.mobile', label: 'Home', x: 0, y: 0, width: 390, height: 844 },
        { id: 'cta', role: 'button', label: 'Go', x: 24, y: 760, width: 160, height: 44, parentId: 'screen' }
      ],
      edges: [{ id: 'cta-flow', fromId: 'cta', toId: 'screen', role: 'opens' }]
    });

    const preview = buildGeneratedReplacementPreview(base, generated);
    const op = preview.patch.ops[0];
    if (op.op !== 'replaceArtifact') throw new Error('expected replacement op');

    expect(preview.recognizedInput.join('\n')).toContain('imported scene: “Replacement mobile”');
    expect(preview.recognizedInput.join('\n')).toContain('incoming UI wireframe: “Replacement mobile” (mobile, 2 nodes and 1 edge)');
    expect(preview.recognizedInput.join('\n')).toContain('incoming labels: Home, Go');
    expect(preview.inferredActions[0]).toContain('replace the working copy with “Replacement mobile”');
    expect(op.artifact.nodes.map((node) => node.id)).toEqual(['screen', 'cta']);
    expect(op.artifact.nodes[1].parentId).toBe('screen');
    expect(op.artifact.edges[0]).toMatchObject({ id: 'cta-flow', fromId: 'cta', toId: 'screen' });
  });

  it('rewrites intent note targets when imported .wf node and edge ids are rebased', () => {
    const base = createArtifact('design', 'Existing artifact', false);
    base.nodes.push(makeNode('n1', 'box', { x: 0, y: 0, width: 120, height: 80 }, { label: 'User work' }));
    base.edges.push(makeEdge('e1', 'arrow', { x: 120, y: 40 }, { x: 180, y: 40 }, { fromId: 'n1', toId: 'n1' }));
    base.intentNotes = [makeIntentNote('c1', 'existing note', 0, { targetIds: ['n1'] })];
    const generated = parseWf(`!wf 1
a|imported|ui-wireframe|mobile|draft|1|Imported replacement|importedVia=wf-file
n|n1|group|0|0|390|844|screen.mobile|Home||1
n|cta|box|24|760|160|44|button|Go|n1|2
e|e1|arrow|cta|n1|opens|
c|c1|open|1|n1,e1,cta|200,200|Check hierarchy
`);

    const preview = buildGeneratedReplacementPreview(base, generated);
    const op = preview.patch.ops[0];
    if (op.op !== 'replaceArtifact') throw new Error('expected replacement op');

    const replacement = op.artifact as Artifact;
    expect(replacement.nodes.map((node) => node.id)).toEqual(['n2', 'cta']);
    expect(replacement.nodes[1].parentId).toBe('n2');
    expect(replacement.edges[0]).toMatchObject({ id: 'e2', fromId: 'cta', toId: 'n2' });
    expect(replacement.intentNotes).toHaveLength(1);
    expect(replacement.intentNotes![0]).toMatchObject({ id: 'c2', targetIds: ['n2', 'e2', 'cta'] });
    expect(replacement.metadata.nextNote).toBe(3);

    const replaced = applyPatch(base, preview.patch);
    expect(replaced.intentNotes![0].targetIds).toEqual(['n2', 'e2', 'cta']);
  });
  it('rewrites edge-to-edge endpoint references when replacement edge ids are rebased', () => {
    const base = createArtifact('design', 'Existing artifact', false);
    base.edges.push(makeEdge('e1', 'arrow', { x: 0, y: 0 }, { x: 100, y: 0 }));
    const generated = createArtifact('design', 'Generated branching flow', false);
    generated.edges = [
      makeEdge('e1', 'arrow', { x: 100, y: 100 }, { x: 300, y: 100 }, { label: 'target' }),
      makeEdge('e2', 'arrow', { x: 180, y: 180 }, { x: 190, y: 105 }, {
        label: 'branch',
        toId: 'e1',
        toAnchor: { x: 0.45, y: 0 }
      })
    ];

    const preview = buildGeneratedReplacementPreview(base, generated);
    const op = preview.patch.ops[0];
    if (op.op !== 'replaceArtifact') throw new Error('expected replacement op');

    const replacement = op.artifact as Artifact;
    const target = replacement.edges.find((edge) => edge.label === 'target')!;
    const branch = replacement.edges.find((edge) => edge.label === 'branch')!;
    expect(target.id).not.toBe('e1');
    expect(branch.toId).toBe(target.id);
  });


  it('generates a semantically rich support console instead of a generic skeleton', () => {
    const artifact = generateProjectArtifact('customer support console for ticket triage');
    const roles = artifact.nodes.map((node) => node.role);
    const labels = artifact.nodes.map((node) => node.label).join('\n');

    expect(artifact.template).toBe('desktop');
    expect(roles).toEqual(expect.arrayContaining(['navigation.sidebar', 'navigation.item', 'list', 'card', 'content.panel', 'dropdown', 'button']));
    expect(labels).toContain('Review queue');
    expect(labels).toContain('Ticket detail');
    expect(labels).toContain('Customer context');
    expect(labels).toContain('Escalate');
    expect(artifact.edges.length).toBeGreaterThanOrEqual(3);
    for (const edge of artifact.edges) {
      expect(artifact.nodes.some((node) => node.id === edge.fromId)).toBe(true);
      expect(artifact.nodes.some((node) => node.id === edge.toId)).toBe(true);
    }
  });

  it('generates distinct CRM, dashboard, and CRUD internal-tool structures', () => {
    const crm = generateProjectArtifact('CRM pipeline for sales deals');
    expect(crm.nodes.map((node) => node.label).join('\n')).toContain('Pipeline');
    expect(crm.nodes.map((node) => node.label).join('\n')).toContain('Qualified');
    expect(crm.nodes.some((node) => node.role === 'list')).toBe(true);

    const dashboard = generateProjectArtifact('operations dashboard for agent monitoring');
    expect(dashboard.nodes.map((node) => node.label).join('\n')).toContain('Success rate');
    expect(dashboard.nodes.map((node) => node.label).join('\n')).toContain('Alerts');
    expect(dashboard.nodes.filter((node) => node.role === 'card').length).toBeGreaterThanOrEqual(4);

    const crud = generateProjectArtifact('admin CRUD inventory review queue');
    expect(crud.nodes.map((node) => node.label).join('\n')).toContain('Records');
    expect(crud.nodes.map((node) => node.label).join('\n')).toContain('Save changes');
    expect(crud.nodes.some((node) => node.role === 'input')).toBe(true);
  });

  it('keeps ambiguous UI prompts on the conservative generic fallback', () => {
    const artifact = generateProjectArtifact('mobile app for tracking habits');
    expect(artifact.template).toBe('mobile');
    expect(artifact.nodes.some((node) => node.label === 'Primary content')).toBe(true);
    expect(artifact.nodes.some((node) => node.label === 'Review queue')).toBe(false);
  });


  it('adapts generated content to prompt entities', () => {
    const onboarding = generateProjectArtifact('IT helpdesk for employee onboarding');
    const labels = onboarding.nodes.map((node) => node.label).join('\n');
    expect(labels.toLowerCase()).toContain('employee onboarding');
    expect(labels).not.toContain('Invoice discrepancy');

    const support = generateProjectArtifact('customer support console for ticket triage');
    expect(support.nodes.map((node) => node.label).join('\n')).toContain('Invoice discrepancy');

    const vague = generateProjectArtifact('CRM pipeline for sales deals');
    expect(vague.nodes.map((node) => node.label).join('\n')).toContain('Acme expansion');
  });


  it('generates kanban boards and approval flows for their prompts', () => {
    const board = generateProjectArtifact('kanban board for sprint tasks');
    const boardLabels = board.nodes.map((node) => node.label).join('\n');
    expect(boardLabels).toContain('In progress');
    expect(boardLabels).toContain('Review');
    expect(board.nodes.filter((node) => node.role === 'card').length).toBeGreaterThanOrEqual(6);
    expect(board.nodes.some((node) => node.role === 'section')).toBe(true);

    const approval = generateProjectArtifact('approval flow for expense requests');
    const approvalLabels = approval.nodes.map((node) => node.label).join('\n');
    expect(approvalLabels).toContain('Approval queue');
    expect(approvalLabels).toContain('Approve');
    expect(approvalLabels).toContain('Reject');
    expect(approvalLabels).toContain('Manager review');
    expect(approval.edges.length).toBeGreaterThanOrEqual(3);

    expect(generateProjectArtifact('mobile app for tracking habits').nodes.some((node) => node.label === 'Primary content')).toBe(true);
  });


  it('routes explicit form prompts past expense domain hints', () => {
    expect(internalToolArchetype('expense report submission form')).toBe('form');
    expect(internalToolArchetype('approval flow for expense requests')).toBe('approval');
    expect(internalToolArchetype('expense approvals')).toBe('approval');
  });

  it('generates intake forms with input fields and submit actions', () => {
    const form = generateProjectArtifact('intake form for vendor onboarding');
    const labels = form.nodes.map((node) => node.label).join('\n');
    expect(labels).toContain('Submit');
    expect(form.nodes.filter((node) => node.role === 'input').length).toBeGreaterThanOrEqual(3);
    expect(form.nodes.some((node) => node.role === 'button')).toBe(true);
    expect(form.edges.length).toBeGreaterThanOrEqual(2);
    const signup = generateProjectArtifact('signup form for beta testers');
    expect(signup.nodes.filter((node) => node.role === 'input').length).toBeGreaterThanOrEqual(3);
  });


  it('routes explicit visualization nouns past domain words', () => {
    expect(internalToolArchetype('kanban board for hiring pipeline')).toBe('kanban');
    expect(internalToolArchetype('sales dashboard with revenue metrics')).toBe('dashboard');
    expect(internalToolArchetype('crm for tracking sales pipeline')).toBe('pipeline');
    expect(internalToolArchetype('sales crm')).toBe('pipeline');
  });

  it('routes reference-product prompts to the matching archetype', () => {
    expect(generateProjectArtifact('something like linear for our team').nodes.some((node) => node.label === 'Board')).toBe(true);
    expect(generateProjectArtifact('a simpler zendesk for support tickets').nodes.some((node) => node.label === 'Review queue')).toBe(true);
    expect(generateProjectArtifact('like salesforce but lightweight').nodes.some((node) => node.label === 'Pipeline')).toBe(true);
    expect(generateProjectArtifact('expensify clone for receipt approvals').nodes.some((node) => node.label === 'Approval queue')).toBe(true);
    expect(generateProjectArtifact('mobile app for tracking habits').nodes.some((node) => node.label === 'Primary content')).toBe(true);
  });


  it('assigns the header badge a badge role rather than card', () => {
    const scene = generateProjectArtifact('support console for ticket triage');
    const badge = scene.nodes.find((node) => node.label === '18 open');
    expect(badge).toBeTruthy();
    expect(badge!.role).not.toBe('card');
    expect(badge!.role).toBe('badge');
  });

});
