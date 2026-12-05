export default async function visualStatesRegression(page) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const settle = async () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const scene = async () => page.evaluate(() => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find((entry) => entry.id === activePageId).artifact;
  });
  const contrast = (foreground, background) => {
    const rgb = (hex) => {
      const normalized = hex.trim().replace('#', '');
      const expanded = normalized.length === 3 ? normalized.split('').map((part) => part + part).join('') : normalized;
      return [0, 2, 4].map((offset) => Number.parseInt(expanded.slice(offset, offset + 2), 16) / 255);
    };
    const luminance = (hex) => {
      const [r, g, b] = rgb(hex).map((channel) => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const first = luminance(foreground);
    const second = luminance(background);
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  };
  const tokens = async () => page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries([
      '--wf-color-paper',
      '--wf-color-outside',
      '--wf-color-ink',
      '--wf-color-ink-muted',
      '--wf-color-workspace-grid'
    ].map((name) => [name, style.getPropertyValue(name).trim().toLowerCase()]));
  });
  const box = async (selector) => {
    const locator = page.locator(selector).first();
    return await locator.count() ? locator.boundingBox() : null;
  };

  const emptyBox = await box('.empty-state');
  const viewportBox = await box('.canvas-viewport');
  check(Boolean(emptyBox && viewportBox), 'empty canvas state or viewport missing');
  if (emptyBox && viewportBox) {
    const emptyCenter = { x: emptyBox.x + emptyBox.width / 2, y: emptyBox.y + emptyBox.height / 2 };
    const viewportCenter = { x: viewportBox.x + viewportBox.width / 2, y: viewportBox.y + viewportBox.height / 2 };
    check(Math.abs(emptyCenter.x - viewportCenter.x) < 40 && Math.abs(emptyCenter.y - viewportCenter.y) < 70, `empty state is not visually centered: ${JSON.stringify({ emptyCenter, viewportCenter })}`);
  }
  const lightTokens = await tokens();
  check(contrast(lightTokens['--wf-color-ink'], lightTokens['--wf-color-paper']) >= 7, `light ink/paper contrast below 7:1: ${lightTokens['--wf-color-ink']} on ${lightTokens['--wf-color-paper']}`);
  check(contrast(lightTokens['--wf-color-ink-muted'], lightTokens['--wf-color-paper']) >= 4.5, `light muted ink/paper contrast below 4.5:1: ${lightTokens['--wf-color-ink-muted']} on ${lightTokens['--wf-color-paper']}`);
  check(await page.locator('[data-grid-background="true"]').count() === 1, 'empty canvas grid background missing');

  const imported = await page.evaluate(() => window.wireframeHost.importScene({
    title: 'Visual contract',
    template: 'mobile',
    nodes: [
      { id: 'screen', primitive: 'group', role: 'screen.mobile', label: 'Home', x: 0, y: 0, width: 390, height: 844 },
      { id: 'title', primitive: 'text', role: 'doc.title', label: 'Account', x: 32, y: 56, width: 180, height: 34, parentId: 'screen' },
      { id: 'input', role: 'input', label: 'Email', x: 32, y: 128, width: 326, height: 48, parentId: 'screen' },
      { id: 'button', role: 'button', label: 'Save', x: 32, y: 520, width: 130, height: 48, parentId: 'screen' },
      { id: 'panel', role: 'card', label: 'Next step', x: 210, y: 500, width: 148, height: 100, parentId: 'screen' }
    ],
    edges: [
      { id: 'flow', kind: 'arrow', role: 'flow', label: 'handoff', fromId: 'button', toId: 'panel' }
    ]
  }));
  check(imported.ok, `visual fixture import failed: ${imported.message}`);
  await settle();
  check(await page.locator('.empty-state').count() === 0, 'empty state remained visible after fixture import');

  const basicMetrics = await page.evaluate(() => {
    const rectOf = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    const edge = document.querySelector('[data-edge-id="flow"]');
    const inkPaths = edge ? [...edge.children].filter((element) => element.tagName.toLowerCase() === 'path') : [];
    const firstInk = inkPaths[0];
    const label = edge?.querySelector('text');
    return {
      viewport: rectOf('.canvas-viewport'),
      input: rectOf('[data-node-id="input"]'),
      button: rectOf('[data-node-id="button"]'),
      panel: rectOf('[data-node-id="panel"]'),
      visibleNodes: Number(document.querySelector('[data-wireframe-scene]')?.getAttribute('data-visible-nodes')),
      visibleEdges: Number(document.querySelector('[data-wireframe-scene]')?.getAttribute('data-visible-edges')),
      edge: edge ? {
        fromX: Number(edge.getAttribute('data-from-x')),
        fromY: Number(edge.getAttribute('data-from-y')),
        toX: Number(edge.getAttribute('data-to-x')),
        toY: Number(edge.getAttribute('data-to-y')),
        pathCount: inkPaths.length,
        stroke: firstInk ? getComputedStyle(firstInk).stroke : '',
        strokeWidth: firstInk ? Number(getComputedStyle(firstInk).strokeWidth.replace('px', '')) : 0,
        labelPaintOrder: label?.getAttribute('paint-order') || '',
        labelStroke: label?.getAttribute('stroke') || ''
      } : null
    };
  });
  check(basicMetrics.visibleNodes === 5 && basicMetrics.visibleEdges === 1, `fixture visibility count ${basicMetrics.visibleNodes} nodes/${basicMetrics.visibleEdges} edges, expected 5/1`);
  for (const id of ['input', 'button', 'panel']) {
    const rect = basicMetrics[id];
    check(Boolean(rect && rect.width > 8 && rect.height > 8), `${id} missing or visually collapsed: ${JSON.stringify(rect)}`);
    if (rect && basicMetrics.viewport) {
      check(rect.left >= basicMetrics.viewport.left - 1 && rect.right <= basicMetrics.viewport.right + 1 && rect.top >= basicMetrics.viewport.top - 1 && rect.bottom <= basicMetrics.viewport.bottom + 1, `${id} clipped by viewport: ${JSON.stringify({ rect, viewport: basicMetrics.viewport })}`);
    }
  }
  if (basicMetrics.input && basicMetrics.button && basicMetrics.panel) {
    check(basicMetrics.input.bottom < basicMetrics.button.top, `input no longer visually above button: ${JSON.stringify({ input: basicMetrics.input, button: basicMetrics.button })}`);
    check(basicMetrics.button.right <= basicMetrics.panel.left + 2, `button/panel horizontal order inverted: ${JSON.stringify({ button: basicMetrics.button, panel: basicMetrics.panel })}`);
  }
  check(Boolean(basicMetrics.edge), 'connected arrow DOM missing');
  if (basicMetrics.edge) {
    check(Math.abs(basicMetrics.edge.fromX - 162) < 0.001 && Math.abs(basicMetrics.edge.fromY - 544) < 0.001, `arrow start endpoint drifted: ${JSON.stringify(basicMetrics.edge)}`);
    check(Math.abs(basicMetrics.edge.toX - 210) < 0.001 && Math.abs(basicMetrics.edge.toY - 550) < 0.001, `arrow end endpoint drifted: ${JSON.stringify(basicMetrics.edge)}`);
    check(basicMetrics.edge.pathCount >= 2, `arrow visible line/head path count ${basicMetrics.edge.pathCount}, expected at least 2`);
    check(basicMetrics.edge.stroke !== 'rgba(0, 0, 0, 0)' && basicMetrics.edge.stroke !== 'transparent' && basicMetrics.edge.strokeWidth > 0, `arrow ink invisible: ${JSON.stringify(basicMetrics.edge)}`);
    check(basicMetrics.edge.labelPaintOrder === 'stroke' && basicMetrics.edge.labelStroke === 'var(--wf-color-paper)', `edge label lost its paper halo: ${JSON.stringify(basicMetrics.edge)}`);
  }

  const baseRev = (await scene()).rev;
  const staged = await page.evaluate((rev) => window.wireframeHost.stagePatch({
    baseRev: rev,
    ops: [{ op: 'set', id: 'button', field: 'label', value: 'Continue' }]
  }, {
    recognizedInput: ['visual fixture: rename Save to Continue'],
    inferredActions: ['rename the button'],
    confidence: 0.95
  }), baseRev);
  check(staged.ok, `visual patch preview failed to stage: ${staged.message}`);
  await settle();
  const previewMetrics = await page.evaluate(() => {
    const ghostLayer = document.querySelector('[data-patch-preview="true"]');
    const ghost = document.querySelector('[data-patch-node="button"]');
    const halo = document.querySelector('[data-preview-halo="button"]');
    const panel = document.querySelector('.preview-panel');
    return {
      layerOpacity: ghostLayer?.getAttribute('opacity') || '',
      ghostLabel: ghost?.getAttribute('data-label') || '',
      haloStroke: halo?.getAttribute('stroke') || '',
      haloOpacity: halo?.getAttribute('opacity') || '',
      panelVisible: Boolean(panel && panel.getBoundingClientRect().width > 100),
      panelText: panel?.textContent || ''
    };
  });
  check(previewMetrics.layerOpacity === '0.56', `patch ghost layer opacity ${previewMetrics.layerOpacity}, expected 0.56`);
  check(previewMetrics.ghostLabel === 'Continue', `patch ghost label ${previewMetrics.ghostLabel}, expected Continue`);
  check(previewMetrics.haloStroke === 'var(--wf-color-accent)' && previewMetrics.haloOpacity === '0.45', `affected preview halo missing accent/opacity contract: ${JSON.stringify(previewMetrics)}`);
  check(previewMetrics.panelVisible && previewMetrics.panelText.includes('rename the button'), `preview panel missing inferred action: ${previewMetrics.panelText}`);
  check((await scene()).nodes.find((node) => node.id === 'button')?.label === 'Save', 'preview mutated the base scene before apply');

  await page.locator('.preview-actions button', { hasText: 'Apply preview' }).click();
  await settle();
  check((await scene()).nodes.find((node) => node.id === 'button')?.label === 'Continue', 'applied preview did not rename button');

  const compareOpened = await page.evaluate(() => window.wireframeHost.compare());
  check(compareOpened.ok, `compare mode failed to open: ${compareOpened.message}`);
  await settle();
  const previousCompare = await page.evaluate(() => ({
    chrome: document.querySelector('.compare-chrome')?.textContent || '',
    sceneText: document.querySelector('[data-wireframe-scene]')?.textContent || '',
    opacity: document.querySelector('[data-wireframe-scene] > g > g')?.getAttribute('opacity') || ''
  }));
  check(previousCompare.chrome.includes('showing previous v1') && previousCompare.chrome.includes('editing is locked'), `compare chrome missing previous/locked state: ${previousCompare.chrome}`);
  check(previousCompare.sceneText.includes('Save') && !previousCompare.sceneText.includes('Continue'), `previous compare scene did not render old label cleanly: ${previousCompare.sceneText}`);
  check(previousCompare.opacity === '0.45', `previous compare dimmed opacity ${previousCompare.opacity}, expected 0.45`);

  const compareCurrent = await page.evaluate(() => window.wireframeHost.compare());
  check(compareCurrent.ok, `compare current side failed: ${compareCurrent.message}`);
  await settle();
  const currentCompare = await page.evaluate(() => ({
    chrome: document.querySelector('.compare-chrome')?.textContent || '',
    sceneText: document.querySelector('[data-wireframe-scene]')?.textContent || '',
    opacity: document.querySelector('[data-wireframe-scene] > g > g')?.getAttribute('opacity') || ''
  }));
  check(currentCompare.chrome.includes('showing current v2'), `compare chrome missing current state: ${currentCompare.chrome}`);
  check(currentCompare.sceneText.includes('Continue'), 'current compare scene did not render the new label');
  check(currentCompare.opacity === '1', `current compare opacity ${currentCompare.opacity}, expected 1`);
  await page.locator('[aria-label="Exit compare"]').click();
  await settle();

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await page.waitForFunction(() => window.wireframeHost?.format === 'wireframe-host-api/v1');
  await settle();
  const darkTokens = await tokens();
  check(darkTokens['--wf-color-paper'] === '#202022', `dark paper token drifted: ${darkTokens['--wf-color-paper']}`);
  check(darkTokens['--wf-color-outside'] === '#131314', `dark outside token drifted: ${darkTokens['--wf-color-outside']}`);
  check(darkTokens['--wf-color-ink'] === '#f5f5f3', `dark ink token drifted: ${darkTokens['--wf-color-ink']}`);
  check(contrast(darkTokens['--wf-color-ink'], darkTokens['--wf-color-paper']) >= 7, `dark ink/paper contrast below 7:1: ${darkTokens['--wf-color-ink']} on ${darkTokens['--wf-color-paper']}`);
  check(contrast(darkTokens['--wf-color-ink-muted'], darkTokens['--wf-color-paper']) >= 4.5, `dark muted ink/paper contrast below 4.5:1: ${darkTokens['--wf-color-ink-muted']} on ${darkTokens['--wf-color-paper']}`);
  const gridContrast = contrast(darkTokens['--wf-color-workspace-grid'], darkTokens['--wf-color-outside']);
  check(gridContrast > 1.05 && gridContrast < 2.5, `dark workspace grid contrast outside subtle-visible band: ${gridContrast}`);
  const darkGeometry = await page.evaluate(() => {
    const rect = document.querySelector('[data-node-id="button"]')?.getBoundingClientRect();
    return rect ? { width: rect.width, height: rect.height } : null;
  });
  check(Boolean(darkGeometry && darkGeometry.width > 8 && darkGeometry.height > 8), `dark mode content collapsed after reload: ${JSON.stringify(darkGeometry)}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'structural visual-state regression checks passed';
}
