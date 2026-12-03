// Exercises arrow-to-arrow snapping through real pointer input.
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
      pointerId: 11,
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

  document.querySelector('[aria-label="Arrow (A)"]').click();
  await settle();
  await drag([{ x: -320, y: -180 }, { x: -240, y: -180 }, { x: -120, y: -180 }]);
  const target = scene().edges.at(-1);
  check(target?.kind === 'arrow' && !target.fromId && !target.toId, 'target arrow was not created as a floating arrow');

  document.querySelector('[aria-label="Arrow (A)"]').click();
  await settle();
  const start = screenPoint({ x: -200, y: -80 });
  const end = screenPoint({ x: -190, y: -174 });
  pointer(svg, 'pointerdown', start, 1);
  pointer(canvas, 'pointermove', screenPoint({ x: -196, y: -128 }), 1);
  await settle();
  pointer(canvas, 'pointermove', end, 1);
  await settle();
  check(Boolean(document.querySelector('[data-connection-preview="true"] [data-connection-end="to"]')), 'arrow-to-arrow snap preview did not appear');
  pointer(canvas, 'pointerup', end);
  await settle();

  const branch = scene().edges.at(-1);
  check(branch?.toId === target.id, `branch toId ${branch?.toId}, expected target arrow ${target.id}`);
  check(Math.abs((branch?.toAnchor?.x ?? -1) - 0.65) < 0.02 && branch?.toAnchor?.y === 0, `branch anchor ${JSON.stringify(branch?.toAnchor)}, expected parametric target-edge anchor near 0.65`);
  const branchLine = document.querySelector(`[data-edge-id="${branch.id}"]`);
  check(Math.abs(Number(branchLine?.getAttribute('data-to-x')) - -190) < 0.001 && Math.abs(Number(branchLine?.getAttribute('data-to-y')) - -180) < 0.001, `branch visual end ${branchLine?.getAttribute('data-to-x')},${branchLine?.getAttribute('data-to-y')} did not snap to target arrow ink`);

  const targetHit = document.querySelector(`[data-edge-hit="${target.id}"]`);
  const moveStart = screenPoint({ x: -280, y: -180 });
  const moveEnd = screenPoint({ x: -240, y: -150 });
  pointer(targetHit, 'pointerdown', moveStart, 1);
  pointer(canvas, 'pointermove', moveEnd, 1);
  await settle();
  pointer(canvas, 'pointerup', moveEnd);
  await settle();

  const movedBranchLine = document.querySelector(`[data-edge-id="${branch.id}"]`);
  check(Math.abs(Number(movedBranchLine?.getAttribute('data-to-x')) - -150) < 0.001 && Math.abs(Number(movedBranchLine?.getAttribute('data-to-y')) - -150) < 0.001, `branch visual end ${movedBranchLine?.getAttribute('data-to-x')},${movedBranchLine?.getAttribute('data-to-y')} did not follow moved target arrow; scene ${JSON.stringify(scene().edges)} selection ${JSON.stringify(window.wireframeHost.selection())} camera ${JSON.stringify(window.wireframeHost.viewport().camera)}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'arrow-to-arrow connection regression checks passed';
})()
