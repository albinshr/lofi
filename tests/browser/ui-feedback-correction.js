// Run with tests/browser/run.mjs on a fresh board.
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

  const generated = await host.generate('customer support console for ticket triage');
  check(generated.ok, `generation failed: ${generated.message}`);
  await settle();
  const sectionId = scene().nodes.find(node => node.role === 'section')?.id;
  check(Boolean(sectionId), 'generated console missing context section');

  const staged = await host.refine('remove the customer context panel');
  check(staged.ok, `refinement did not stage: ${staged.message}`);
  await settle();
  const panel = document.querySelector('.preview-panel');
  check(Boolean(panel), 'no visible preview for UI correction');
  check(panel?.textContent.includes('Recognized input'), 'preview missing recognized input');
  check(panel?.textContent.includes('remove'), 'preview missing removal action');
  check(scene().nodes.some(node => node.id === sectionId), 'preview mutated the scene before apply');

  buttonByText('Apply preview')?.click();
  await settle();
  check(!scene().nodes.some(node => node.id === sectionId), 'context section still present after apply');
  check(scene().nodes.every(node => node.parentId !== sectionId), 'orphaned children left after cascade removal');
  check(history()?.versions?.length === 2, `version count ${history()?.versions?.length}, expected 2 after applied correction`);

  const moved = await host.refine('move the search below the review queue');
  check(moved.ok, `move refinement did not stage: ${moved.message}`);
  await settle();
  buttonByText('Apply preview')?.click();
  await settle();
  const search = scene().nodes.find(node => node.role === 'input');
  const list = scene().nodes.find(node => node.role === 'list');
  check(search.bounds.y >= list.bounds.y + list.bounds.height, `search y ${search.bounds.y} not below queue bottom ${list.bounds.y + list.bounds.height}`);

  const silent = await host.refine('remove the dropdown');
  check(silent.ok, 'ambiguous refinement should still stage a no-op preview');
  await settle();
  const cancel = buttonByText('Cancel') ?? buttonByText('Cancel preview');
  cancel?.click();
  await settle();
  const beforeCount = scene().nodes.length;
  check(beforeCount > 0, 'scene corrupted after ambiguous no-op preview');

  const closeBefore = scene().nodes.find(node => node.role === 'button' && node.label === 'Close');
  const listBefore = scene().nodes.find(node => node.role === 'list');
  const compound = await host.refine('remove the close button and make the review queue taller');
  check(compound.ok, `compound refinement did not stage: ${compound.message}`);
  await settle();
  buttonByText('Apply preview')?.click();
  await settle();
  check(!scene().nodes.some(node => node.id === closeBefore?.id), 'compound removal missing after apply');
  const listAfter = scene().nodes.find(node => node.id === listBefore?.id);
  check(listAfter && listBefore && listAfter.bounds.height > listBefore.bounds.height, 'compound resize missing after apply');

  const cardHeights = scene().nodes.filter(node => node.role === 'card').map(node => ({ id: node.id, height: node.bounds.height }));
  const plural = await host.refine('make the cards taller');
  check(plural.ok, `plural refinement did not stage: ${plural.message}`);
  await settle();
  buttonByText('Apply preview')?.click();
  await settle();
  const unchanged = cardHeights.filter(entry => scene().nodes.find(node => node.id === entry.id)?.bounds.height === entry.height);
  check(unchanged.length === 0, `plural resize left ${unchanged.length} cards unchanged`);

  const edgesBefore = scene().edges.length;
  const connectStage = await host.refine('connect the escalations to the review queue');
  check(connectStage.ok, `connect refinement did not stage: ${connectStage.message}`);
  await settle();
  buttonByText('Apply preview')?.click();
  await settle();
  check(scene().edges.length === edgesBefore + 1, `connect apply did not add an edge: ${scene().edges.length} vs ${edgesBefore}`);

  const buttonNode = scene().nodes.find(node => node.role === 'button');
  const listNode = scene().nodes.find(node => node.role === 'list');
  const reparent = await host.refine(`move the ${buttonNode?.label ?? 'assign'} button into the review queue`);
  check(reparent.ok, `reparent refinement did not stage: ${reparent.message}`);
  await settle();
  buttonByText('Apply preview')?.click();
  await settle();
  const reparented = scene().nodes.find(node => node.id === buttonNode?.id);
  check(reparented?.parentId === listNode?.id, `reparented button parent ${reparented?.parentId}, expected ${listNode?.id}`);

  const detailPanel = scene().nodes.find(node => node.role === 'content.panel');
  const observational = await host.refine('the detail panel is too narrow');
  check(observational.ok, `observational refinement did not stage: ${observational.message}`);
  await settle();
  buttonByText('Apply preview')?.click();
  await settle();
  const widenedPanel = scene().nodes.find(node => node.id === detailPanel?.id);
  check(widenedPanel && detailPanel && widenedPanel.bounds.width > detailPanel.bounds.width, `observational resize missing: ${widenedPanel?.bounds.width} vs ${detailPanel?.bounds.width}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'ui-feedback-correction regression checks passed';
})()
