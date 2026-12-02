// Canonical internal-tool correction proof. Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const history = () => JSON.parse(localStorage.getItem('wireframe.version-history.v1'));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const buttonByText = label => [...document.querySelectorAll('button')].find(entry => entry.textContent === label);
  const buttonByAria = label => document.querySelector(`[aria-label="${label}"]`);

  const draft = {
    title: 'Support console review queue',
    kind: 'ui-wireframe',
    template: 'desktop',
    nodes: [
      { id: 'screen', primitive: 'group', role: 'screen.desktop', label: 'Support console', x: 0, y: 0, width: 1440, height: 900, zIndex: 1 },
      { id: 'chrome', role: 'browser.chrome', label: 'Support console — operations', x: 0, y: 0, width: 1440, height: 40, zIndex: 2, parentId: 'screen' },
      { id: 'header', role: 'navigation.header', label: '', x: 0, y: 40, width: 1440, height: 64, zIndex: 2, parentId: 'screen' },
      { id: 'brand', primitive: 'text', role: 'doc.title', label: 'Support console', x: 24, y: 52, width: 180, height: 32, parentId: 'screen' },
      { id: 'search', role: 'input', label: 'Search tickets, customers, IDs', x: 264, y: 52, width: 420, height: 40, parentId: 'screen' },
      { id: 'openCount', role: 'card', label: '18 open', x: 1216, y: 52, width: 160, height: 40, parentId: 'screen' },
      { id: 'sidebar', role: 'navigation.sidebar', label: '', x: 0, y: 104, width: 224, height: 716, zIndex: 2, parentId: 'screen' },
      { id: 'navAll', role: 'navigation.item', label: 'All open', x: 16, y: 124, width: 192, height: 40, parentId: 'screen' },
      { id: 'navReview', role: 'navigation.item', label: 'Review queue', x: 16, y: 172, width: 192, height: 40, parentId: 'screen' },
      { id: 'navEscalations', role: 'navigation.item', label: 'Escalations', x: 16, y: 220, width: 192, height: 40, parentId: 'screen' },
      { id: 'queuePanel', role: 'list', label: 'Review queue', x: 240, y: 120, width: 400, height: 660, zIndex: 2, parentId: 'screen' },
      { id: 'queueTitle', primitive: 'text', role: 'doc.title', label: 'Review queue', x: 256, y: 136, width: 180, height: 24, parentId: 'screen' },
      { id: 'ticket1', role: 'card', label: 'TCK-1042 · Invoice discrepancy', x: 256, y: 168, width: 368, height: 92, parentId: 'screen' },
      { id: 'ticket2', role: 'card', label: 'TCK-1043 · SSO login loop', x: 256, y: 276, width: 368, height: 92, parentId: 'screen' },
      { id: 'ticket3', role: 'card', label: 'TCK-1044 · Export missing rows', x: 256, y: 384, width: 368, height: 92, parentId: 'screen' },
      { id: 'detailPanel', role: 'content.panel', label: 'Ticket detail', x: 664, y: 120, width: 456, height: 660, zIndex: 2, parentId: 'screen' },
      { id: 'subject', primitive: 'text', role: 'doc.title', label: 'Invoice discrepancy', x: 688, y: 148, width: 300, height: 32, parentId: 'screen' },
      { id: 'priority', role: 'dropdown', label: 'High', x: 996, y: 148, width: 100, height: 36, parentId: 'screen' },
      { id: 'description', primitive: 'text', role: 'text.block', label: 'Customer reports a duplicated invoice line after the annual plan renewal.', x: 688, y: 196, width: 408, height: 96, parentId: 'screen' },
      { id: 'ownerSelect', role: 'dropdown', label: 'Owner: Unassigned', x: 688, y: 420, width: 180, height: 40, parentId: 'screen' },
      { id: 'tier2Target', role: 'card', label: 'Tier 2 support', x: 884, y: 420, width: 188, height: 40, parentId: 'screen' },
      { id: 'assignBtn', role: 'button', label: 'Assign', x: 688, y: 704, width: 128, height: 44, parentId: 'screen' },
      { id: 'escalateBtn', role: 'button', label: 'Escalate', x: 832, y: 704, width: 176, height: 44, parentId: 'screen' },
      { id: 'closeBtn', role: 'button', label: 'Close', x: 1024, y: 704, width: 72, height: 44, parentId: 'screen' },
      { id: 'contextPanel', role: 'section', label: 'Customer context', x: 1144, y: 120, width: 232, height: 660, zIndex: 2, parentId: 'screen' },
      { id: 'customerName', primitive: 'text', role: 'doc.title', label: 'Acme Manufacturing', x: 1160, y: 148, width: 184, height: 28, parentId: 'screen' },
      { id: 'customerMeta', primitive: 'text', role: 'text.block', label: 'Enterprise plan\nUS-East · 14 seats', x: 1160, y: 188, width: 184, height: 80, parentId: 'screen' },
      { id: 'sla', role: 'card', label: 'SLA 02:14 remaining', x: 1160, y: 296, width: 184, height: 44, parentId: 'screen' },
      { id: 'historyCard', role: 'card', label: 'Recent tickets\nBilling export · SSO access', x: 1160, y: 356, width: 184, height: 140, parentId: 'screen' }
    ],
    edges: [
      { id: 'selectFlow', kind: 'arrow', role: 'ui.selects', label: 'opens ticket', fromId: 'ticket1', toId: 'detailPanel' },
      { id: 'contextFlow', kind: 'arrow', role: 'ui.displays', label: 'customer context', fromId: 'detailPanel', toId: 'contextPanel' },
      { id: 'assignFlow', kind: 'arrow', label: '', from: { x: 724, y: 692 }, to: { x: 764, y: 474 } },
      { id: 'escalateFlow', kind: 'arrow', label: '', from: { x: 920, y: 692 }, to: { x: 972, y: 474 } }
    ]
  };

  const imported = await host.importScene(draft);
  check(imported.ok, `draft import failed: ${imported.message}`);
  await settle();
  check(scene().title === 'Support console review queue', 'draft title missing after import');
  check(scene().nodes.some(node => node.id === 'queuePanel' && node.role === 'list'), 'draft missing queue list');
  check(scene().nodes.some(node => node.id === 'detailPanel' && node.role === 'content.panel'), 'draft missing detail panel');
  check(scene().nodes.some(node => node.id === 'contextPanel'), 'draft missing customer context panel');
  check(scene().edges.filter(edge => !edge.fromId && !edge.toId).length === 2, 'draft should start with two floating correction arrows');
  check(scene().nodes.every(node => (!node.style?.stroke || node.style.stroke === 'ink') && (!node.style?.fill || node.style.fill === 'paper')), 'draft does not preserve grayscale token semantics');
  check(history()?.activeVersionId === 'v1', 'draft did not commit as v1');

  Element.prototype.setPointerCapture = function setPointerCapture() {};
  const viewport = document.querySelector('.canvas-viewport');
  const centerOf = (id) => {
    const element = document.querySelector(`[data-node-id="${id}"]`);
    const rect = element?.getBoundingClientRect();
    return element && rect ? { element, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  };
  const pointer = (target, type, x, y) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 11,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y
    }));
  };
  const clickNode = async (id) => {
    const target = centerOf(id);
    check(Boolean(target), `rendered node ${id} missing`);
    if (!target) return;
    pointer(target.element, 'pointerdown', target.x, target.y);
    pointer(viewport, 'pointerup', target.x, target.y);
    await settle();
  };
  const renameSelected = async (value) => {
    const input = document.querySelector('.selection-context input[aria-label="Label"]');
    check(Boolean(input), 'selection label editor missing');
    if (!input) return;
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.blur();
    await settle();
  };

  document.querySelector('[aria-label="Select (V)"]').click();
  await settle();
  await clickNode('escalateBtn');
  await renameSelected('Escalate to Tier 2');
  const correctedRev = scene().rev;
  check(scene().nodes.find(node => node.id === 'escalateBtn')?.label === 'Escalate to Tier 2', 'user-style label correction did not commit');
  check(correctedRev === 1, `user correction rev ${correctedRev}, expected 1`);
  check(scene().metadata.updatedBy !== 'agent', 'user correction did not preserve user provenance');

  const correctionPatch = {
    baseRev: correctedRev,
    ops: [
      { op: 'connect', edge: 'assignFlow', from: 'assignBtn', to: 'ownerSelect' },
      { op: 'set', id: 'assignFlow', field: 'role', value: 'ui.assigns' },
      { op: 'set', id: 'assignFlow', field: 'label', value: 'assigns owner' },
      { op: 'connect', edge: 'escalateFlow', from: 'escalateBtn', to: 'tier2Target' },
      { op: 'set', id: 'escalateFlow', field: 'role', value: 'ui.escalates' },
      { op: 'set', id: 'escalateFlow', field: 'label', value: 'escalates to tier 2' }
    ]
  };
  const staged = await host.stagePatch(correctionPatch, {
    recognizedInput: [
      'user renamed “Escalate” to “Escalate to Tier 2”',
      'two floating correction arrows near the ticket actions'
    ],
    inferredActions: [
      'connect the assignment arrow from Assign to Owner',
      'connect the escalation arrow from Escalate to Tier 2 support',
      'label both flows with conservative ui semantics'
    ],
    affectedTargets: ['assignBtn', 'ownerSelect', 'assignFlow', 'escalateBtn', 'tier2Target', 'escalateFlow'],
    uncertainty: ['the exact assignee is not specified; the patch records flow semantics only'],
    confidence: 0.84,
    note: 'connect assignment and escalation corrections'
  });
  check(staged.ok, `agent patch did not stage: ${staged.message}`);
  await settle();
  const previewPanel = document.querySelector('.preview-panel');
  check(Boolean(previewPanel), 'staged patch did not show a visible preview');
  check(previewPanel?.textContent.includes('Recognized input'), 'preview missing recognized input section');
  check(previewPanel?.textContent.includes('Escalate to Tier 2'), 'preview missing recognized user correction');
  check(previewPanel?.textContent.includes('assignFlow'), 'preview missing affected targets');
  check(scene().rev === correctedRev, `visible preview mutated rev from ${correctedRev} to ${scene().rev}`);
  check(!scene().edges.find(edge => edge.id === 'escalateFlow')?.fromId, 'preview connected the escalation edge before apply');
  check(host.summary().preview?.patchOps === 6, 'summary does not expose the staged six-op patch');

  buttonByText('Apply preview')?.click();
  await settle();
  check(!document.querySelector('.preview-panel'), 'preview panel remained after apply');
  const applied = scene();
  const assignFlow = applied.edges.find(edge => edge.id === 'assignFlow');
  const escalateFlow = applied.edges.find(edge => edge.id === 'escalateFlow');
  check(assignFlow?.fromId === 'assignBtn' && assignFlow?.toId === 'ownerSelect', 'applied patch did not connect assignment flow');
  check(assignFlow?.role === 'ui.assigns' && assignFlow?.label === 'assigns owner', 'applied patch missing assignment semantics');
  check(escalateFlow?.fromId === 'escalateBtn' && escalateFlow?.toId === 'tier2Target', 'applied patch did not connect escalation flow');
  check(escalateFlow?.role === 'ui.escalates' && escalateFlow?.label === 'escalates to tier 2', 'applied patch missing escalation semantics');
  check(applied.rev === 2, `applied correction rev ${applied.rev}, expected 2`);
  check(history()?.versions.length === 3, `expected v1/v2/v3 after checkpoint and apply, got ${history()?.versions.length}`);
  check(history()?.activeVersionId === 'v3', `applied correction active version ${history()?.activeVersionId}, expected v3`);
  check(history()?.versions[1]?.note === 'Working copy checkpoint', 'user correction was not checkpointed as an immutable version');

  buttonByAria('Previous version').click();
  await settle();
  check(history()?.activeVersionId === 'v2', 'previous version did not activate user-correction checkpoint v2');
  check(!scene().edges.find(edge => edge.id === 'escalateFlow')?.fromId, 'v2 should still show the floating pre-patch escalation arrow');
  buttonByAria('Previous version').click();
  await settle();
  check(history()?.activeVersionId === 'v1', 'second previous navigation did not activate generated draft v1');
  check(scene().nodes.find(node => node.id === 'escalateBtn')?.label === 'Escalate', 'v1 did not restore the generated draft label');
  buttonByAria('Next version').click();
  await settle();
  buttonByAria('Next version').click();
  await settle();
  check(history()?.activeVersionId === 'v3', 'forward navigation did not return to corrected v3');
  check(scene().nodes.find(node => node.id === 'escalateBtn')?.label === 'Escalate to Tier 2', 'v3 did not preserve the user label correction');

  const compareButton = buttonByAria('Compare with previous version');
  compareButton.click();
  await settle();
  check(compareButton.ariaPressed === 'true' && host.summary().compare.side === 'previous', 'compare did not show the previous version first');
  compareButton.click();
  await settle();
  check(host.summary().compare.side === 'current', 'compare did not cycle to the current version');
  compareButton.click();
  await settle();
  check(host.summary().compare.mode === false, 'compare did not close after cycling');

  buttonByAria('Approve version').click();
  await settle();
  check(history()?.approvedVersionId === 'v3', `approved version ${history()?.approvedVersionId}, expected v3`);
  check(host.summary().versions.workingCopyMatchesApproved === true, 'approved working copy is not clean');
  const handoff = await host.implementationHandoff();
  check(handoff.ok, `approved implementation handoff failed: ${handoff.message}`);
  check(handoff.markdown?.includes('Approved version: v3 · rev 2'), 'handoff missing approved v3 rev 2');
  check(handoff.markdown?.includes('Escalate to Tier 2'), 'handoff missing the preserved user label');
  check(handoff.markdown?.includes('e|escalateFlow|arrow|escalateBtn|tier2Target|ui.escalates|escalates to tier 2'), 'handoff .wf missing connected escalation flow');
  check(handoff.markdown?.includes('- None recorded.'), 'handoff unexpectedly reports unresolved questions');

  await clickNode('closeBtn');
  await renameSelected('Resolve');
  check(scene().nodes.find(node => node.id === 'closeBtn')?.label === 'Resolve', 'post-approval edit did not commit');
  check(host.summary().versions.workingCopyMatchesApproved === false, 'unapproved edit did not dirty the approved working copy');
  const refused = await host.implementationHandoff();
  check(!refused.ok && refused.message.includes('unapproved changes'), `dirty implementation handoff was not refused: ${refused.message}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'internal-tool correction proof passed';
})()
