// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const waitFor = async (predicate) => {
    const start = Date.now();
    while (!predicate()) {
      if (Date.now() - start > 1500) return false;
      await settle();
    }
    return true;
  };
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('lofi.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };

  const text = [
    '!wf 1',
    'a|drop1|ui-wireframe|mobile|draft|0|Dropped Scene',
    'n|cta|box|24|760|160|44|button|Drop import||'
  ].join('\n');
  const transfer = new DataTransfer();
  transfer.items.add(new File([text], 'dropped.wf', { type: 'text/plain' }));
  const viewport = document.querySelector('.canvas-viewport');
  viewport.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  viewport.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  await waitFor(() => scene().title === 'Dropped Scene');

  const artifact = scene();
  check(artifact.title === 'Dropped Scene', `drop title mismatch: ${artifact.title}`);
  check(artifact.nodes.length === 1, `drop node count ${artifact.nodes.length}, expected 1`);
  check(artifact.nodes[0]?.label === 'Drop import', `drop label mismatch: ${artifact.nodes[0]?.label}`);
  check(window.lofiHost.sceneWf().includes('n|cta|box|24|760|160|44|button|Drop import||'), 'dropped scene did not round-trip through sceneWf');

  if (failures.length) throw new Error(failures.join('; '));
  return 'wf-file-drop regression checks passed';
})()
