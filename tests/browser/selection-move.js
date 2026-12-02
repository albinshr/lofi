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

  const imported = await host.importScene({
    title: 'Selection move',
    nodes: [
      { id: 'one', role: 'box', label: 'One', x: 20, y: 20, width: 120, height: 60 },
      { id: 'two', role: 'box', label: 'Two', x: 180, y: 20, width: 120, height: 60 },
      { id: 'three', role: 'box', label: 'Three', x: 340, y: 20, width: 120, height: 60 }
    ]
  });
  check(imported.ok, `selection fixture import failed: ${imported.message}`);
  await settle();

  document.querySelector('[aria-label="Select (V)"]').click();
  await settle();
  Element.prototype.setPointerCapture = function setPointerCapture() {};

  const viewport = document.querySelector('.canvas-viewport');
  const centerOf = (id) => {
    const element = document.querySelector(`[data-node-id="${id}"]`);
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, element };
  };
  const pointer = (target, type, x, y, shiftKey = false) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y,
      shiftKey
    }));
  };
  const clickNode = async (id, shiftKey = false) => {
    const target = centerOf(id);
    pointer(target.element, 'pointerdown', target.x, target.y, shiftKey);
    pointer(viewport, 'pointerup', target.x, target.y, shiftKey);
    await settle();
  };

  await clickNode('one');
  await clickNode('two', true);
  const before = Object.fromEntries(scene().nodes.map(node => [node.id, { ...node.bounds }]));
  const cameraZoom = host.viewport().camera.zoom;
  const start = centerOf('one');
  const dxScreen = 60;
  const dyScreen = 30;
  pointer(start.element, 'pointerdown', start.x, start.y);
  await settle();
  pointer(viewport, 'pointermove', start.x + dxScreen, start.y + dyScreen);
  pointer(viewport, 'pointerup', start.x + dxScreen, start.y + dyScreen);
  await settle();

  const after = Object.fromEntries(scene().nodes.map(node => [node.id, { ...node.bounds }]));
  const dx = dxScreen / cameraZoom;
  const dy = dyScreen / cameraZoom;
  for (const id of ['one', 'two']) {
    check(Math.abs(after[id].x - (before[id].x + dx)) < 1, `${id} moved x ${after[id].x - before[id].x}, expected ${dx}`);
    check(Math.abs(after[id].y - (before[id].y + dy)) < 1, `${id} moved y ${after[id].y - before[id].y}, expected ${dy}`);
  }
  check(Math.abs(after.three.x - before.three.x) < 0.001 && Math.abs(after.three.y - before.three.y) < 0.001, 'unselected node moved during multi-selection drag');

  if (failures.length) throw new Error(failures.join('; '));
  return 'selection-move regression checks passed';
})()
