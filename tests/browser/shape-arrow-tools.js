// Exercises the explicit Shape and Arrow toolbar tools through real pointer input.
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

  const shapeButton = document.querySelector('[aria-label="Shape (D)"]');
  check(shapeButton?.ariaPressed === 'true', 'Shape is not the default tool');
  check(shapeButton?.getAttribute('data-shape-variant') === 'square', `default shape variant is ${shapeButton?.getAttribute('data-shape-variant')}, expected square`);
  const badgeBox = shapeButton?.querySelector('.shortcut-badge')?.getBoundingClientRect();
  check(Boolean(badgeBox && badgeBox.width > 5 && badgeBox.height > 5), 'Shape hotkey badge is not visible');
  await drag([{ x: -240, y: 80 }, { x: -160, y: 160 }]);
  const directSquare = scene().nodes.at(-1);
  check(directSquare?.primitive === 'box' && directSquare?.bounds.width === directSquare?.bounds.height, `direct drag created ${directSquare?.primitive} ${directSquare?.bounds.width}×${directSquare?.bounds.height}, expected a square box`);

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


  document.querySelector('[aria-label="Arrow (A)"]').click();
  await settle();
  const arrowStartWorld = { x: box.bounds.x + box.bounds.width - 2, y: box.bounds.y + box.bounds.height / 2 };
  const arrowEndWorld = { x: checkbox.bounds.x + 2, y: checkbox.bounds.y + checkbox.bounds.height / 2 };
  const arrowStart = screenPoint(arrowStartWorld);
  const arrowEnd = screenPoint(arrowEndWorld);
  pointer(svg, 'pointerdown', arrowStart, 1);
  pointer(canvas, 'pointermove', arrowEnd, 1);
  await settle();
  const draftEnds = await (async () => {
    const camera = window.wireframeHost.viewport().camera;
    return [...document.querySelectorAll('[data-connection-preview="true"] [data-connection-end]')].map((group) => {
      const circle = group.querySelector('circle');
      return {
        end: group.getAttribute('data-connection-end'),
        x: Number(circle.getAttribute('cx')) + camera.x,
        y: Number(circle.getAttribute('cy')) + camera.y
      };
    });
  })();
  const draftFrom = draftEnds.find((entry) => entry.end === 'from');
  const draftTo = draftEnds.find((entry) => entry.end === 'to');
  check(Boolean(draftFrom && Math.abs(draftFrom.x - (box.bounds.x + box.bounds.width)) < 0.001 && Math.abs(draftFrom.y - (box.bounds.y + box.bounds.height / 2)) < 0.001), `arrow draft from end did not snap to box right midpoint: ${JSON.stringify(draftEnds)}`);
  check(Boolean(draftTo && Math.abs(draftTo.x - checkbox.bounds.x) < 0.001 && Math.abs(draftTo.y - (checkbox.bounds.y + checkbox.bounds.height / 2)) < 0.001), `arrow draft to end did not snap to checkbox left midpoint: ${JSON.stringify(draftEnds)}`);
  pointer(canvas, 'pointerup', arrowEnd);
  await settle();
  const connectedArrow = scene().edges.at(-1);
  check(connectedArrow?.fromAnchor?.x === 1 && connectedArrow?.fromAnchor?.y === 0.5, `arrow tool fromAnchor ${JSON.stringify(connectedArrow?.fromAnchor)}, expected right cardinal anchor`);
  check(connectedArrow?.toAnchor?.x === 0 && connectedArrow?.toAnchor?.y === 0.5, `arrow tool toAnchor ${JSON.stringify(connectedArrow?.toAnchor)}, expected left cardinal anchor`);

  document.querySelector('[aria-label="Line (L)"]').click();
  await settle();
  await drag([{ x: -300, y: 40 }, { x: -180, y: 40 }]);
  const explicitLine = scene().edges.at(-1);
  check(explicitLine?.kind === 'line', `line tool created ${explicitLine?.kind}, expected line`);
  check(!explicitLine?.fromId && !explicitLine?.toId, 'empty-space line should remain floating');

  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  check(document.querySelector('.shape-menu') === null, 'inactive Shape button should arm the tool before opening the shape menu');
  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  check(document.querySelector('.shape-menu') !== null, 'pressing the active Shape button did not open the shape menu');
  const shapeLabels = [...document.querySelectorAll('.shape-menu [role="menuitemradio"]')].map((button) => button.textContent.trim());
  check(JSON.stringify(shapeLabels) === JSON.stringify(['Square', 'Process', 'Start/End', 'Decision', 'Input/Output', 'Document', 'Database']), `shape menu has ${shapeLabels.join(', ')}, expected the main flowchart set`);
  [...document.querySelectorAll('.shape-menu button')].find((button) => button.textContent.includes('Decision'))?.click();
  await settle();
  check(document.querySelector('[aria-label="Shape (D)"]').getAttribute('data-shape-variant') === 'diamond', `selected shape variant is ${document.querySelector('[aria-label="Shape (D)"]')?.getAttribute('data-shape-variant')}, expected diamond`);
  await drag([{ x: 360, y: 40 }, { x: 450, y: 130 }]);
  const diamond = scene().nodes.at(-1);
  check(diamond?.primitive === 'diamond', `decision drag created ${diamond?.primitive}, expected diamond`);
  check(document.querySelector('[aria-label="Arrow (A)"]') !== null, 'Arrow is not a separate toolbar tool');

  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  [...document.querySelectorAll('.shape-menu [role="menuitemradio"]')].find(button => button.textContent.includes('Start/End'))?.click();
  await settle();
  await drag([{ x: 500, y: 40 }, { x: 650, y: 110 }]);
  const terminator = scene().nodes.at(-1);
  const terminatorElement = document.querySelector(`[data-node-id="${terminator?.id}"]`);
  check(terminator?.primitive === 'box' && terminator?.role === 'flow.terminal', `start/end drag created ${terminator?.primitive}/${terminator?.role}, expected box/flow.terminal`);
  check(Number(terminatorElement?.getAttribute('data-corner-radius')) === terminator?.bounds.height / 2, `start/end corner radius ${terminatorElement?.getAttribute('data-corner-radius')}, expected half height`);

  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  document.querySelector('[aria-label="Shape (D)"]').click();
  await settle();
  [...document.querySelectorAll('.shape-menu [role="menuitemradio"]')].find(button => button.textContent.includes('Database'))?.click();
  await settle();
  await drag([{ x: 620, y: -100 }, { x: 622, y: -98 }]);
  const database = scene().nodes.at(-1);
  check(database?.primitive === 'database', `database click became ${database?.primitive}, expected database`);
  check(Math.abs(database?.bounds.width - 136) < 0.001 && Math.abs(database?.bounds.height - 104) < 0.001, `database click bounds ${JSON.stringify(database?.bounds)}, expected default 136x104 scene units`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'shape and arrow tool regression checks passed';
})()
