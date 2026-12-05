// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const waitFor = async (predicate) => {
    const start = Date.now();
    while (!predicate()) {
      if (Date.now() - start > 1500) return false;
      await frame();
    }
    return true;
  };
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const clickControl = async (label) => {
    const target = [...document.querySelectorAll('button')].find((entry) => entry.textContent === label || entry.getAttribute('aria-label') === label);
    check(Boolean(target), `${label} control missing`);
    if (!target || target.disabled) return false;
    target.click();
    await settle();
    return true;
  };
  const url = `${location.origin}/examples/customer-service.html`;

  const fixtureHtml = await (await fetch(url)).text();
  const imported = await host.importWebsite(url, fixtureHtml);
  check(imported.ok, `host-fetched website import failed: ${imported.message}`);
  check(scene().template === 'desktop', `expected desktop website scene, got ${scene().template}`);
  const agentTargetId = scene().nodes.find(node => node.source === 'agent')?.id;
  check(Boolean(agentTargetId), 'website import did not create an agent-generated target');

  const staged = await host.importScene({
    title: 'Tiny mobile',
    template: 'mobile',
    nodes: [
      { id: 'screen', primitive: 'group', role: 'screen.mobile', label: 'Home', x: 0, y: 0, width: 390, height: 844, zIndex: 1 },
      { id: 'cta', role: 'button', label: 'Go', x: 24, y: 760, width: 160, height: 44, parentId: 'screen', zIndex: 2 }
    ],
    edges: [{ id: 'cta-flow', fromId: 'cta', toId: 'screen', role: 'opens' }]
  });
  check(staged.ok, `replacement staging failed: ${staged.message}`);
  await waitFor(() => Boolean(document.querySelector('.preview-panel')));
  const panelText = document.querySelector('.preview-panel')?.textContent ?? '';
  check(panelText.includes('imported scene: “Tiny mobile”'), 'replacement preview mislabels compact scene input');
  check(panelText.includes('incoming UI wireframe: “Tiny mobile” (mobile, 2 nodes and 1 edge)'), 'replacement preview does not summarize the incoming artifact');
  check(panelText.includes('incoming labels: Home, Go'), 'replacement preview omits incoming key labels');
  check(panelText.includes('Entire current artifact'), 'replacement preview does not summarize wholesale affected targets');
  const halo = document.querySelector(`[data-node-id="${agentTargetId}"] > path[stroke*="--wf-color-accent"]`);
  check(Boolean(halo), 'affected agent-generated target has no preview halo');
  check(halo?.getAttribute('stroke-dasharray') === null, 'affected-target halo is dashed like normal agent-generated output');
  check(Number(halo?.getAttribute('stroke-width')) >= 3.5, `affected-target halo is too thin to distinguish: ${halo?.getAttribute('stroke-width')}`);

  const ghost = document.querySelector('[data-replacement-preview="true"]');
  check(Boolean(ghost), 'desktop-to-mobile replacement does not render incoming geometry before apply');
  const mobileFrameGhost = document.querySelector('[data-replacement-node="screen"]');
  check(mobileFrameGhost?.getAttribute('data-x') === '0', `mobile replacement ghost x is ${mobileFrameGhost?.getAttribute('data-x')}, expected 0`);
  check(mobileFrameGhost?.getAttribute('data-y') === '0', `mobile replacement ghost y is ${mobileFrameGhost?.getAttribute('data-y')}, expected 0`);
  check(mobileFrameGhost?.getAttribute('data-width') === '390', `mobile replacement ghost width is ${mobileFrameGhost?.getAttribute('data-width')}, expected 390`);
  check(mobileFrameGhost?.getAttribute('data-height') === '844', `mobile replacement ghost height is ${mobileFrameGhost?.getAttribute('data-height')}, expected 844`);
  const mobileEdgeGhost = document.querySelector('[data-replacement-edge="cta-flow"]');
  check(Boolean(mobileEdgeGhost), 'mobile replacement ghost omits incoming edge geometry');
  check(Math.abs(Number(mobileEdgeGhost?.getAttribute('data-from-y')) - 760) < 1, `mobile replacement ghost edge starts at y ${mobileEdgeGhost?.getAttribute('data-from-y')}, expected near 760`);
  check(ghost?.getAttribute('pointer-events') === 'none', 'replacement ghost intercepts pointer input');

  check(await clickControl('Apply preview'), 'replacement apply control did not run');
  await waitFor(() => Math.abs(host.viewport().camera.x - 195) < 1 && Math.abs(host.viewport().camera.y - 422) < 1);

  const current = scene();
  check(current.nodes.some(node => node.id === 'screen'), 'replacement did not preserve noncolliding screen id');
  check(current.nodes.some(node => node.id === 'cta' && node.parentId === 'screen'), 'replacement did not preserve noncolliding cta id and parent link');
  check(current.edges.some(edge => edge.id === 'cta-flow' && edge.fromId === 'cta' && edge.toId === 'screen'), 'replacement did not preserve edge id and endpoints');
  check(current.metadata.sourceUrl === undefined, `replacement leaked stale sourceUrl ${current.metadata.sourceUrl}`);
  check(current.metadata.prompt === undefined, `replacement leaked stale prompt ${current.metadata.prompt}`);

  const viewport = host.viewport();
  check(Math.abs(viewport.camera.x - 195) < 1, `replacement camera x ${viewport.camera.x}, expected centered near 195`);
  check(Math.abs(viewport.camera.y - 422) < 1, `replacement camera y ${viewport.camera.y}, expected centered near 422`);
  check(Boolean(document.querySelector('[data-node-id="screen"]')), 'replacement screen is not rendered after apply');

  const reverse = await host.importScene({
    title: 'Desktop replacement',
    template: 'desktop',
    nodes: [
      { id: 'desktop-screen', primitive: 'group', role: 'screen.desktop', label: 'Desktop', x: 0, y: 0, width: 1440, height: 900, zIndex: 1 },
      { id: 'desktop-cta', role: 'button', label: 'Desktop action', x: 64, y: 800, width: 190, height: 44, parentId: 'desktop-screen', zIndex: 2 }
    ],
    edges: [{ id: 'desktop-flow', fromId: 'desktop-cta', toId: 'desktop-screen', role: 'opens' }]
  });
  check(reverse.ok, `mobile-to-desktop replacement staging failed: ${reverse.message}`);
  await waitFor(() => Boolean(document.querySelector('[data-replacement-preview="true"]')));
  const reverseGhost = document.querySelector('[data-replacement-preview="true"]');
  check(Boolean(reverseGhost), 'mobile-to-desktop replacement does not render incoming geometry before apply');
  const desktopFrameGhost = document.querySelector('[data-replacement-node="desktop-screen"]');
  check(desktopFrameGhost?.getAttribute('data-width') === '1440', `desktop replacement ghost width is ${desktopFrameGhost?.getAttribute('data-width')}, expected 1440`);
  check(desktopFrameGhost?.getAttribute('data-height') === '900', `desktop replacement ghost height is ${desktopFrameGhost?.getAttribute('data-height')}, expected 900`);
  check(Boolean(document.querySelector('[data-replacement-edge="desktop-flow"]')), 'desktop replacement ghost omits incoming edge geometry');
  check(scene().title === 'Tiny mobile', `mobile-to-desktop replacement mutated artifact before apply: ${scene().title}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'replacement-continuity regression checks passed';
})()
