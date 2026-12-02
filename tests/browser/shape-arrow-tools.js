// Exercises the explicit Shape and Arrow toolbar tools through real pointer input.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('lofi.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const canvas = document.querySelector('.canvas-viewport');
  const svg = document.querySelector('[data-lofi-scene="true"]');
  Element.prototype.setPointerCapture = function setPointerCapture() {};
  Element.prototype.releasePointerCapture = function releasePointerCapture() {};
  const screenPoint = (world) => {
    const view = window.lofiHost.viewport();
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
      pointerId: 8,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: point.x,
      clientY: point.y
    }));
  };
  const drag = async (points) => {
    const first = screenPoint(points[0]);
    pointer(svg, 'pointerdown', first, 1);
    for (const point of points.slice(1)) {
      pointer(canvas, 'pointermove', screenPoint(point), 1);
      await settle();
    }
    pointer(canvas, 'pointerup', screenPoint(points.at(-1)));
    await settle();
  };
  const rectangleStroke = (x, y, width, height) => [
    { x, y }, { x: x + width / 2, y }, { x: x + width, y },
    { x: x + width, y: y + height / 2 }, { x: x + width, y: y + height },
    { x: x + width / 2, y: y + height }, { x, y: y + height },
    { x, y: y + height / 2 }, { x, y }
  ];

  check(document.querySelector('[aria-label="Shape (D)"]')?.ariaPressed === 'true', 'Shape is not the default tool');
  document.querySelector('[aria-label="Arrow (A)"]').click();
  await settle();
  await drag([{ x: -220, y: -160 }, { x: -80, y: -160 }]);
  const arrow = scene().edges.at(-1);
  check(arrow?.kind === 'arrow', `arrow tool created ${arrow?.kind}, expected arrow`);
  check(!arrow?.fromId && !arrow?.toId, 'empty-space arrow should remain floating');

  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  await drag(rectangleStroke(-20, -120, 160, 100));
  const box = scene().nodes.at(-1);
  check(box?.primitive === 'box' && (box?.role ?? 'unknown') === 'unknown', `rectangle became ${box?.primitive}/${box?.role}, expected box/unknown`);

  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  await drag(rectangleStroke(220, -120, 20, 20));
  const checkbox = scene().nodes.at(-1);
  check(checkbox?.role === 'checkbox' && checkbox?.state === 'unchecked', `small square became ${checkbox?.role}/${checkbox?.state}, expected checkbox/unchecked`);

  document.querySelector('[aria-label="Select (V)"]').click();
  await settle();
  const center = screenPoint({ x: checkbox.bounds.x + checkbox.bounds.width / 2, y: checkbox.bounds.y + checkbox.bounds.height / 2 });
  const target = document.elementFromPoint(center.x, center.y) || svg;
  pointer(target, 'pointerdown', center, 1);
  pointer(canvas, 'pointerup', center);
  await settle();
  const toggled = scene().nodes.find(node => node.id === checkbox.id);
  check(toggled?.state === 'checked', `checkbox click produced state ${toggled?.state}, expected checked`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'shape and arrow tool regression checks passed';
})()
