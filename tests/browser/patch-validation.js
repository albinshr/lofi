// Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const history = () => JSON.parse(localStorage.getItem('wireframe.version-history.v1'));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;

  const imported = await host.importScene({
    title: 'Patch validation',
    nodes: [{ id: 'cta', role: 'button', label: 'Go', x: 24, y: 24, width: 120, height: 44 }]
  });
  check(imported.ok, `import failed: ${imported.message}`);
  const baseRev = scene().rev;

  const missing = await host.stagePatch({ baseRev, ops: [{ op: 'move', id: 'missing', x: 48, y: 48 }] }, {});
  check(!missing.ok && missing.message.includes('missing node'), `missing-target patch did not fail at staging: ${missing.message}`);
  check(!document.querySelector('.preview-panel'), 'missing-target patch opened a preview');

  const noopMove = await host.stagePatch({ baseRev, ops: [{ op: 'move', id: 'cta', x: 24, y: 24 }] }, {});
  check(!noopMove.ok && noopMove.message.includes('no effect'), `no-op move did not fail at staging: ${noopMove.message}`);

  const noopSet = await host.stagePatch({ baseRev, ops: [{ op: 'set', id: 'cta', field: 'label', value: 'Go' }] }, {});
  check(!noopSet.ok && noopSet.message.includes('no effect'), `no-op set did not fail at staging: ${noopSet.message}`);
  check(scene().rev === baseRev, `rejected patches changed rev to ${scene().rev}`);
  check(history()?.versions.length === 1, `rejected patches created versions: ${history()?.versions.length}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'patch-validation regression checks passed';
})()
