// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;

  const generated = await host.generate('customer support console for ticket triage');
  check(generated.ok, `support generation failed: ${generated.message}`);
  await settle();

  const artifact = scene();
  const labels = artifact.nodes.map(node => node.label).join('\n');
  const roles = artifact.nodes.map(node => node.role);
  check(artifact.template === 'desktop', `support template mismatch: ${artifact.template}`);
  for (const role of ['navigation.sidebar', 'navigation.item', 'list', 'card', 'content.panel', 'button']) {
    check(roles.includes(role), `support artifact missing role ${role}`);
  }
  check(labels.includes('Review queue'), 'support artifact missing review queue');
  check(labels.includes('Ticket detail'), 'support artifact missing ticket detail');
  check(labels.includes('Customer context'), 'support artifact missing customer context');
  check(!labels.includes('Primary content'), 'support artifact fell back to generic skeleton');
  check(artifact.edges.length >= 3, `support edge count ${artifact.edges.length}, expected at least 3`);
  const nodeIds = new Set(artifact.nodes.map(node => node.id));
  for (const edge of artifact.edges) {
    check(nodeIds.has(edge.fromId || edge.from), `edge ${edge.id} missing source node`);
    check(nodeIds.has(edge.toId || edge.to), `edge ${edge.id} missing target node`);
  }
  for (const node of artifact.nodes) {
    const x = node.x ?? node.bounds?.x ?? 0;
    const w = node.width ?? node.bounds?.width ?? 0;
    check(x + w <= 1440.01, `node ${node.id} overflows desktop width: x+w=${x + w}`);
  }
  check(document.querySelector('.empty-state') === null, 'empty state visible after generation');

  const packet = host.packet('implement', 'summary');
  const packetText = JSON.stringify(packet);
  check(packetText.includes('Review queue'), 'agent packet does not expose the review queue semantics');
  check(packetText.includes('Ticket detail'), 'agent packet does not expose ticket detail semantics');

  if (failures.length) throw new Error(failures.join('; '));
  return 'generate-internal-tool regression checks passed';
})()
