export default async function crossTabSyncRegression(page) {
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const second = await page.context().newPage();
  await second.goto(page.url());
  await second.waitForFunction(() => window.wireframeHost?.format === 'wireframe-host-api/v1');

  const scene = {
    title: 'Cross-tab board',
    template: 'desktop',
    nodes: [
      { id: 'synced-box', primitive: 'box', role: 'panel', label: 'Synced box', x: 0, y: 0, width: 180, height: 100 }
    ],
    edges: []
  };
  const result = await page.evaluate((input) => window.wireframeHost.importScene(input), scene);
  check(result.ok, `importScene failed in first tab: ${result.message}`);

  await second.waitForFunction(() => window.wireframeHost.scene().nodes.some((node) => node.id === 'synced-box'));
  await second.waitForFunction(() => window.wireframeHost.summary().versions.count === 1);
  const synced = await second.evaluate(() => ({
    node: window.wireframeHost.scene().nodes.find((node) => node.id === 'synced-box'),
    versions: window.wireframeHost.summary().versions
  }));
  check(synced.node?.label === 'Synced box', `second tab label is ${synced.node?.label}`);
  check(synced.node?.bounds?.width === 180, `second tab width is ${synced.node?.bounds?.width}`);
  check(synced.versions.activeVersionId === 'v1', `second tab active version is ${synced.versions.activeVersionId}`);

  await second.close();
  if (failures.length) throw new Error(failures.join('; '));
  return 'cross-tab storage sync regression checks passed';
}
