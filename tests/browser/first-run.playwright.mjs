export default async function firstRunRegression(page) {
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
  const moveWorldMouse = async (point, steps = 8) => {
    const screen = await screenPoint(point);
    await page.mouse.move(screen.x, screen.y, { steps });
  };
  const dragWorld = async (points) => {
    await moveWorldMouse(points[0], 1);
    await page.mouse.down();
    for (const point of points.slice(1)) await moveWorldMouse(point, 7);
    await page.mouse.up();
    await settle();
  };
  const rectangleStroke = (x, y, width, height) => [
    { x, y },
    { x: x + width / 2, y },
    { x: x + width, y },
    { x: x + width, y: y + height / 2 },
    { x: x + width, y: y + height },
    { x: x + width / 2, y: y + height },
    { x, y: y + height },
    { x, y: y + height / 2 },
    { x, y }
  ];

  const emptyCopy = await page.locator('.empty-state').textContent();
  check(Boolean(emptyCopy?.includes('Draw rough boxes with D, arrows with A, lines with L, and add text with T')), `empty-state copy missing rough box/arrow/line/text guidance: ${emptyCopy}`);
  check(!emptyCopy?.includes('edit with T'), 'empty-state copy still implies T edits every object');
  check(!emptyCopy?.includes('your agent') && !emptyCopy?.includes('agent preview'), `static empty-state copy still promises agent control: ${emptyCopy}`);
  check(Boolean(emptyCopy?.includes('drop a .wf file')), 'static empty-state copy does not explain .wf import');
  check(await page.locator('[aria-label="Text (T)"]').getAttribute('title') === 'Add text (T)', 'Text tool tooltip does not say Add text');

  await page.locator('.empty-actions button', { hasText: 'Draw with Shape' }).click();
  await settle();
  check(await page.locator('.empty-state').count() === 0, 'Draw with Shape did not dismiss the empty-state overlay');
  await page.reload();
  await settle();
  check(await page.locator('.empty-state').count() === 0, 'empty-state overlay returned after first dismissal and reload');
  await dragWorld(rectangleStroke(-180, -130, 170, 110));
  const afterBox = await scene();
  const box = afterBox.nodes.at(-1);
  check(afterBox.nodes.length === 1 && box?.primitive === 'box', `first stroke created ${afterBox.nodes.length} nodes/${box?.primitive}, expected one box`);
  check(await page.locator('[aria-label="Select (V)"]').getAttribute('aria-pressed') === 'true', 'completing a shape did not return to Select');

  const beforeMoveCount = afterBox.nodes.length;
  const startCenter = { x: box.bounds.x + box.bounds.width / 2, y: box.bounds.y + box.bounds.height / 2 };
  await dragWorld([startCenter, { x: startCenter.x + 72, y: startCenter.y + 42 }]);
  const movedScene = await scene();
  const movedBox = movedScene.nodes.find((node) => node.id === box.id);
  check(movedScene.nodes.length === beforeMoveCount, `immediate drag created extra objects: ${movedScene.nodes.length} nodes, expected ${beforeMoveCount}`);
  check(Boolean(movedBox && Math.abs(movedBox.bounds.x - box.bounds.x) > 20 && Math.abs(movedBox.bounds.y - box.bounds.y) > 10), `first box did not move immediately: ${JSON.stringify(movedBox?.bounds)}`);

  await page.locator('[aria-label="Arrow (A)"]').click();
  await settle();
  await dragWorld([{ x: 80, y: -150 }, { x: 220, y: -150 }]);
  const afterArrow = await scene();
  check(afterArrow.edges.some((edge) => edge.kind === 'arrow'), 'arrow drag did not create an arrow');
  check(await page.locator('[aria-label="Select (V)"]').getAttribute('aria-pressed') === 'true', 'completing an arrow did not return to Select');

  await page.locator('[aria-label="Text (T)"]').click();
  await settle();
  const textPoint = await screenPoint({ x: -170, y: 90 });
  await page.mouse.click(textPoint.x, textPoint.y);
  await page.locator('.text-editor').waitFor();
  await page.keyboard.type('First note');
  await page.keyboard.press('Control+Enter');
  await settle();
  check((await scene()).nodes.some((node) => node.primitive === 'text' && node.label === 'First note'), 'T click did not add a text object');

  if (failures.length) throw new Error(failures.join('; '));
  return 'first-run canvas ergonomics regression checks passed';
}
