// Exercises the toolbar order, explicit line tool, and remembered screen-type default.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const button = (label) => document.querySelector(`[aria-label="${label}"]`);
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find((page) => page.id === activePageId).artifact;
  };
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
      pointerId: 11,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: point.x,
      clientY: point.y
    }));
  };
  const drag = async (points) => {
    pointer(svg, 'pointerdown', screenPoint(points[0]), 1);
    for (const point of points.slice(1)) {
      pointer(canvas, 'pointermove', screenPoint(point), 1);
      await settle();
    }
    pointer(canvas, 'pointerup', screenPoint(points.at(-1)));
    await settle();
  };
  const before = (firstLabel, secondLabel) => {
    const first = button(firstLabel);
    const second = button(secondLabel);
    return Boolean(first && second && (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING));
  };

  const expectedOrder = [
    ['Fit content', 'Toggle autosnap'],
    ['Toggle autosnap', 'Select (V)'],
    ['Select (V)', 'Arrow (A)'],
    ['Arrow (A)', 'Shape (D)'],
    ['Shape (D)', 'Erase (E)'],
    ['Erase (E)', 'Text (T)'],
    ['Text (T)', 'Line (L)'],
    ['Line (L)', 'Add desktop screen'],
    ['Add desktop screen', 'Choose screen type']
  ];
  for (const [first, second] of expectedOrder) check(before(first, second), `${first} should come before ${second}`);
  check(button('Shape (D)')?.getAttribute('data-shape-variant') === 'square', 'Shape should default to Square');
  check(button('Add desktop screen')?.getAttribute('data-screen-kind') === 'desktop', 'screen tool should default to Desktop');

  button('Line (L)').click();
  await settle();
  await drag([{ x: -240, y: -180 }, { x: -80, y: -180 }]);
  const line = scene().edges.at(-1);
  check(line?.kind === 'line', `Line tool created ${line?.kind}, expected line`);

  button('Choose screen type').click();
  await settle();
  check(Boolean(document.querySelector('.screen-menu')), 'screen type dropdown did not open');
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  check(localStorage.getItem('wireframe.screen-kind') === 'mobile', `screen kind preference is ${localStorage.getItem('wireframe.screen-kind')}, expected mobile`);
  check(button('Add mobile screen')?.getAttribute('data-screen-kind') === 'mobile', 'screen tool did not remember Mobile as its default');
  check(scene().nodes.filter((node) => node.role === 'screen.mobile').length === 1, 'choosing Mobile did not insert a mobile screen');

  button('Add mobile screen').click();
  await settle();
  check(scene().nodes.filter((node) => node.role === 'screen.mobile').length === 2, 'main screen button did not reuse the remembered Mobile default');

  if (failures.length) throw new Error(failures.join('; '));
  return 'toolbar order, line tool, and screen default regression checks passed';
})()
