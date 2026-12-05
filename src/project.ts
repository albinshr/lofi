import type { RefinementPreview } from './agent';
import { generateAiRdArtifact } from './ai';
import { allocateEdgeId, allocateNodeId, createArtifact, makeEdge, makeNode } from './scene';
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

type InternalToolArchetype = 'support' | 'pipeline' | 'dashboard' | 'crud' | 'kanban' | 'approval' | 'form' | 'generic';

export function internalToolArchetype(prompt: string): InternalToolArchetype {
  const p = prompt.toLowerCase();
  if (/\b(support|tickets?|helpdesk|help desk|service desk|customer service|triage)\b/.test(p)) return 'support';
  if (/\b(crm|sales|pipeline|deals?|leads?|prospects?)\b/.test(p)) return 'pipeline';
  if (/\b(dashboard|monitoring|monitor|metrics|observability|analytics)\b/.test(p)) return 'dashboard';
  if (/\b(crud|admin|inventory|records?|back office|catalog)\b/.test(p)) return 'crud';
  if (/\b(kanban|sprint|backlog)\b/.test(p)) return 'kanban';
  if (/\bforms?\b|\bintake\b|\bsign-?ups?\b|\bregistration\b|\bsurvey\b|\bonboarding form\b/.test(p)) return 'form';
  if (/\b(approvals?|sign-?offs?|expense|expenses|review flow)\b/.test(p)) return 'approval';
  if (/\b(zendesk|intercom|freshdesk|helpscout)\b/.test(p)) return 'support';
  if (/\b(salesforce|hubspot|pipedrive)\b/.test(p)) return 'pipeline';
  if (/\b(grafana|datadog|pagerduty)\b/.test(p)) return 'dashboard';
  if (/\b(airtable|notion database)\b/.test(p)) return 'crud';
  if (/\b(linear|jira|trello|asana)\b/.test(p)) return 'kanban';
  if (/\b(expensify|coupa)\b/.test(p)) return 'approval';
  return 'generic';
}

interface ToolSpec {
  searchHint: string;
  badge: string;
  navItems: string[];
  listTitle: string;
  items: string[];
  detailTitle: string;
  detailHeading: string;
  detailBody: string;
  fields: string[];
  actions: string[];
  sideTitle: string;
  sideItems: string[];
  metrics: string[];
  stages: string[];
  fieldRole?: string;
}

