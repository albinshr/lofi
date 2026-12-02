export default async function accessibilityRegression(page) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const scene = async () => page.evaluate(() => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find((entry) => entry.id === activePageId).artifact;
  });
  const selection = async () => page.evaluate(() => window.wireframeHost.selection());
  const settle = async () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  const imported = await page.evaluate(() => window.wireframeHost.importScene({
    title: 'Keyboard accessibility',
    nodes: [
      { id: 'first', role: 'button', label: 'First action', x: 0, y: 0, width: 120, height: 48 },
      { id: 'second', role: 'card', label: 'Second card', x: 180, y: 0, width: 160, height: 80 },
      { id: 'third', role: 'input', label: 'Third input', x: 0, y: 160, width: 180, height: 48 }
    ]
  }));
  check(imported.ok, `fixture import failed: ${imported.message}`);
  await settle();

  const canvas = page.locator('.canvas-viewport');
  const navigatorButton = page.locator('.object-navigator-button');
  await canvas.focus();
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 2400);
  await settle();
  await page.keyboard.press(']');
  await settle();
  check(await navigatorButton.getAttribute('data-focused-object') === 'first', 'right bracket did not focus the first semantic object');
  check(await page.locator('[data-object-focus-halo="first"]').count() === 1, 'focused object does not have a visible SVG focus halo');
  const liveText = await page.locator('[data-live-announcements="true"]').textContent();
  check(Boolean(liveText?.includes('object 1 of 3') && liveText.includes('First action')), `live region did not announce the focused object: ${liveText}`);
  const focusedMetrics = await page.evaluate(() => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    const artifact = pages.find((entry) => entry.id === activePageId).artifact;
    const node = artifact.nodes.find((entry) => entry.id === 'first');
    const viewport = window.wireframeHost.viewport();
    return {
      y: (node.bounds.y + node.bounds.height / 2 - viewport.camera.y) * viewport.camera.zoom + viewport.size.height / 2,
      height: viewport.size.height
    };
  });
  check(focusedMetrics.y > 0 && focusedMetrics.y < focusedMetrics.height, `camera did not bring offscreen focused object into view: y=${focusedMetrics.y}`);
  await page.keyboard.press('Space');
  await settle();
  check(JSON.stringify(await selection()) === JSON.stringify(['first']), `Space tap on the canvas did not select the focused object: ${await selection()}`);

  await navigatorButton.focus();
  await page.keyboard.press('Enter');
  await settle();
  check(JSON.stringify(await selection()) === JSON.stringify(['first']), `Enter did not select the focused object: ${await selection()}`);
  await page.keyboard.press(']');
  await settle();
  await page.keyboard.down('Shift');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Shift');
  await settle();
  check(JSON.stringify(await selection()) === JSON.stringify(['first', 'second']), `Shift+Enter did not add the second object to the selection: ${await selection()}`);
  await page.keyboard.down('Shift');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Shift');
  await settle();
  check(JSON.stringify(await selection()) === JSON.stringify(['first']), `second Shift+Enter did not toggle the object back out: ${await selection()}`);

  const beforeMove = (await scene()).nodes.find((node) => node.id === 'first').bounds.x;
  await page.keyboard.press('ArrowRight');
  await settle();
  const afterOne = (await scene()).nodes.find((node) => node.id === 'first').bounds.x;
  check(afterOne === beforeMove + 1, `ArrowRight moved ${afterOne - beforeMove}px, expected 1`);
  await page.keyboard.down('Shift');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
  await settle();
  const afterEight = (await scene()).nodes.find((node) => node.id === 'first').bounds.x;
  check(afterEight === afterOne + 8, `Shift+ArrowRight moved ${afterEight - afterOne}px, expected 8`);

  await canvas.focus();
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  await page.locator('.text-editor').waitFor();
  check(await page.evaluate(() => document.activeElement?.classList.contains('text-editor')), 'T then Enter did not focus centered text editing');
  await page.keyboard.press('Escape');
  await settle();
  check(await page.evaluate(() => document.activeElement?.classList.contains('canvas-viewport')), 'Escape from text editing did not restore canvas focus');
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  await page.locator('.text-editor').waitFor();
  await page.keyboard.type('Centered label');
  await page.keyboard.press('Control+Enter');
  await settle();
  check((await scene()).nodes.some((node) => node.primitive === 'text' && node.label === 'Centered label'), 'Control+Enter did not save centered text');
  check(await page.evaluate(() => document.activeElement?.classList.contains('canvas-viewport')), 'saving text editing did not restore canvas focus');

  const beforeShapeScene = await scene();
  const beforeShapeCount = beforeShapeScene.nodes.length;
  const beforeShapeIds = new Set(beforeShapeScene.nodes.map((node) => node.id));
  await canvas.focus();
  await page.keyboard.press('d');
  await page.keyboard.press('Enter');
  await settle();
  const afterShape = await scene();
  const createdShape = afterShape.nodes.find((node) => !beforeShapeIds.has(node.id));
  check(afterShape.nodes.length === beforeShapeCount + 1 && createdShape?.primitive === 'box', 'D then Enter did not insert a default box');
  check(JSON.stringify(await selection()) === JSON.stringify([createdShape?.id]), `inserted box was not selected: ${await selection()}`);
  const beforeEdgeCount = afterShape.edges.length;
  await canvas.focus();
  await page.keyboard.press('a');
  await page.keyboard.press('Enter');
  await settle();
  const afterArrow = await scene();
  const createdArrow = afterArrow.edges.find((edge) => edge.kind === 'arrow');
  check(afterArrow.edges.length === beforeEdgeCount + 1 && Boolean(createdArrow), 'A then Enter did not insert an arrow');
  check(JSON.stringify(await selection()) === JSON.stringify([createdArrow?.id]), `inserted arrow was not selected: ${await selection()}`);
  const arrowGeometry = await page.locator(`[data-edge-id="${createdArrow?.id}"]`).evaluate((element) => ({
    fromY: Number(element.getAttribute('data-from-y')),
    toY: Number(element.getAttribute('data-to-y')),
    fromX: Number(element.getAttribute('data-from-x')),
    toX: Number(element.getAttribute('data-to-x'))
  }));
  check(Math.abs(arrowGeometry.fromY - arrowGeometry.toY) < 0.001 && arrowGeometry.toX > arrowGeometry.fromX, `inserted arrow was not short and horizontal: ${JSON.stringify(arrowGeometry)}`);

  await page.evaluate(() => {
    const details = document.createElement('details');
    details.id = 'trusted-summary-fixture';
    details.innerHTML = '<summary>Native disclosure</summary><p>details body</p>';
    document.body.append(details);
  });
  await page.locator('#trusted-summary-fixture summary').focus();
  await page.keyboard.press('Space');
  check(await page.locator('#trusted-summary-fixture').evaluate((node) => node.open), 'Space on a native summary was hijacked by the canvas handler');
  await page.evaluate(() => document.querySelector('#trusted-summary-fixture')?.remove());

  const baseRev = (await scene()).rev;
  const staged = await page.evaluate(({ baseRev }) => window.wireframeHost.stagePatch({
    baseRev,
    ops: [{ op: 'set', id: 'first', field: 'label', value: 'Updated action' }]
  }, { inferredActions: ['rename first action'], confidence: 0.9 }), { baseRev });
  check(staged.ok, `preview staging failed: ${staged.message}`);
  await page.locator('.preview-panel').waitFor();
  await settle();
  check(await page.evaluate(() => document.activeElement?.classList.contains('preview-panel')), 'preview panel did not receive focus when it appeared');
  const previewAnnouncement = await page.locator('[data-live-announcements="true"]').textContent();
  check(Boolean(previewAnnouncement?.includes('Agent preview ready')), `preview appearance was not politely announced: ${previewAnnouncement}`);
  await page.keyboard.press('Enter');
  await settle();
  check(await page.locator('.preview-panel').count() === 0, 'trusted Enter did not apply the focused preview');
  check((await scene()).nodes.find((node) => node.id === 'first')?.label === 'Updated action', 'preview did not apply the rename');
  check(await page.evaluate(() => document.activeElement === document.querySelector('.canvas-viewport')), 'preview completion did not restore canvas focus');

  await page.setViewportSize({ width: 320, height: 700 });
  await settle();
  const chromeMetrics = await page.evaluate(() => {
    const rectOf = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width };
    };
    const buttons = [...document.querySelectorAll('.toolbar button, .version-controls button')]
      .filter((element) => element.getBoundingClientRect().width > 0)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return { label: element.getAttribute('aria-label') || element.textContent, left: rect.left, right: rect.right };
      });
    return { toolbar: rectOf('.toolbar'), versions: rectOf('.version-controls'), buttons };
  });
  check(Boolean(chromeMetrics.toolbar && chromeMetrics.toolbar.left >= -0.5 && chromeMetrics.toolbar.right <= 320.5), `toolbar is outside 320px viewport: ${JSON.stringify(chromeMetrics.toolbar)}`);
  check(Boolean(chromeMetrics.versions && chromeMetrics.versions.left >= -0.5 && chromeMetrics.versions.right <= 320.5), `version controls are outside 320px viewport: ${JSON.stringify(chromeMetrics.versions)}`);
  for (const button of chromeMetrics.buttons) {
    check(button.left >= -0.5 && button.right <= 320.5, `chrome button ${button.label} is clipped at 320px: ${button.left}..${button.right}`);
  }
  await page.locator('[aria-label="Show keyboard shortcuts"]').click();
  check(await page.locator('.hotkey-guide').isVisible(), 'toolbar shortcut guide was not operable at 320px');
  await page.locator('[aria-label="Show keyboard shortcuts"]').click();
  await page.locator('.version-controls [aria-label="Approve version"]').click();
  await settle();
  check(await page.locator('.version-controls').isVisible(), 'version controls were not operable at 320px');

  await canvas.focus();
  await page.keyboard.press('Enter');
  await settle();
  await page.keyboard.press('c');
  await page.locator('.intent-composer textarea').waitFor();
  check(await page.evaluate(() => document.activeElement?.classList.contains('intent-composer') === false && document.activeElement?.tagName === 'TEXTAREA'), 'C did not focus the intent composer textarea');
  check(await page.locator('.intent-composer textarea').getAttribute('aria-describedby') === 'intent-composer-target-context', 'intent composer textarea is missing target-context aria-describedby');
  await page.keyboard.press('Escape');
  await settle();
  check(await page.evaluate(() => document.activeElement?.classList.contains('canvas-viewport')), 'canceling the intent composer did not restore canvas focus');
  await page.keyboard.press('c');
  await page.locator('.intent-composer textarea').waitFor();
  await page.keyboard.type('Make the target clearer');
  await page.keyboard.press('Control+Enter');
  await settle();
  check((await scene()).intentNotes?.some((note) => note.body === 'Make the target clearer'), 'Control+Enter did not save the intent note');
  check(await page.evaluate(() => document.activeElement?.classList.contains('canvas-viewport')), 'saving the intent composer did not restore canvas focus');

  if (failures.length) throw new Error(failures.join('; '));
  return 'trusted keyboard accessibility regression checks passed';
}
