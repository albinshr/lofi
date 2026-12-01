// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const url = `${location.origin}/examples/customer-service.html`;

  const imported = await host.generate(url);
  check(imported.ok, `website import failed: ${imported.message}`);
  check(scene().template === 'desktop', `expected desktop website scene, got ${scene().template}`);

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
  const applied = await host.applyPreview();
  check(applied.ok, `replacement apply failed: ${applied.message}`);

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

  if (failures.length) throw new Error(failures.join('; '));
  return 'replacement-continuity regression checks passed';
})()
