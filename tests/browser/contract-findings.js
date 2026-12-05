// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const buttonByAria = label => document.querySelector(`[aria-label="${label}"]`);

  const premature = await host.implementationHandoff();
  check(!premature.ok, 'handoff succeeded before any approval; approval rules changed');

  const imported = await host.importScene({
    title: 'Support console review queue',
    template: 'desktop',
    nodes: [
      { id: 'screen', primitive: 'group', role: 'screen.desktop', label: 'Support console', x: 0, y: 0, width: 1440, height: 900 },
      { id: 'queuePanel', role: 'list', label: 'Review queue', x: 240, y: 120, width: 400, height: 660, parentId: 'screen' },
      { id: 'ticket1', role: 'card', label: 'TCK-1042 · Invoice discrepancy', x: 256, y: 168, width: 368, height: 92, parentId: 'screen' },
      { id: 'detailPanel', role: 'content.panel', label: 'Ticket detail', x: 664, y: 120, width: 456, height: 660, parentId: 'screen' },
      { id: 'assignBtn', role: 'button', label: 'Assign', x: 688, y: 704, width: 128, height: 44, parentId: 'screen' },
      { id: 'ownerSelect', role: 'dropdown', label: 'Owner: Unassigned', x: 688, y: 420, width: 180, height: 40, parentId: 'screen' },
      { id: 'mysteryBtn', role: 'button', label: '', x: 1024, y: 704, width: 72, height: 44, parentId: 'screen' }
    ],
    edges: [
      { id: 'selectFlow', kind: 'arrow', role: 'ui.selects', fromId: 'ticket1', toId: 'detailPanel' },
      { id: 'looseArrow', kind: 'arrow', label: '', from: { x: 724, y: 692 }, to: { x: 764, y: 474 } }
    ]
  });
  check(imported.ok, `import failed: ${imported.message}`);
  await settle();

  buttonByAria('Approve version')?.click();
  await settle();

  const handoff = await host.implementationHandoff();
  check(handoff.ok, `handoff failed after approval: ${handoff.message}`);
  check(Array.isArray(handoff.findings), 'machine-readable findings missing from handoff result');
  const floating = (handoff.findings || []).find(finding => finding.rule === 'floating-edge');
  check(Boolean(floating), 'floating correction arrow not reported as a finding');
  check(floating?.severity === 'high', `floating edge severity ${floating?.severity}, expected high`);
  check((floating?.targetIds || []).includes('looseArrow'), 'floating finding missing looseArrow target id');
  check(typeof floating?.suggestion === 'string' && floating.suggestion.length > 0, 'finding missing suggested correction');
  const unlabeled = (handoff.findings || []).find(finding => finding.rule === 'unlabeled-interactive');
  check((unlabeled?.targetIds || []).includes('mysteryBtn'), 'unlabeled button not reported');
  check(!(handoff.findings || []).some(finding => (finding.targetIds || []).includes('selectFlow')), 'connected flow incorrectly flagged');
  check(handoff.markdown?.includes('## Contract findings (advisory)'), 'markdown missing findings section');
  check(handoff.markdown?.includes('looseArrow'), 'markdown missing floating arrow target');
  check(handoff.markdown?.includes('do not replace canvas approval'), 'markdown missing advisory approval note');
  const order = (handoff.findings || []).map(finding => finding.severity);
  check(order.indexOf('high') <= order.lastIndexOf('high') && (order.indexOf('medium') === -1 || order.lastIndexOf('high') < order.indexOf('medium')), 'findings are not ordered by severity');

  if (failures.length) throw new Error(failures.join('; '));
  return 'contract-findings regression checks passed';
})()
