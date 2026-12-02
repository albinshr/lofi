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
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const clickControl = async (label) => {
    const target = [...document.querySelectorAll('button')].find((entry) => entry.textContent === label || entry.getAttribute('aria-label') === label);
    check(Boolean(target), `${label} control missing`);
    if (!target || target.disabled) return false;
    target.click();
    await settle();
    return true;
  };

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

  const identicalReplacement = structuredClone(scene());
  for (const node of identicalReplacement.nodes) {
    node.role ??= 'unknown';
    node.label ??= '';
    node.parentId ??= null;
    node.zIndex ??= 10;
    node.source ??= 'user';
    node.status ??= 'draft';
    node.confidence ??= 1;
    node.style = { stroke: 'ink', fill: 'paper', strokeWidth: 2, ...(node.style ?? {}) };
    node.layout = { snapped: false, constraints: [], ...(node.layout ?? {}) };
    node.intent ??= 'artifact';
  }
  identicalReplacement.status = 'draft';
  identicalReplacement.metadata = { createdBy: 'user', updatedBy: 'user', nextNode: 1, nextEdge: 1, ...identicalReplacement.metadata };
  const noopReplacement = await host.stagePatch({ baseRev, ops: [{ op: 'replaceArtifact', artifact: identicalReplacement }] }, {});
  check(!noopReplacement.ok && noopReplacement.message.includes('no effect'), `no-op replacement did not fail at staging: ${noopReplacement.message}`);

  const duplicateReplacement = structuredClone(identicalReplacement);
  duplicateReplacement.nodes.push(structuredClone(duplicateReplacement.nodes[0]));
  const duplicate = await host.stagePatch({ baseRev, ops: [{ op: 'replaceArtifact', artifact: duplicateReplacement }] }, {});
  check(!duplicate.ok && duplicate.message.includes('duplicate object id'), `duplicate replacement did not fail at staging: ${duplicate.message}`);

  check(!document.querySelector('.preview-panel'), 'rejected replacement opened a preview');
  check(scene().rev === baseRev, `rejected patches changed rev to ${scene().rev}`);
  check(history()?.versions.length === 1, `rejected patches created versions: ${history()?.versions.length}`);

  const compactScene = host.scene();
  const compactNoop = await host.stagePatch({ baseRev, ops: [{ op: 'replaceArtifact', artifact: compactScene }] }, {});
  check(!compactNoop.ok && compactNoop.message.includes('no effect'), `compact host.scene() no-op replacement did not fail cleanly: ${compactNoop.message}`);

  const compactRoundtrip = structuredClone(host.scene());
  compactRoundtrip.title = 'Round-tripped patch';
  compactRoundtrip.nodes[0].label = 'Round trip';
  const roundtrip = await host.stagePatch({ baseRev, ops: [{ op: 'replaceArtifact', artifact: compactRoundtrip }] }, {
    inferredActions: ['round-trip the compact scene with a renamed button'],
    affectedTargets: ['cta']
  });
  check(roundtrip.ok, `compact host.scene() replacement did not stage without manual rehydration: ${roundtrip.message}`);
  check(await clickControl('Apply preview'), 'compact host.scene() replacement apply control did not run');
  const currentCompact = host.scene();
  check(currentCompact.title === 'Round-tripped patch', `compact round-trip title is ${currentCompact.title}`);
  check(currentCompact.nodes[0]?.label === 'Round trip', `compact round-trip label is ${currentCompact.nodes[0]?.label}`);
  check(currentCompact.nodes[0]?.role === 'button', `compact round-trip role is ${currentCompact.nodes[0]?.role}`);
  check(Boolean(document.querySelector('[data-node-id="cta"]')), 'compact round-trip replacement is not rendered after apply');
  check(history()?.versions.length === 2, `compact round-trip did not create exactly one applied version: ${history()?.versions.length}`);

  const wfEdit = host.sceneWf().replace('Round trip', 'Count check');
  const countStaged = await host.replaceWf(wfEdit);
  check(countStaged.ok, `replaceWf count-check patch did not stage: ${countStaged.message}`);
  check(document.querySelector('.preview-panel')?.textContent.includes('Entire current artifact (1 object)'), `replacement affected-target count is wrong: ${document.querySelector('.preview-panel')?.textContent}`);
  const countCanceled = await host.cancelPreview();
  check(countCanceled.ok, `replaceWf count-check preview did not cancel: ${countCanceled.message}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'patch-validation regression checks passed';
})()