const TOOL_SPECS: Record<Exclude<InternalToolArchetype, 'generic'>, ToolSpec> = {
  support: {
    searchHint: 'Search tickets, customers, IDs',
    badge: '18 open',
    navItems: ['All open', 'Review queue', 'Escalations'],
    listTitle: 'Review queue',
    items: ['TCK-1042 · Invoice discrepancy', 'TCK-1043 · SSO login loop', 'TCK-1044 · Export missing rows'],
    detailTitle: 'Ticket detail',
    detailHeading: 'Invoice discrepancy',
    detailBody: 'Customer reports a duplicated invoice line after the annual plan renewal.',
    fields: ['Owner: Unassigned', 'Priority: High'],
    actions: ['Assign', 'Escalate to Tier 2', 'Close'],
    sideTitle: 'Customer context',
    sideItems: ['Acme Manufacturing', 'Enterprise plan · 14 seats', 'SLA 02:14 remaining'],
    metrics: [],
    stages: []
  },
  pipeline: {
    searchHint: 'Search deals, accounts',
    badge: '$240k open',
    navItems: ['Pipeline', 'Accounts', 'Activities'],
    listTitle: 'Pipeline',
    items: ['Acme expansion · $48k', 'Globex renewal · $32k', 'Initech onboarding · $19k'],
    detailTitle: 'Deal detail',
    detailHeading: 'Acme expansion',
    detailBody: 'Expansion opportunity in procurement. Champion engaged, legal review pending.',
    fields: ['Owner: Priya', 'Stage: Qualified'],
    actions: ['Advance stage', 'Log activity', 'Close deal'],
    sideTitle: 'Account context',
    sideItems: ['Acme Manufacturing', 'Enterprise · 14 seats', 'Last touch 2 days ago'],
    metrics: [],
    stages: ['New', 'Qualified', 'Proposal', 'Won']
  },
  dashboard: {
    searchHint: 'Filter services, agents',
    badge: 'Live',
    navItems: ['Overview', 'Agents', 'Runs'],
    listTitle: 'Active runs',
    items: ['agent-runner-7 · 12m', 'eval-sweep-3 · 4m', 'sync-jobs · 38m'],
    detailTitle: 'Run detail',
    detailHeading: 'agent-runner-7',
    detailBody: 'Processing batch 14 of 20. Latency within budget, one retry in the last hour.',
    fields: ['Window: 24h'],
    actions: ['Pause run', 'Acknowledge alert', 'Escalate'],
    sideTitle: 'Alerts',
    sideItems: ['Retry spike in eval-sweep', 'Queue depth rising', 'No critical incidents'],
    metrics: ['Success rate 94%', 'Error rate 2.1%', 'Queue depth 37'],
    stages: []
  },
  kanban: {
    searchHint: 'Search tasks, owners',
    badge: '6 active',
    navItems: ['Board', 'Backlog', 'Releases'],
    listTitle: 'Board',
    items: ['PROJ-101 · Wireframe onboarding', 'PROJ-102 · Fix sync retry', 'PROJ-103 · Draft release notes', 'PROJ-104 · Review permissions', 'PROJ-105 · Migrate settings', 'PROJ-106 · Close feedback loop'],
    detailTitle: 'Task detail',
    detailHeading: 'Wireframe onboarding',
    detailBody: 'Task is in progress. Confirm scope, owner, and the next reviewer before moving columns.',
    fields: ['Owner: Priya', 'Points: 3'],
    actions: ['Move forward', 'Assign', 'Block'],
    sideTitle: 'Sprint context',
    sideItems: ['Sprint 14 · 6 days left', '2 items blocked', 'Velocity steady'],
    metrics: [],
    stages: ['To do', 'In progress', 'Review', 'Done']
  },
  approval: {
    searchHint: 'Search requests, approvers',
    badge: '4 pending',
    navItems: ['Pending', 'Approved', 'Rejected'],
    listTitle: 'Approval queue',
    items: ['REQ-201 · Laptop refresh', 'REQ-202 · Conference travel', 'REQ-203 · Vendor renewal'],
    detailTitle: 'Request detail',
    detailHeading: 'Laptop refresh',
    detailBody: 'Request is in manager review. Budget is confirmed; final approver pending.',
    fields: ['Approver: Manager', 'Amount: $2,400'],
    actions: ['Approve', 'Reject', 'Request changes'],
    sideTitle: 'Requester context',
    sideItems: ['Priya Nair', 'Engineering · 3 open requests', 'Policy check passed'],
    metrics: [],
    stages: ['Submitted', 'Manager review', 'Finance review', 'Approved']
  },
  form: {
    searchHint: 'Search submissions',
    badge: '3 drafts',
    navItems: ['Drafts', 'Submitted', 'Archived'],
    listTitle: 'Submissions',
    items: ['SUB-301 · Acme vendor intake', 'SUB-302 · Globex onboarding', 'SUB-303 · Initech renewal'],
    detailTitle: 'Intake form',
    detailHeading: 'Vendor onboarding',
    detailBody: 'Complete all required fields. Sections save as drafts automatically.',
    fields: ['Company name', 'Contact email', 'Tax ID', 'Region'],
    actions: ['Submit', 'Save draft', 'Discard'],
    sideTitle: 'Form guidance',
    sideItems: ['Required fields marked', 'Reviewed within 2 days', 'Drafts auto-save'],
    metrics: [],
    stages: ['Details', 'Documents', 'Review'],
    fieldRole: 'input'
  },
  crud: {
    searchHint: 'Search records, SKUs',
    badge: '128 records',
    navItems: ['All records', 'Low stock', 'Archived'],
    listTitle: 'Records',
    items: ['INV-2041 · Sensor housing', 'INV-2042 · Mounting bracket', 'INV-2043 · Cable harness'],
    detailTitle: 'Edit record',
    detailHeading: 'Sensor housing',
    detailBody: 'Edit fields and save. Changes are validated before they reach the system of record.',
    fields: ['Name: Sensor housing', 'SKU: INV-2041', 'Stock: 142'],
    actions: ['Save changes', 'Duplicate', 'Archive'],
    sideTitle: 'Activity',
    sideItems: ['Restocked 2 days ago', 'Price updated last week'],
    metrics: [],
    stages: []
  }
};

