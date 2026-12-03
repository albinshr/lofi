export default async function darkModeRegression(page) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const settle = async () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await page.waitForFunction(() => window.wireframeHost?.format === 'wireframe-host-api/v1');
  const screenPoint = async (world) => page.evaluate((point) => {
    const view = window.wireframeHost.viewport();
    const rect = document.querySelector('.canvas-viewport').getBoundingClientRect();
    return {
      x: rect.left + (point.x - view.camera.x) * view.camera.zoom + view.size.width / 2,
      y: rect.top + (point.y - view.camera.y) * view.camera.zoom + view.size.height / 2
    };
  }, world);
  const rectangleStroke = (x, y, width, height) => [
    { x, y }, { x: x + width / 2, y }, { x: x + width, y },
    { x: x + width, y: y + height / 2 }, { x: x + width, y: y + height },
    { x: x + width / 2, y: y + height }, { x, y: y + height },
    { x, y: y + height / 2 }, { x, y }
  ];

  if (await page.locator('.empty-actions button', { hasText: 'Draw with Shape' }).count()) {
    await page.locator('.empty-actions button', { hasText: 'Draw with Shape' }).click();
    await settle();
  }
  await page.locator('[aria-label="Shape (D)"]').click();
  const points = [];
  for (const world of rectangleStroke(-80, -50, 160, 100)) points.push(await screenPoint(world));
  await page.mouse.move(points[0].x, points[0].y);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 7 });
  await page.mouse.up();
  await settle();
  const nodeId = await page.evaluate(() => window.wireframeHost.scene().nodes.at(-1)?.id);
  check(Boolean(nodeId), 'rectangle stroke did not create a node');

  await page.locator('[aria-label="Text (T)"]').click();
  const textPoint = await screenPoint({ x: -80, y: 100 });
  await page.mouse.click(textPoint.x, textPoint.y);
  await page.locator('.text-editor').waitFor();
  await page.keyboard.type('Dark note');
  await page.keyboard.press('Control+Enter');
  await settle();
  const textId = await page.evaluate(() => window.wireframeHost.scene().nodes.find((node) => node.primitive === 'text')?.id);
  check(Boolean(textId), 'text object was not created in dark mode');

  const report = await page.evaluate(({ nodeId, textId }) => {
    const root = getComputedStyle(document.documentElement);
    const strokedShape = document.querySelector(`[data-node-id="${nodeId}"] path[stroke]:not([stroke="none"])`);
    const filledShape = document.querySelector(`[data-node-id="${nodeId}"] path`);
    const label = document.querySelector(`[data-node-id="${textId}"] text`);
    return {
      paperToken: root.getPropertyValue('--wf-color-paper').trim(),
      inkToken: root.getPropertyValue('--wf-color-ink').trim(),
      accentToken: root.getPropertyValue('--wf-color-accent').trim(),
      outside: getComputedStyle(document.body).backgroundColor,
      shapeStroke: strokedShape ? getComputedStyle(strokedShape).stroke : null,
      shapeFill: filledShape ? getComputedStyle(filledShape).fill : null,
      labelFill: label ? getComputedStyle(label).fill : null
    };
  }, { nodeId, textId });

  check(report.paperToken === '#202022', `dark paper token is ${report.paperToken}`);
  check(report.inkToken === '#f5f5f3', `dark ink token is ${report.inkToken}`);
  check(report.accentToken === '#0a84ff', `dark accent token is ${report.accentToken}`);
  check(report.outside === 'rgb(19, 19, 20)', `dark outside background is ${report.outside}`);
  check(report.shapeStroke === 'rgb(245, 245, 243)', `dark shape stroke is ${report.shapeStroke}`);
  check(report.shapeFill === 'rgb(32, 32, 34)', `dark shape fill is ${report.shapeFill}`);
  check(report.labelFill === 'rgb(245, 245, 243)', `dark label fill is ${report.labelFill}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'dark-mode artifact contrast regression checks passed';
}
