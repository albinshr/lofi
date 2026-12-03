// Run in a disposable browser on wireframe, e.g. agent-browser --session ID eval --stdin < tests/browser/connections.js
// Exercises connector drawing through real pointer input, not the geometry helpers in isolation.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const canvas = document.querySelector('.canvas-viewport');
  const svg = document.querySelector('[data-wireframe-scene="true"]');
  Element.prototype.setPointerCapture = function setPointerCapture() {};
  Element.prototype.releasePointerCapture = function releasePointerCapture() {};

  const screenPoint = (world) => {
    const view = window.wireframeHost.viewport();
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (world.x - view.camera.x) * view.camera.zoom + view.size.width / 2,
      y: rect.top + (world.y - view.camera.y) * view.camera.zoom + view.size.height / 2
    };
  };
  const pointer = (target, type, point, buttons = 0) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: point.x,
      clientY: point.y
    }));
  };

  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const firstId = scene().nodes.at(-1).id;
  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const secondId = scene().nodes.at(-1).id;
  const first = scene().nodes.find(node => node.id === firstId);
  const second = scene().nodes.find(node => node.id === secondId);

  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  const startWorld = { x: first.bounds.x + first.bounds.width - 2, y: first.bounds.y + 260 };
  const endWorld = { x: second.bounds.x + 2, y: second.bounds.y + 260 };
  const start = screenPoint(startWorld);
  const end = screenPoint(endWorld);
  pointer(svg, 'pointerdown', start, 1);
  for (const ratio of [0.25, 0.5, 0.75, 1]) {
    pointer(canvas, 'pointermove', {
      x: start.x + (end.x - start.x) * ratio,
      y: start.y + (end.y - start.y) * ratio
    }, 1);
    await settle();
  }
  check(Boolean(document.querySelector('[data-connection-preview="true"]')), 'connection preview dots did not appear while drawing');
  check(document.querySelectorAll('[data-connection-snap-guides="true"] rect').length >= 8, 'cardinal snap guides did not appear while drawing');
  pointer(canvas, 'pointerup', end);
  await settle();

  const edge = scene().edges.at(-1);
  check(edge?.kind === 'arrow', `plain cross-screen stroke created ${edge?.kind}, expected arrow`);
  check(edge?.fromId === firstId, `edge fromId ${edge?.fromId}, expected source screen ${firstId}`);
  check(edge?.toId === secondId, `edge toId ${edge?.toId}, expected target screen ${secondId}`);
  check(edge?.fromAnchor?.x === 1 && edge?.fromAnchor?.y === 0.5, `edge fromAnchor ${JSON.stringify(edge?.fromAnchor)}, expected right cardinal anchor`);
  check(edge?.toAnchor?.x === 0 && edge?.toAnchor?.y === 0.5, `edge toAnchor ${JSON.stringify(edge?.toAnchor)}, expected left cardinal anchor`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'connection drawing regression checks passed';
})()
