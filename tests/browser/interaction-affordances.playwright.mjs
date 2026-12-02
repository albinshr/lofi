export default async function interactionAffordancesRegression(page) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const settle = async () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const scene = async () => page.evaluate(() => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find((entry) => entry.id === activePageId).artifact;
  });
  const screenPoint = async (world) => page.evaluate((point) => {
    const view = window.wireframeHost.viewport();
    const rect = document.querySelector('.canvas-viewport').getBoundingClientRect();
    return {
      x: rect.left + (point.x - view.camera.x) * view.camera.zoom + view.size.width / 2,
      y: rect.top + (point.y - view.camera.y) * view.camera.zoom + view.size.height / 2
    };
  }, world);
  const elementAt = async (point) => page.evaluate((position) => {
    const element = document.elementFromPoint(position.x, position.y);
    return element ? {
      tag: element.tagName,
      cursor: getComputedStyle(element).cursor,
      resizeHit: element.getAttribute('data-resize-hit'),
      endpointHit: element.getAttribute('data-endpoint-hit'),
      edgeHit: element.getAttribute('data-edge-hit'),
      connectionNode: element.getAttribute('data-connection-node'),
      connectionIndex: element.getAttribute('data-connection-index'),
      nodeId: element.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null,
      edgeId: element.closest('[data-edge-id]')?.getAttribute('data-edge-id') ?? null
    } : null;
  }, point);
  const clickWorld = async (point) => {
    const screen = await screenPoint(point);
    await page.mouse.click(screen.x, screen.y);
    await settle();
  };

  const imported = await page.evaluate(() => window.wireframeHost.importScene({
    title: 'Interaction affordances',
    nodes: [
      { id: 'box', role: 'card', label: 'Card', x: 0, y: 0, width: 120, height: 80 },
      { id: 'target', role: 'panel', label: 'Target', x: 0, y: 180, width: 120, height: 80 },
      { id: 'tiny', role: 'checkbox', label: '', x: 400, y: 0, width: 8, height: 8 },
      { id: 'screen', primitive: 'group', role: 'screen.mobile', label: 'Mobile', x: -600, y: -240, width: 390, height: 844 }
    ],
    edges: [{ id: 'edge', kind: 'arrow', from: { x: 200, y: 40 }, to: { x: 320, y: 40 } }]
  }));
  check(imported.ok, `fixture import failed: ${imported.message}`);
  await settle();

  check(await page.locator('[data-wireframe-scene="true"]').evaluate((element) => getComputedStyle(element).cursor) === 'crosshair', 'Shape tool does not use a crosshair cursor');
  await page.locator('[aria-label="Text (T)"]').click();
  check(await page.locator('[data-wireframe-scene="true"]').evaluate((element) => getComputedStyle(element).cursor) === 'text', 'Text tool does not use a text cursor');
  await page.locator('[aria-label="Erase (E)"]').click();
  check(await page.locator('[data-wireframe-scene="true"]').evaluate((element) => getComputedStyle(element).cursor) === 'cell', 'Erase tool does not use a distinct erase cursor');
  await page.locator('[aria-label="Select (V)"]').click();
  await settle();
  check(await page.locator('[data-wireframe-scene="true"]').evaluate((element) => getComputedStyle(element).cursor) === 'default', 'Select tool does not use the default canvas cursor');

  const boxCenter = { x: 60, y: 40 };
  const boxScreen = await screenPoint(boxCenter);
  await page.mouse.move(boxScreen.x, boxScreen.y);
  const hoveredNode = await elementAt(boxScreen);
  check(hoveredNode?.nodeId === 'box' && hoveredNode.cursor === 'move', `select hover over node produced ${JSON.stringify(hoveredNode)}, expected move cursor on box`);
  await settle();
  check(await page.locator('[data-connection-node="box"]').count() === 4, 'hovering a select-mode shape did not reveal four midpoint connector handles');

  const sourceMidpoint = await screenPoint({ x: 60, y: 80 });
  const targetMidpoint = await screenPoint({ x: 60, y: 180 });
  await page.mouse.move(sourceMidpoint.x, sourceMidpoint.y);
  await settle();
  const midpointTarget = await elementAt(sourceMidpoint);
  check(midpointTarget?.connectionNode === 'box' && midpointTarget.connectionIndex === '2', `bottom midpoint hit ${JSON.stringify(midpointTarget)}, expected box connector index 2`);
  check(midpointTarget?.cursor === 'crosshair', `midpoint connector cursor was ${midpointTarget?.cursor}, expected crosshair`);
  await page.mouse.down();
  await page.mouse.move(targetMidpoint.x, targetMidpoint.y, { steps: 8 });
  await page.mouse.up();
  await settle();
  const hoverDrawnArrow = (await scene()).edges.at(-1);
  check(hoverDrawnArrow?.kind === 'arrow' && hoverDrawnArrow.fromId === 'box' && hoverDrawnArrow.toId === 'target', `midpoint drag created ${JSON.stringify(hoverDrawnArrow)}, expected box→target arrow`);
  check(hoverDrawnArrow?.fromAnchor?.x === 0.5 && hoverDrawnArrow.fromAnchor?.y === 1, `midpoint drag fromAnchor ${JSON.stringify(hoverDrawnArrow?.fromAnchor)}, expected bottom cardinal anchor`);
  check(hoverDrawnArrow?.toAnchor?.x === 0.5 && hoverDrawnArrow.toAnchor?.y === 0, `midpoint drag toAnchor ${JSON.stringify(hoverDrawnArrow?.toAnchor)}, expected top cardinal anchor`);

  await clickWorld(boxCenter);
  check(JSON.stringify(await page.evaluate(() => window.wireframeHost.selection())) === JSON.stringify(['box']), 'box was not selected before resize hit test');
  const corner = await screenPoint({ x: 120, y: 80 });
  const resizePoint = { x: corner.x + 6, y: corner.y + 6 };
  await page.mouse.move(resizePoint.x, resizePoint.y);
  const resizeTarget = await elementAt(resizePoint);
  check(resizeTarget?.resizeHit === 'se', `outside-visible resize point hit ${JSON.stringify(resizeTarget)}, expected se hit area`);
  check(resizeTarget?.cursor === 'nwse-resize', `se resize cursor was ${resizeTarget?.cursor}, expected nwse-resize`);
  const beforeResize = (await scene()).nodes.find((node) => node.id === 'box').bounds;
  await page.mouse.down();
  await page.mouse.move(resizePoint.x + 32, resizePoint.y + 24, { steps: 5 });
  await page.mouse.up();
  await settle();
  const afterResize = (await scene()).nodes.find((node) => node.id === 'box').bounds;
  check(afterResize.width > beforeResize.width && afterResize.height > beforeResize.height, `enlarged resize target did not resize: ${JSON.stringify({ beforeResize, afterResize })}`);

  const edgeMidpoint = { x: 260, y: 40 };
  const edgeScreen = await screenPoint(edgeMidpoint);
  const edgeHoverPoint = { x: edgeScreen.x, y: edgeScreen.y + 5 };
  await page.mouse.move(edgeHoverPoint.x, edgeHoverPoint.y);
  const edgeTarget = await elementAt(edgeHoverPoint);
  check(edgeTarget?.edgeHit === 'edge' && edgeTarget.cursor === 'move', `edge hover hit ${JSON.stringify(edgeTarget)}, expected move cursor on enlarged edge hit`);
  const hitMetrics = await page.evaluate(() => {
    const hit = document.querySelector('[data-edge-hit="edge"]');
    return { width: Number(hit?.getAttribute('data-hit-width')), zoom: window.wireframeHost.viewport().camera.zoom };
  });
  check(hitMetrics.width * hitMetrics.zoom >= 11.9, `edge hit width is not zoom-compensated: ${JSON.stringify(hitMetrics)}`);

  await clickWorld(edgeMidpoint);
  check(JSON.stringify(await page.evaluate(() => window.wireframeHost.selection())) === JSON.stringify(['edge']), 'edge was not selected before endpoint hit test');
  const endpoint = await screenPoint({ x: 320, y: 40 });
  const endpointPoint = { x: endpoint.x + 6, y: endpoint.y + 6 };
  await page.mouse.move(endpointPoint.x, endpointPoint.y);
  const endpointTarget = await elementAt(endpointPoint);
  check(endpointTarget?.endpointHit === 'to', `outside-visible endpoint point hit ${JSON.stringify(endpointTarget)}, expected to hit area`);
  check(endpointTarget?.cursor === 'move', `endpoint cursor was ${endpointTarget?.cursor}, expected move`);
  const beforeEndpoint = (await scene()).edges.find((edge) => edge.id === 'edge').to.x;
  await page.mouse.down();
  await page.mouse.move(endpointPoint.x + 30, endpointPoint.y, { steps: 5 });
  await page.mouse.up();
  await settle();
  const afterEndpoint = (await scene()).edges.find((edge) => edge.id === 'edge').to.x;
  check(afterEndpoint > beforeEndpoint, `enlarged endpoint target did not move endpoint: ${beforeEndpoint} → ${afterEndpoint}`);

  await clickWorld({ x: 404, y: 4 });
  check(JSON.stringify(await page.evaluate(() => window.wireframeHost.selection())) === JSON.stringify(['tiny']), 'tiny control was not selected before corner hit test');
  for (const [corner, point] of [
    ['nw', { x: 402, y: 2 }],
    ['ne', { x: 406, y: 2 }],
    ['sw', { x: 402, y: 6 }],
    ['se', { x: 406, y: 6 }]
  ]) {
    const screen = await screenPoint(point);
    await page.mouse.move(screen.x, screen.y);
    const hit = await elementAt(screen);
    check(hit?.resizeHit === corner, `tiny control quadrant ${corner} hit ${JSON.stringify(hit)}`);
  }

  for (let index = 0; index < 4; index += 1) {
    await page.keyboard.press('Control+-');
    await settle();
  }
  const zoomedOut = await page.evaluate(() => window.wireframeHost.viewport().camera.zoom);
  check(zoomedOut <= 0.5, `test could not zoom out enough for screen-close hit test: ${zoomedOut}`);
  const currentEdge = (await scene()).edges.find((edge) => edge.id === 'edge');
  await clickWorld({ x: (currentEdge.from.x + currentEdge.to.x) / 2, y: (currentEdge.from.y + currentEdge.to.y) / 2 });
  check(JSON.stringify(await page.evaluate(() => window.wireframeHost.selection())) === JSON.stringify(['edge']), 'edge was not reselected after zooming out');
  const currentEndpoint = (await scene()).edges.find((edge) => edge.id === 'edge').to;
  const endpointGrab = await screenPoint(currentEndpoint);
  const nearBoxRight = { x: 172, y: 40 };
  const connectionDrop = await screenPoint(nearBoxRight);
  await page.mouse.move(endpointGrab.x, endpointGrab.y);
  await page.mouse.down();
  await page.mouse.move(connectionDrop.x, connectionDrop.y, { steps: 5 });
  await page.mouse.up();
  await settle();
  const connectedEdge = (await scene()).edges.find((edge) => edge.id === 'edge');
  check(connectedEdge.toId === 'box', `zoomed-out endpoint drop near box connected to ${connectedEdge.toId}, expected box`);
  check(connectedEdge.toAnchor?.x === 1 && connectedEdge.toAnchor?.y === 0.5, `zoomed-out endpoint anchor ${JSON.stringify(connectedEdge.toAnchor)}, expected right cardinal anchor`);

  const closeHitBox = await page.locator('[data-screen-close="screen"] > circle').first().boundingBox();
  check(Boolean(closeHitBox && closeHitBox.width >= 24 && closeHitBox.height >= 24), `screen-close hit target is not zoom-compensated: ${JSON.stringify(closeHitBox)} at zoom ${zoomedOut}`);
  if (closeHitBox) {
    await page.mouse.click(closeHitBox.x + closeHitBox.width / 2, closeHitBox.y + closeHitBox.height / 2);
    await settle();
    check(!(await scene()).nodes.some((node) => node.id === 'screen'), 'real pointer click on zoomed-out screen close did not close the screen');
  }

  await page.keyboard.down(' ');
  await settle();
  check(await page.locator('[data-wireframe-scene="true"]').evaluate((element) => getComputedStyle(element).cursor) === 'grab', 'Space pan does not use a grab cursor');
  await page.keyboard.up(' ');
  await settle();

  if (failures.length) throw new Error(failures.join('; '));
  return 'canvas cursor and hit-target affordance regression checks passed';
}
