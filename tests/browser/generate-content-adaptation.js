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

  const generated = await host.generate('IT helpdesk for employee onboarding');
  check(generated.ok, `generation failed: ${generated.message}`);
  await settle();

  const artifact = scene();
  const labels = artifact.nodes.map(node => node.label).join('\n');
  check(labels.includes('Employee Onboarding queue'), `adapted list title missing: ${labels.slice(0, 200)}`);
  check(labels.includes('employee onboarding escalation'), 'adapted item rows missing');
  check(!labels.includes('Invoice discrepancy'), 'fixture billing content leaked into onboarding prompt');
  check(!labels.includes('Acme Manufacturing'), 'fixture customer content leaked into onboarding prompt');
  check(artifact.edges.length >= 3, 'adapted artifact lost connected flow edges');
  const packet = JSON.stringify(host.packet('implement', 'summary'));
  check(packet.includes('Employee Onboarding'), 'agent packet does not expose adapted content');

  if (failures.length) throw new Error(failures.join('; '));
  return 'generate-content-adaptation regression checks passed';
})()
