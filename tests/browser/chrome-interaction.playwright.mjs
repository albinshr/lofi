export default async function chromeInteractionRegression(page) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const settle = async () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const screenPoint = async (world) => page.evaluate((point) => {
    const view = window.wireframeHost.viewport();
    const rect = document.querySelector('.canvas-viewport').getBoundingClientRect();
    return {
      x: rect.left + (point.x - view.camera.x) * view.camera.zoom + view.size.width / 2,
      y: rect.top + (point.y - view.camera.y) * view.camera.zoom + view.size.height / 2
    };
  }, world);
  const clickWorld = async (point, options = {}) => {
    const screen = await screenPoint(point);
    await page.mouse.click(screen.x, screen.y, options);
    await settle();
  };
  const stageMovePatch = async () => page.evaluate(() => {
    const baseRev = window.wireframeHost.scene().rev;
    return window.wireframeHost.stagePatch({
      baseRev,
      ops: [{ op: 'move', id: 'box', x: 80, y: 90 }]
    }, { inferredActions: ['move the card'] });
  });
  const overlapReport = async () => page.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
    };
    const intersects = (a, b) => Boolean(a && b && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5);
    const status = rect('.agent-status');
    const preview = rect('.preview-panel');
    const actions = rect('.preview-actions');
    const version = rect('.version-controls');
    const selection = rect('.selection-context');
    return {
      status,
      preview,
      actions,
      version,
      selection,
      embedded: Boolean(document.querySelector('.preview-panel .agent-status')),
      statusOverlapsActions: intersects(status, actions),
      statusOverlapsVersion: intersects(status, version),
      previewOverlapsVersion: intersects(preview, version),
      selectionOverlapsVersion: intersects(selection, version)
    };
  });
  const expectChromeSeparated = async (widthLabel) => {
    const report = await overlapReport();
    check(Boolean(report.status), `${widthLabel}: agent status missing`);
    check(Boolean(report.preview), `${widthLabel}: preview panel missing`);
    check(Boolean(report.version), `${widthLabel}: version controls missing`);
    check(report.embedded, `${widthLabel}: agent status is not embedded in the active preview`);
    check(!report.statusOverlapsActions, `${widthLabel}: agent status intersects preview actions ${JSON.stringify(report)}`);
    check(!report.statusOverlapsVersion, `${widthLabel}: agent status intersects version controls ${JSON.stringify(report)}`);
    check(!report.previewOverlapsVersion, `${widthLabel}: preview panel intersects version controls ${JSON.stringify(report)}`);
    check(!report.selectionOverlapsVersion, `${widthLabel}: selection context intersects version controls ${JSON.stringify(report)}`);
  };

  const imported = await page.evaluate(() => window.wireframeHost.importScene({
    title: 'Chrome interaction',
    nodes: [{ id: 'box', role: 'card', label: 'Card', x: 0, y: 0, width: 120, height: 80 }],
    edges: []
  }));
  check(imported.ok, `fixture import failed: ${imported.message}`);
  await settle();
  check(await page.locator('.version-controls').count() > 0, 'fixture did not produce version chrome');

  await page.locator('[aria-label="Select (V)"]').click();
  await clickWorld({ x: 60, y: 40 });
  check(JSON.stringify(await page.evaluate(() => window.wireframeHost.selection())) === JSON.stringify(['box']), 'box was not selected before opening the intent composer');
  await page.locator('[aria-label="Text (T)"]').click();
  await page.keyboard.press('c');
  await page.locator('.intent-composer textarea').waitFor();
  await page.locator('.intent-composer textarea').click();
  await settle();
  check(await page.locator('.intent-composer').count() === 1, 'clicking the intent composer closed it unexpectedly');
  check(await page.locator('.text-editor').count() === 0, 'clicking the intent composer with Text active opened a canvas text editor');
  await page.keyboard.press('Escape');
  await settle();

  const staged = await stageMovePatch();
  check(staged.ok, `preview staging failed: ${staged.message}`);
  await settle();
  await expectChromeSeparated('wide viewport');
  await page.locator('button', { hasText: 'Cancel preview' }).click();
  await settle();
  check(await page.locator('.preview-panel').count() === 0, 'Cancel preview did not close the preview');
  check(await page.locator('.text-editor').count() === 0, 'clicking Cancel preview with Text active opened a canvas text editor');

  await clickWorld({ x: 420, y: 260 }, { button: 'right' });
  check(await page.locator('.text-editor').count() === 0, 'right-clicking the canvas with Text active opened a text editor');

  await page.setViewportSize({ width: 360, height: 640 });
  await settle();
  const narrowStaged = await stageMovePatch();
  check(narrowStaged.ok, `narrow preview staging failed: ${narrowStaged.message}`);
  await settle();
  await expectChromeSeparated('360px viewport');
  await page.locator('button', { hasText: 'Cancel preview' }).click();
  await settle();
  check(await page.locator('.text-editor').count() === 0, 'clicking narrow preview chrome with Text active opened a canvas text editor');

  const applyStaged = await stageMovePatch();
  check(applyStaged.ok, `apply-preview staging failed: ${applyStaged.message}`);
  await settle();
  await page.locator('button', { hasText: 'Apply preview' }).click();
  await settle();
  await page.locator('.version-controls [aria-label="Compare with previous version"]').click();
  await settle();
  const topChrome = await page.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
    };
    const intersects = (a, b) => Boolean(a && b && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5);
    const toolbar = rect('.toolbar');
    const compare = rect('.compare-chrome');
    return { toolbar, compare, overlaps: intersects(toolbar, compare) };
  });
  check(Boolean(topChrome.compare), 'compare chrome missing at 360px');
  check(!topChrome.overlaps, `compare chrome intersects narrow toolbar ${JSON.stringify(topChrome)}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'chrome overlap and text-tool pointer boundary regression checks passed';
}