const STRUCTURE_WORDS = new Set([
  'app', 'application', 'interface', 'ui', 'ux', 'wireframe', 'screen', 'dashboard', 'website', 'web', 'mobile',
  'desktop', 'tablet', 'console', 'tool', 'internal', 'crud', 'admin', 'support', 'crm', 'pipeline', 'sales',
  'helpdesk', 'monitoring', 'monitor', 'metrics', 'review', 'queue', 'system', 'page', 'customer', 'operations'
]);

export function extractPromptSubject(prompt: string): string | null {
  const words = prompt.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const stop = new Set(['for', 'the', 'a', 'an', 'of', 'to', 'and', 'with', 'that', 'where', 'team', 'teams', 'it']);
  const forIndex = words.lastIndexOf('for');
  const candidates = (forIndex >= 0 ? words.slice(forIndex + 1) : words)
    .filter((word) => !stop.has(word) && !STRUCTURE_WORDS.has(word) && !/^\d+$/.test(word));
  if (candidates.length === 0 || !candidates.some((word) => word.length >= 4)) return null;
  return candidates.slice(0, 3).join(' ');
}

function titleCase(text: string): string {
  return text.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function singularize(phrase: string): string {
  const words = phrase.split(' ');
  const last = words[words.length - 1];
  if (last.endsWith('ies')) words[words.length - 1] = `${last.slice(0, -3)}y`;
  else if (last.endsWith('s') && !last.endsWith('ss') && last.length > 3) words[words.length - 1] = last.slice(0, -1);
  return words.join(' ');
}

function idPrefix(subject: string): string {
  return subject.split(' ').map((word) => word[0]).join('').toUpperCase().slice(0, 3) || 'ITM';
}

const DEFAULT_DOMAIN_TERMS: Record<Exclude<InternalToolArchetype, 'generic'>, string[]> = {
  support: ['ticket', 'tickets', 'triage'],
  pipeline: ['deal', 'deals', 'lead', 'leads', 'account', 'accounts'],
  dashboard: ['agent', 'agents', 'run', 'runs', 'service', 'services'],
  crud: ['inventory', 'record', 'records', 'sku', 'skus', 'stock'],
  kanban: ['task', 'tasks', 'sprint', 'proj'],
  approval: ['request', 'requests', 'expense', 'expenses', 'approval'],
  form: ['submission', 'submissions', 'vendor', 'vendors', 'intake']
};

const ITEM_SUFFIXES: Record<Exclude<InternalToolArchetype, 'generic'>, string[]> = {
  support: ['escalation', 'follow-up needed', 'missing context'],
  pipeline: ['expansion', 'renewal', 'onboarding'],
  dashboard: ['active run', 'queued sweep', 'sync in progress'],
  crud: ['record updated', 'low stock', 'archived entry'],
  kanban: ['in progress', 'ready for review', 'blocked'],
  approval: ['pending review', 'awaiting finance', 'changes requested'],
  form: ['draft in progress', 'submitted for review', 'returned for edits']
};

function adaptSpecToSubject(spec: ToolSpec, archetype: Exclude<InternalToolArchetype, 'generic'>, subject: string): ToolSpec {
  const singular = singularize(subject);
  const prefix = idPrefix(subject);
  const suffixes = ITEM_SUFFIXES[archetype];
  const items = suffixes.map((suffix, index) => `${prefix}-104${index + 2} · ${singular} ${suffix}`);
  return {
    ...spec,
    searchHint: `Search ${subject}`,
    listTitle: archetype === 'pipeline' ? `${titleCase(subject)} pipeline` : archetype === 'dashboard' || archetype === 'kanban' || archetype === 'form' ? spec.listTitle : `${titleCase(subject)} queue`,
    items,
    detailTitle: `${titleCase(singular)} detail`,
    detailHeading: `${titleCase(singular)} ${suffixes[0]}`,
    detailBody: `Review the ${singular} record, confirm ownership, and choose the next action.`,
    sideItems: [`${titleCase(singular)} requester`, 'Plan details unavailable', 'No SLA recorded']
  };
}

export function generateUiWireframeArtifact(prompt: string): Artifact {
  const tablet = /\b(tablet|ipad)\b/i.test(prompt);
  const mobile = !tablet && /\b(mobile|ios|android|phone)\b/i.test(prompt);
  const template = tablet ? 'tablet' : mobile ? 'mobile' : 'desktop';
  const artifact = createArtifact(template, promptTitle(prompt, 'UI wireframe'), true);
  artifact.metadata.createdBy = 'agent';
  artifact.metadata.updatedBy = 'agent';
  artifact.metadata.prompt = prompt.trim();

  const archetype = internalToolArchetype(prompt);
  if (archetype !== 'generic') {
    const subject = extractPromptSubject(prompt);
    const defaultTerms = DEFAULT_DOMAIN_TERMS[archetype];
    const overlapsDefault = subject !== null && subject.split(' ').some((word) => defaultTerms.includes(word) || defaultTerms.includes(singularize(word)));
    const spec = subject && !overlapsDefault ? adaptSpecToSubject(TOOL_SPECS[archetype], archetype, subject) : TOOL_SPECS[archetype];
    renderInternalTool(artifact, spec);
    return artifact;
  }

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

function renderInternalTool(artifact: Artifact, spec: ToolSpec): void {
  const template = artifact.template;
  const mobile = template === 'mobile';
  const tablet = template === 'tablet';
  const width = mobile ? 390 : tablet ? 834 : 1440;
  const margin = mobile ? 16 : tablet ? 24 : 64;
  const headerRegion = artifact.nodes.find((node) => node.source === 'template' && node.role === 'navigation.header');
  const contentRegion = artifact.nodes.find((node) => node.source === 'template' && node.role.startsWith('content'));
  const headerParent = headerRegion?.id ?? null;
  const contentParent = contentRegion?.id ?? null;

  const add = (role: string, label: string, x: number, y: number, w: number, h: number, primitive: 'box' | 'text' = 'box', parentId: string | null = contentParent) => {
    const node = makeNode(allocateNodeId(artifact), primitive, { x, y, width: w, height: h }, {
      role,
      label,
      parentId,
      source: 'agent',
      confidence: 0.82
    });
    artifact.nodes.push(node);
    return node;
  };
  const connect = (from: { id: string; bounds: { x: number; y: number; width: number; height: number } }, to: { id: string; bounds: { x: number; y: number; width: number; height: number } }, role: string, label: string) => {
    artifact.edges.push(makeEdge(allocateEdgeId(artifact), 'arrow',
      { x: from.bounds.x + from.bounds.width, y: from.bounds.y + from.bounds.height / 2 },
      { x: to.bounds.x, y: to.bounds.y + to.bounds.height / 2 },
      { role, label, fromId: from.id, toId: to.id, source: 'agent', confidence: 0.8 }
    ));
  };

  const titleY = mobile ? 12 : tablet ? 18 : 52;
  const titleWidth = mobile ? width - margin * 2 : tablet ? 280 : Math.min(560, Math.max(320, artifact.title.length * 9 + 24));
  add('doc.title', artifact.title, margin, titleY, titleWidth, mobile ? 24 : 28, 'text', headerParent);
  if (!mobile) {
    add('input', spec.searchHint, tablet ? 320 : 460, titleY - 4, tablet ? 300 : 420, 40, 'box', headerParent);
    add('badge', spec.badge, width - margin - 150, titleY - 4, 150, 40, 'box', headerParent);
  }

  if (mobile) {
    let y = 64;
    add('input', spec.searchHint, margin, y, width - margin * 2, 40);
    y += 52;
    const chipW = Math.floor((width - margin * 2 - 16) / 3);
    spec.navItems.forEach((item, index) => {
      add('navigation.item', item, margin + index * (chipW + 8), y, chipW, 36);
    });
    y += 48;
    const listPanel = add('list', spec.listTitle, margin, y, width - margin * 2, 40 + spec.items.length * 64);
    add('doc.title', spec.listTitle, margin + 12, y + 10, width - margin * 2 - 24, 20, 'text', listPanel.id);
    spec.items.forEach((item, index) => {
      add('card', item, margin + 12, y + 40 + index * 64, width - margin * 2 - 24, 56, 'box', listPanel.id);
    });
    y += 52 + spec.items.length * 64;
    const detailPanel = add('content.panel', spec.detailTitle, margin, y, width - margin * 2, 300);
    add('doc.title', spec.detailHeading, margin + 12, y + 12, width - margin * 2 - 24, 24, 'text', detailPanel.id);
    add('text.block', spec.detailBody, margin + 12, y + 44, width - margin * 2 - 24, 64, 'text', detailPanel.id);
    spec.fields.forEach((field, index) => {
      add(spec.fieldRole ?? 'dropdown', field, margin + 12, y + 118 + index * 48, width - margin * 2 - 24, 40, 'box', detailPanel.id);
    });
    const actionY = y + 126 + spec.fields.length * 48;
    spec.actions.slice(0, 2).forEach((action, index) => {
      add('button', action, margin + 12 + index * (Math.floor((width - margin * 2 - 36) / 2) + 12), actionY, Math.floor((width - margin * 2 - 36) / 2), 40, 'box', detailPanel.id);
    });
    const firstItem = artifact.nodes.find((node) => node.role === 'card' && node.parentId === listPanel.id);
    const firstAction = artifact.nodes.find((node) => node.role === 'button');
    if (firstItem) connect(firstItem, detailPanel, 'ui.selects', '');
    if (firstAction) connect(firstAction, detailPanel, 'ui.updates', '');
    return;
  }

  const top = tablet ? 88 : 120;
  const sideW = tablet ? 160 : 192;
  const sidebarHeight = 20 + spec.navItems.length * 48 + 16;
  const sidebar = add('navigation.sidebar', '', margin, top, sideW, sidebarHeight);
  spec.navItems.forEach((item, index) => {
    add('navigation.item', item, margin + 12, top + 20 + index * 48, sideW - 24, 40, 'box', sidebar.id);
  });

  const mainX = margin + sideW + 24;
  const mainW = width - margin - mainX;
  let panelY = top;
  if (spec.metrics.length > 0) {
    const metricW = Math.floor((mainW - 32) / 3);
    spec.metrics.forEach((metric, index) => {
      add('card', metric, mainX + index * (metricW + 16), panelY, metricW, 72);
    });
    panelY += 88;
  }

  const columnarBoard = spec.stages.length >= 3 && spec.items.length > spec.stages.length;
  if (spec.stages.length > 0 && !columnarBoard) {
    const stepW = Math.floor((mainW - (spec.stages.length - 1) * 10) / spec.stages.length);
    spec.stages.forEach((stage, index) => {
      add('card', stage, mainX + index * (stepW + 10), panelY, stepW, 36);
    });
    panelY += 48;
  }
  const hasSide = !tablet && !columnarBoard;
  const listW = tablet ? Math.floor(mainW * 0.42) : columnarBoard ? 620 : 340;
  const sideWPanel = hasSide ? 240 : 0;
  const detailW = mainW - listW - sideWPanel - (hasSide ? 48 : 24);
  const panelH = 500;

  const listPanel = add('list', spec.listTitle, mainX, panelY, listW, panelH);
  add('doc.title', spec.listTitle, mainX + 12, panelY + 10, listW - 24, 20, 'text', listPanel.id);
  let itemY = panelY + 40;
  const columnar = spec.stages.length >= 3 && spec.items.length > spec.stages.length;
  const itemNodes: Array<ReturnType<typeof add>> = [];
  if (columnar) {
    const colW = Math.floor((listW - 24 - (spec.stages.length - 1) * 10) / spec.stages.length);
    spec.stages.forEach((stage, colIndex) => {
      const colX = mainX + 12 + colIndex * (colW + 10);
      const column = add('section', '', colX, itemY, colW, panelH - 52, 'box', listPanel.id);
      add('doc.title', stage, colX + 8, itemY + 8, colW - 16, 20, 'text', column.id);
      spec.items.filter((_, itemIndex) => itemIndex % spec.stages.length === colIndex).forEach((item, rowIndex) => {
        itemNodes.push(add('card', item, colX + 6, itemY + 44 + rowIndex * 78, colW - 12, 70, 'box', listPanel.id));
      });
    });
  } else {
    for (const [index, item] of spec.items.entries()) {
      itemNodes.push(add('card', item, mainX + 12, itemY + index * 76, listW - 24, 68, 'box', listPanel.id));
    }
  }

  const detailX = mainX + listW + 24;
  const detailPanel = add('content.panel', spec.detailTitle, detailX, panelY, detailW, panelH);
  add('doc.title', spec.detailHeading, detailX + 16, panelY + 14, detailW - 32, 26, 'text', detailPanel.id);
  add('text.block', spec.detailBody, detailX + 16, panelY + 52, detailW - 32, 72, 'text', detailPanel.id);
  spec.fields.forEach((field, index) => {
    add(spec.fieldRole ?? 'dropdown', field, detailX + 16, panelY + 138 + index * 50, Math.min(260, detailW - 32), 40, 'box', detailPanel.id);
  });
  const actionY = panelY + panelH - 64;
  const actionNodes: Array<ReturnType<typeof add>> = [];
  const actionLane = detailW - 32;
  const widths = spec.actions.map((action) => Math.min(actionLane, Math.max(88, action.length * 7 + 32)));
  const rows: number[][] = [[]];
  let rowWidth = 0;
  widths.forEach((actionWidth, index) => {
    if (rowWidth + actionWidth > actionLane && rows[rows.length - 1].length > 0) {
      rows.push([]);
      rowWidth = 0;
    }
    rows[rows.length - 1].push(index);
    rowWidth += actionWidth + 8;
  });
  const firstRowY = actionY - (rows.length - 1) * 52;
  rows.forEach((row, rowIndex) => {
    let actionX = detailX + 16;
    for (const index of row) {
      actionNodes.push(add('button', spec.actions[index], actionX, firstRowY + rowIndex * 52, widths[index], 44, 'box', detailPanel.id));
      actionX += widths[index] + 8;
    }
  });

  let sidePanel: ReturnType<typeof add> | null = null;
  if (hasSide) {
    const sideX = detailX + detailW + 24;
    const panel = add('section', spec.sideTitle, sideX, panelY, sideWPanel, panelH);
    sidePanel = panel;
    add('doc.title', spec.sideTitle, sideX + 12, panelY + 12, sideWPanel - 24, 22, 'text', panel.id);
    spec.sideItems.forEach((item, index) => {
      add(index === 0 ? 'text.block' : 'card', item, sideX + 12, panelY + 48 + index * 72, sideWPanel - 24, 60, index === 0 ? 'text' : 'box', panel.id);
    });
  }

  if (itemNodes[0]) connect(itemNodes[0], detailPanel, 'ui.selects', '');
  if (sidePanel) connect(detailPanel, sidePanel, 'ui.displays', '');
  if (actionNodes[0]) connect(actionNodes[0], detailPanel, 'ui.updates', '');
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
