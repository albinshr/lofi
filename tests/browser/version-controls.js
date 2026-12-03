// Run with tests/browser/run.mjs on a fresh board.
// Exercises the canvas version controls: first approval, previous/next, compare, revert, dirty state, and delete-all recovery.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const controls = () => document.querySelector('.version-controls:not(.first-version)') || document.querySelector('.version-controls');
  const button = (label) => document.querySelector(`[aria-label="${label}"]`);
  const compareButton = () => [...document.querySelectorAll('.version-controls .version-action')].find((entry) => entry.textContent.startsWith('Compare'));
  const approveButton = () => [...document.querySelectorAll('.version-controls:not(.first-version) .version-action')].find((entry) => entry.textContent.includes('Approve'));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find((page) => page.id === activePageId).artifact;
  };

  check(!controls(), 'version controls should stay hidden on an empty board');
  button('Show keyboard shortcuts').click();
  await settle();
  check([...document.querySelectorAll('.hotkey-row')].some((row) => row.textContent.includes('Apply agent preview') && row.textContent.includes('Enter')), 'hotkey guide should document Enter for preview apply');
  button('Show keyboard shortcuts').click();
  await settle();
  const drawEmpty = [...document.querySelectorAll('.empty-actions button')].find((entry) => entry.textContent === 'Draw with Shape');
  check(Boolean(drawEmpty), 'empty-state draw action should exist');
  drawEmpty.click();
  await settle();
  check(!document.querySelector('.empty-state'), 'Draw with Shape should dismiss the empty-state overlay so drawing is possible');

  button('Choose screen type').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  check(scene().nodes.length > 0, 'manual screen insertion should create content');
  check(Boolean(button('Approve first version')), 'manual content without history should expose first-version approval');
  check(document.body.textContent.includes('unversioned working copy'), 'first-version affordance should explain the unversioned working copy');
  button('Approve first version').click();
  await settle();
  check(controls()?.textContent.includes('v1 · 1/1'), `first approval should create v1, got: ${controls()?.textContent}`);

  const compact = host.scene();
  const replacement = structuredClone(compact);
  replacement.nodes = [...replacement.nodes, { id: 'title', role: 'label', label: 'Title', x: 24, y: 96, width: 160, height: 32 }];
  check((await host.stagePatch({ baseRev: compact.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] })).ok, 'stage failed');
  await settle();

  const cancelPreview = [...document.querySelectorAll('.preview-actions button')].find((entry) => entry.textContent === 'Cancel preview');
  check(Boolean(cancelPreview), 'cancel preview button should exist');
  const revBeforeEnter = host.scene().rev;
  cancelPreview.focus();
  const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  cancelPreview.dispatchEvent(enterEvent);
  await settle();
  check(!enterEvent.defaultPrevented, 'Enter on a focused button should not be prevented by the global preview shortcut');
  check(host.scene().rev === revBeforeEnter && Boolean(document.querySelector('.preview-panel')), 'Enter on Cancel must not apply the preview');
  cancelPreview.click();
  await settle();
  check(!document.querySelector('.preview-panel') && host.scene().rev === revBeforeEnter, 'Cancel preview should cancel without applying');

  check((await host.stagePatch({ baseRev: compact.rev, ops: [{ op: 'replaceArtifact', artifact: replacement }] })).ok, 'restage failed');
  const applyPreview = [...document.querySelectorAll('button')].find((entry) => entry.textContent === 'Apply preview');
  check(Boolean(applyPreview && !applyPreview.disabled), 'Apply preview control missing or disabled');
  applyPreview?.click();
  await settle();

  check(controls(), 'version controls should appear once history exists');
  check(controls()?.textContent.includes('v2 · 2/2'), `readout should show v2 · 2/2, got: ${controls()?.textContent}`);
  check(button('Next version').disabled, 'next should be disabled on the latest version');
  check(!button('Previous version').disabled, 'previous should be enabled with an older version available');
  check(!controls().classList.contains('stale'), 'latest version should not be marked stale');

  compareButton().click();
  await settle();
  check(compareButton().ariaPressed === 'true', 'compare should press on');
  check(compareButton().getAttribute('aria-label') === 'Compare with previous version: showing previous version', `compare aria should report previous side, got: ${compareButton().getAttribute('aria-label')}`);
  check(compareButton().textContent.includes('previous'), 'compare button should visibly report the previous side');
  check(document.querySelector('.compare-chrome')?.textContent.includes('editing is locked'), 'compare chrome should explain that editing is locked');
  check(Boolean(button('Exit compare')), 'compare chrome should include Exit compare');
  check(approveButton().disabled, 'approve should be disabled while compare shows the previous version');
  check(approveButton().getAttribute('aria-describedby') === 'approve-compare-help' && document.getElementById('approve-compare-help')?.textContent.includes('previous version'), 'disabled approve should explain the compare-side ambiguity');

  button('Revert working copy to v1').click();
  await settle();
  check(controls().classList.contains('stale'), 'reverting to v1 should mark controls stale');
  check(controls().textContent.includes('older version'), 'older-version flag should be visible after revert');
  check(controls().textContent.includes('v1 · 1/2'), `readout should show v1 · 1/2 after revert, got: ${controls().textContent}`);
  check(host.summary().versions.viewingOlderVersion === true, 'summary should report viewing an older version');
  check(compareButton().disabled, 'compare should be disabled on the oldest version (no earlier base)');

  button('Next version').click();
  await settle();
  check(!controls().classList.contains('stale'), 'returning to the latest version should clear the stale state');
  check(controls().textContent.includes('v2 · 2/2'), `readout should return to v2 · 2/2, got: ${controls().textContent}`);

  compareButton().click();
  await settle();
  compareButton().click();
  await settle();
  check(compareButton().getAttribute('aria-label') === 'Compare with previous version: showing current version', `compare aria should report current side, got: ${compareButton().getAttribute('aria-label')}`);
  check(document.querySelector('.compare-chrome')?.textContent.includes('showing current'), 'compare chrome should visibly report the current side');
  button('Exit compare').click();
  await settle();
  check(compareButton().ariaPressed === 'false', 'Exit compare should close compare mode');
  check(compareButton().getAttribute('aria-label') === 'Compare with previous version' && compareButton().ariaPressed === 'false', 'compare aria/pressed state should report off after exit');

  check(!approveButton().disabled, 'approve should be available before approval');
  approveButton().click();
  await settle();
  check(approveButton().disabled, 'approve should disable once the working copy is approved');
  check(controls().textContent.includes('approved'), 'approved state should be visible in the readout');
  check(host.summary().versions.workingCopyMatchesApproved === true, 'summary should report a clean approval');

  button('Choose screen type').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  check(controls().textContent.includes('working copy · unversioned edits based on v2'), `manual edit should expose dirty working-copy state, got: ${controls().textContent}`);

  document.querySelector('[aria-label="Select (V)"]').click();
  await settle();
  Element.prototype.setPointerCapture = function setPointerCapture() {};
  const viewport = document.querySelector('.canvas-viewport');
  const pointer = (target, type, x, y, shiftKey = false) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y,
      shiftKey
    }));
  };
  const ids = host.scene().nodes.map((node) => node.id);
  for (const [index, id] of ids.entries()) {
    const element = document.querySelector(`[data-node-id="${id}"]`);
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    pointer(element, 'pointerdown', x, y, index > 0);
    pointer(viewport, 'pointerup', x, y, index > 0);
    await settle();
  }
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  await settle();
  check(host.scene().nodes.length === 0, `manual delete should empty the working copy, got ${host.scene().nodes.length} nodes`);
  check(Boolean(controls()), 'version controls should remain visible after deleting all content');
  check(controls()?.textContent.includes('working copy · unversioned edits based on v2'), 'delete-all working copy should remain labeled as unversioned edits');

  button('Previous version').click();
  await settle();
  check(host.scene().nodes.length > 0, 'previous-version controls should recover content after delete-all');

  if (failures.length) throw new Error(failures.join('; '));
  return 'version-controls regression checks passed';
})()
