export default async function exampleLoadRegression(page) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const settle = async () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const scene = async () => page.evaluate(() => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find((entry) => entry.id === activePageId).artifact;
  });
  const history = async () => page.evaluate(() => JSON.parse(localStorage.getItem('wireframe.version-history.v1') || 'null'));

  const button = page.locator('.empty-actions button', { hasText: 'Load support example' });
  check(await button.count() === 1, 'static first-run empty state is missing Load support example');
  await button.click();
  await settle();

  const artifact = await scene();
  check(artifact.title === 'Support console review queue', `example title mismatch: ${artifact.title}`);
  check((artifact.status ?? 'draft') === 'draft', `example should load as an unapproved draft, got ${artifact.status}`);
  check(artifact.nodes.length >= 20, `example node count ${artifact.nodes.length}, expected at least 20`);
  check(artifact.edges.length >= 4, `example edge count ${artifact.edges.length}, expected at least 4`);
  check(artifact.nodes.some((node) => node.id === 'ticket1' && node.role === 'card' && node.label.includes('Invoice discrepancy')), 'example missing semantic ticket card');
  check(artifact.nodes.some((node) => node.id === 'assignBtn' && node.role === 'button'), 'example missing semantic action button');
  check(artifact.edges.some((edge) => edge.id === 'escalateFlow' && edge.fromId === 'escalateBtn' && edge.toId === 'tier2Target'), 'example missing connected escalation flow');
  check(await page.locator('[data-node-id="ticket1"]').count() === 1, 'example ticket card is not rendered as inspectable semantic geometry');
  check(await page.locator('.empty-state').count() === 0, 'empty state remained visible after loading example');

  const storedHistory = await history();
  check(storedHistory?.versions?.length === 1, `example version count ${storedHistory?.versions?.length}, expected 1`);
  check(storedHistory?.approvedVersionId === null, `example should not auto-approve: ${storedHistory?.approvedVersionId}`);

  await page.reload();
  await page.waitForFunction(() => window.wireframeHost?.format === 'wireframe-host-api/v1');
  await settle();
  const reloaded = await scene();
  check(reloaded.nodes.some((node) => node.id === 'ticket1'), 'example did not persist across reload');

  if (failures.length) throw new Error(failures.join('; '));
  return 'example-load regression checks passed';
}
