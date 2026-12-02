// Run with tests/browser/run.mjs on a fresh board.
// Exercises the canvas version controls: previous/next, compare, approve, stale-state visibility.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.lofiHost;
  const controls = () => document.querySelector('.version-controls');
  const button = (label) => document.querySelector(`[aria-label="${label}"]`);

  check(!controls(), 'version controls should stay hidden on an empty board');

  check((await host.importScene({
    title: 'Version controls',
    nodes: [{ id: 'cta', role: 'button', label: 'Go', x: 24, y: 24, width: 120, height: 44 }]
  })).ok, 'import failed');
  const compact = host.scene();
  const replacement = structuredClone(compact);
  replacement.nodes = [...replacement.nodes, { id: 'title', role: 'label', label: 'Title', x: 24, y: 96, width: 160, height: 32 }];
  check((await host.stagePatch({ baseRev: compact.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] })).ok, 'stage failed');
  check((await host.applyPreview()).ok, 'apply failed');
  await settle();

  check(controls(), 'version controls should appear once history exists');
  check(controls()?.textContent.includes('v2 · 2/2'), `readout should show v2 · 2/2, got: ${controls()?.textContent}`);
  check(button('Next version').disabled, 'next should be disabled on the latest version');
  check(!button('Previous version').disabled, 'previous should be enabled with an older version available');
  check(!controls().classList.contains('stale'), 'latest version should not be marked stale');

  button('Compare with previous version').click();
  await settle();
  check(button('Compare with previous version').ariaPressed === 'true', 'compare should press on');
  button('Compare with previous version').click();
  await settle();
  button('Compare with previous version').click();
  await settle();
  check(button('Compare with previous version').ariaPressed === 'false', 'compare should cycle back off');


  button('Previous version').click();
  await settle();
  check(controls().classList.contains('stale'), 'viewing an older version should mark controls stale');
  check(controls().textContent.includes('older version'), 'older-version flag should be visible');
  check(controls().textContent.includes('v1 · 1/2'), `readout should show v1 · 1/2, got: ${controls().textContent}`);
  check(host.summary().versions.viewingOlderVersion === true, 'summary should report viewing an older version');
  check(button('Compare with previous version').disabled, 'compare should be disabled on the oldest version (no earlier base)');

  button('Next version').click();
  await settle();
  check(!controls().classList.contains('stale'), 'returning to the latest version should clear the stale state');

  check(!button('Approve version').disabled, 'approve should be available before approval');
  button('Approve version').click();
  await settle();
  check(button('Approve version').disabled, 'approve should disable once the working copy is approved');
  check(controls().textContent.includes('approved'), 'approved state should be visible in the readout');
  check(host.summary().versions.workingCopyMatchesApproved === true, 'summary should report a clean approval');

  if (failures.length) throw new Error(failures.join('; '));
  return 'version-controls regression checks passed';
})()
