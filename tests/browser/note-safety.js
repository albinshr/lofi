// Focused browser regression for intent-note approval safety, preview staleness, recovery, and id counters.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const waitFor = async (predicate) => {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (predicate()) return true;
      await settle();
    }
    return predicate();
  };
  const host = window.wireframeHost;
  const clickControl = async (label) => {
    const target = [...document.querySelectorAll('button')].find((entry) => entry.textContent === label || entry.getAttribute('aria-label') === label);
    check(Boolean(target), `${label} control missing`);
    if (!target || target.disabled) return false;
    target.click();
    await settle();
    return true;
  };
  const canvas = document.querySelector('.canvas-viewport');
  Element.prototype.setPointerCapture = function setPointerCapture() {};
  Element.prototype.releasePointerCapture = function releasePointerCapture() {};
  const press = async (key, modifiers = {}) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ...modifiers, bubbles: true, cancelable: true }));
    await settle();
  };
  const keyIn = async (element, key, modifiers = {}) => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, ...modifiers, bubbles: true, cancelable: true }));
    await settle();
  };
  const typeText = async (textarea, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(textarea, value);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const screenPoint = (world) => {
    const view = host.viewport();
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (world.x - view.camera.x) * view.camera.zoom + view.size.width / 2,
      y: rect.top + (world.y - view.camera.y) * view.camera.zoom + view.size.height / 2
    };
  };
  const pointer = (target, type, point, buttons = 0) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 11,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: point.x,
      clientY: point.y
    }));
  };
  const selectNode = async (id) => {
    document.querySelector('[aria-label="Select (V)"]')?.click();
    await settle();
    const node = scene().nodes.find(entry => entry.id === id);
    const element = document.querySelector(`[data-node-id="${id}"]`);
    if (!node || !element) return false;
    const point = screenPoint({ x: node.bounds.x + node.bounds.width / 2, y: node.bounds.y + node.bounds.height / 2 });
    pointer(element, 'pointerdown', point, 1);
    pointer(canvas, 'pointerup', point);
    await settle();
    return true;
  };
  const createNote = async (targetId, body) => {
    if (!await selectNode(targetId)) return null;
    await press('c');
    const textarea = document.querySelector('.intent-composer textarea');
    if (!textarea) return null;
    await typeText(textarea, body);
    await keyIn(textarea, 'Enter', { ctrlKey: true });
    return (scene().intentNotes ?? []).find(note => note.body === body)?.id ?? null;
  };
  const note = id => {
    const entry = (scene().intentNotes ?? []).find(candidate => candidate.id === id);
    return entry ? { ...entry, status: entry.status ?? 'open' } : entry;
  };
  const noteStatus = id => note(id)?.status ?? 'open';

  check((await host.importScene({
    title: 'Note safety',
    nodes: [{ id: 'cta', role: 'button', label: 'Go', x: 24, y: 24, width: 120, height: 44 }]
  })).ok, 'import failed');
  await settle();
  check(await clickControl('Approve version'), 'initial approval control did not run');
  const approvedRev = scene().rev;

  const blockingNote = await createNote('cta', 'post-approval correction');
  check(Boolean(blockingNote), 'could not create post-approval note');
  check(scene().rev === approvedRev, 'note creation changed the visual rev');
  check(host.summary().versions.workingCopyMatchesApproved === false, 'post-approval note did not make the approved working copy dirty');
  const blocked = await host.implementationHandoff();
  check(!blocked.ok, 'post-approval open note did not block handoff');

  check((await host.sendIntentNotes()).ok, 'could not queue post-approval note');
  await settle();
  document.querySelector('[aria-label="Dismiss pending intent notes"]')?.click();
  await settle();
  check(noteStatus(blockingNote) === 'dismissed', 'dismiss recovery did not dismiss the queued note');
  const dirtyAfterDismiss = await host.implementationHandoff();
  check(!dirtyAfterDismiss.ok && dirtyAfterDismiss.message.includes('unapproved changes'), `dismissed coordination edit did not require reapproval: ${dirtyAfterDismiss.message}`);
  check(await clickControl('Approve version'), 'same-rev coordination reapproval control did not run');
  const reapprovedHandoff = await host.implementationHandoff();
  check(reapprovedHandoff.ok, `handoff after same-rev coordination reapproval failed: ${reapprovedHandoff.message}`);
  check(scene().rev === approvedRev, `coordination reapproval changed visual rev ${approvedRev} → ${scene().rev}`);

  const badProvenance = await host.stagePatch({
    baseRev: scene().rev,
    ops: [{ op: 'set', id: 'cta', field: 'label', value: 'Bad provenance', sourceNoteId: 'missing-note' }]
  }, {});
  check(!badProvenance.ok && badProvenance.message.includes('unknown intent note provenance'), `unknown provenance was not rejected at staging: ${badProvenance.message}`);

  const resolutionNote = await createNote('cta', 'resolve without visual edits');
  check(Boolean(resolutionNote), 'could not create no-visual resolution note');
  check((await host.sendIntentNotes()).ok, 'could not queue no-visual resolution note');
  await settle();
  const noVisual = await host.stagePatch({ baseRev: scene().rev, ops: [] }, {
    sourceNoteId: resolutionNote,
    inferredActions: ['resolve the note without changing the visual scene'],
    changeList: ['resolve the note without changing the visual scene']
  });
  check(noVisual.ok, `no-visual note-resolution patch did not stage: ${noVisual.message}`);
  await settle();
  check(noteStatus(resolutionNote) === 'preview-ready', 'no-visual patch did not move its note to preview-ready');
  const beforeResolution = scene();
  check(await clickControl('Apply preview'), 'no-visual note-resolution apply control did not run');
  check(scene().rev === beforeResolution.rev, 'no-visual note resolution changed the visual rev');
  check(scene().nodes.find(node => node.id === 'cta')?.label === 'Go', 'no-visual note resolution changed the visual scene');
  check(noteStatus(resolutionNote) === 'applied' && note(resolutionNote)?.resolution?.rev === beforeResolution.rev, 'no-visual apply did not resolve the note at the same rev');

  const raceNote = await createNote('cta', 'race-sensitive replacement note');
  check(Boolean(raceNote), 'could not create replacement race note');
  check((await host.sendIntentNotes()).ok, 'could not queue replacement race note');
  await settle();
  check(noteStatus(raceNote) === 'queued', `replacement race note was not queued; status is ${noteStatus(raceNote)}`);
  const compact = host.scene();
  const replacement = structuredClone(compact);
  replacement.title = 'Replacement race';
  replacement.nodes.find(node => node.id === 'cta').label = 'Replacement applied';
  replacement.intentNotes = (replacement.intentNotes ?? []).filter(entry => entry.id !== raceNote);
  const stagedReplacement = await host.stagePatch({
    baseRev: compact.rev,
    ops: [{ op: 'replaceArtifact', artifact: replacement, sourceNoteId: raceNote }]
  }, { inferredActions: ['replace the artifact and clear the source note'] });
  check(stagedReplacement.ok, `replacement with note provenance did not stage: ${stagedReplacement.message}`);
  await settle();
  check(noteStatus(raceNote) === 'preview-ready', `replacement race note was not preview-ready after staging; status is ${noteStatus(raceNote)}; all notes ${(scene().intentNotes ?? []).map(entry => `${entry.id}:${entry.status}`).join(',')}`);
  const disclosure = document.querySelector('[data-replacement-note-changes="true"]');
  check(disclosure?.textContent.includes(`Removed: ${raceNote}`), 'replacement preview did not disclose the removed note id');
  check(disclosure?.textContent.includes(`Unresolved notes cleared: ${raceNote}`), 'replacement preview did not warn that an unresolved note would be cleared');

  const reopenButton = document.querySelector('[aria-label="Reopen pending intent notes"]');
  check(Boolean(reopenButton), `reopen recovery button missing while race note status is ${noteStatus(raceNote)}`);
  reopenButton?.click();
  await settle();
  check(noteStatus(raceNote) === 'open', `reopen recovery did not reopen the preview-ready note; status is ${noteStatus(raceNote)}; all notes ${(scene().intentNotes ?? []).map(entry => `${entry.id}:${entry.status}`).join(',')}; seeking ${raceNote}`);
  document.querySelector(`[data-intent-note-pin="${raceNote}"]`)?.click();
  await settle();
  const raceEditor = document.querySelector('.intent-composer textarea');
  check(Boolean(raceEditor), 'reopened race note did not open for editing');
  if (raceEditor) {
    await typeText(raceEditor, 'user edited the note after staging');
    document.querySelector('[aria-label="Save intent note"]')?.click();
    await settle();
  }
  check(note(raceNote)?.body === 'user edited the note after staging', 'race note body edit did not save');
  check(host.summary().preview?.stale === true, 'note mutation after staging did not mark the replacement preview stale');
  check(Boolean(document.querySelector('[data-preview-stale="true"]')), 'stale replacement warning is not visible before apply');
  const racedApplyButton = [...document.querySelectorAll('button')].find((entry) => entry.textContent === 'Apply preview');
  check(racedApplyButton?.disabled, 'stale replacement apply control was not disabled');
  racedApplyButton?.click();
  await settle();
  check(Boolean(note(raceNote)), 'raced replacement apply lost the user note');
  check(noteStatus(raceNote) === 'open', 'raced replacement apply changed the reopened note');
  check(scene().title === 'Note safety', 'raced replacement apply mutated the artifact title');
  check((await host.cancelPreview()).ok, 'could not cancel stale replacement preview');
  await settle();

  const cleanCompact = host.scene();
  const cleanReplacement = structuredClone(cleanCompact);
  cleanReplacement.title = 'Clean replacement applied';
  cleanReplacement.nodes.find(node => node.id === 'cta').label = 'Clean replacement';
  const cleanStage = await host.stagePatch({
    baseRev: cleanCompact.rev,
    ops: [{ op: 'replaceArtifact', artifact: cleanReplacement, sourceNoteId: raceNote }]
  }, { inferredActions: ['replace the artifact and resolve the source note'] });
  check(cleanStage.ok, `unraced replacement with note provenance did not stage: ${cleanStage.message}`);
  await settle();
  check(await clickControl('Apply preview'), 'unraced replacement apply control did not run');
  check(await waitFor(() => scene().title === 'Clean replacement applied'), 'unraced replacement did not apply its visual change');
  check(await waitFor(() => noteStatus(raceNote) === 'applied' && Boolean(note(raceNote)?.resolution)), 'unraced replacement did not resolve its source note');

  const movePatch = await host.stagePatch({ baseRev: scene().rev, ops: [{ op: 'move', id: 'cta', x: 120, y: 24 }] }, {});
  check(movePatch.ok, `visual move patch did not stage: ${movePatch.message}`);
  check(await clickControl('Apply preview'), 'visual move patch apply control did not run');
  await settle();
  const temporaryNote = await createNote('cta', 'temporary note for undo counter');
  check(Boolean(temporaryNote), 'could not create temporary undo-counter note');
  const counterAfterCreate = scene().metadata.nextNote;
  document.querySelector(`[data-intent-note-pin="${temporaryNote}"]`)?.click();
  await settle();
  document.querySelector('[aria-label="Delete intent note"]')?.click();
  await settle();
  check(!note(temporaryNote), 'temporary undo-counter note was not deleted');
  await press('z', { ctrlKey: true });
  check(scene().metadata.nextNote === counterAfterCreate, `undo reset nextNote ${counterAfterCreate} → ${scene().metadata.nextNote}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'note-safety approval, staleness, recovery, no-visual resolution, disclosure, and undo-counter checks passed';
})()
