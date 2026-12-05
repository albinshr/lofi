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

  if (failures.length) throw new Error(failures.join('; '));
  return 'ui-feedback-correction regression checks passed';
})()
