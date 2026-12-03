// Browser regression for targeted intent-note composer, pins, editing, and deletion.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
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
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const button = label => [...document.querySelectorAll('button')].find(entry => entry.textContent === label);
  const clickControl = async (label) => {
    const target = [...document.querySelectorAll('button')].find((entry) => entry.textContent === label || entry.getAttribute('aria-label') === label);
    check(Boolean(target), `${label} control missing`);
    if (!target || target.disabled) return false;
    target.click();
    await settle();
    return true;
  };
  const canvas = document.querySelector('.canvas-viewport');
  const svg = document.querySelector('[data-wireframe-scene="true"]');
  Element.prototype.setPointerCapture = function setPointerCapture() {};
  Element.prototype.releasePointerCapture = function releasePointerCapture() {};
  const screenPoint = (world) => {
    const view = window.wireframeHost.viewport();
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
      pointerId: 9,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: point.x,
      clientY: point.y
    }));
  };
  const drag = async (from, to) => {
    pointer(svg, 'pointerdown', screenPoint(from), 1);
    pointer(canvas, 'pointermove', screenPoint(to), 1);
    await settle();
    pointer(canvas, 'pointerup', screenPoint(to));
    await settle();
  };

  await press('c');
  check(!document.querySelector('.intent-composer'), 'C with no selection must not open the composer');

  document.querySelector('[aria-label="Show keyboard shortcuts"]').click();
  await settle();
  check([...document.querySelectorAll('.hotkey-row')].some(row => row.textContent.includes('Create intent note for selection') && row.textContent.includes('C')), 'hotkey guide should document C');
  document.querySelector('[aria-label="Show keyboard shortcuts"]').click();
  await settle();

  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const base = scene();
  const target = base.nodes.at(-1);
  const baseRev = base.rev;

  await press('c');
  let composer = document.querySelector('.intent-composer');
  check(Boolean(composer), 'C with one selected node should open the composer');
  check(composer?.textContent.includes(target.id), 'composer should show the target id');
  await keyIn(document.querySelector('.intent-composer textarea'), 'Escape');
  document.querySelector('[aria-label="Create intent note"]')?.click();
  await settle();
  composer = document.querySelector('.intent-composer');
  check(Boolean(composer), 'selection-context note action should open the composer');
  let textarea = document.querySelector('.intent-composer textarea');
  check(document.activeElement === textarea, 'composer textarea should be autofocused');
  await typeText(textarea, 'cancel me');
  await keyIn(textarea, 'Escape');
  check(!document.querySelector('.intent-composer'), 'Escape should cancel the composer');
  check((scene().intentNotes ?? []).length === 0, 'Escape must not create a note');

  await press('c');
  textarea = document.querySelector('.intent-composer textarea');
  await typeText(textarea, 'make this screen simpler');
  await keyIn(textarea, 'Enter', { ctrlKey: true });
  const saved = scene();
  const notes = saved.intentNotes ?? [];
  check(saved.rev === baseRev, `save changed rev ${baseRev} → ${saved.rev}`);
  check(notes.length === 1, `save created ${notes.length} notes, expected 1`);
  const note = notes[0];
  check((note?.status ?? 'open') === 'open', 'saved note should be open');
  check(note?.body === 'make this screen simpler', 'saved note body mismatch');
  check(note?.targetIds?.join(',') === target.id, `note target ${note?.targetIds} expected ${target.id}`);
  check(!saved.nodes.some(node => node.id === note?.id) && !saved.edges.some(edge => edge.id === note?.id), 'note must not become a scene object');
  const pin = document.querySelector(`[data-intent-note-pin="${note?.id}"]`);
  check(Boolean(pin), 'open note should render a pin');
  if (pin) {
    const pinRect = pin.getBoundingClientRect();
    const targetAnchor = screenPoint({ x: target.bounds.x + target.bounds.width, y: target.bounds.y });
    check(Math.abs((pinRect.left + pinRect.width / 2) - (targetAnchor.x + 10)) < 2, 'pin should sit beside the node top-right x anchor');
    check(Math.abs((pinRect.top + pinRect.height / 2) - (targetAnchor.y - 12)) < 2, 'pin should sit beside the node top-right y anchor');
    pin.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    pin.click();
  }
  await settle();
  composer = document.querySelector('.intent-composer');
  textarea = document.querySelector('.intent-composer textarea');
  check(Boolean(composer), 'clicking an open pin should reopen the composer');
  check(textarea?.value === 'make this screen simpler', 'edit composer should preload the note body');
  await typeText(textarea, 'make this screen much simpler');
  document.querySelector('[aria-label="Save intent note"]').click();
  await settle();
  const edited = scene();
  check(edited.rev === baseRev, `edit changed rev ${baseRev} → ${edited.rev}`);
  check((edited.intentNotes ?? []).length === 1, 'edit should keep exactly one note');
  check(edited.intentNotes?.[0]?.id === note?.id, 'edit should preserve the note id');
  check(edited.intentNotes?.[0]?.body === 'make this screen much simpler', 'edit did not update the body');

  document.querySelector(`[data-intent-note-pin="${note?.id}"]`).click();
  await settle();
  document.querySelector('[aria-label="Delete intent note"]').click();
  await settle();
  const deleted = scene();
  check(deleted.rev === baseRev, `delete changed rev ${baseRev} → ${deleted.rev}`);
  check((deleted.intentNotes ?? []).length === 0, 'delete should remove the note');
  check(!document.querySelector(`[data-intent-note-pin="${note?.id}"]`), 'delete should remove the pin');
  check(!document.querySelector('.intent-composer'), 'delete should close the composer');

  document.querySelector('[aria-label="Arrow (A)"]').click();
  await settle();
  const view = window.wireframeHost.viewport();
  await drag({ x: view.camera.x - 180, y: view.camera.y - 120 }, { x: view.camera.x - 60, y: view.camera.y - 120 });
  const edge = scene().edges.at(-1);
  check(Boolean(edge), 'arrow drag should create an edge target');
  await press('c');
  composer = document.querySelector('.intent-composer');
  check(Boolean(composer), 'C with one selected edge should open the composer');
  check(composer?.textContent.includes(edge?.id), 'edge composer should show the edge id');
  textarea = document.querySelector('.intent-composer textarea');
  await typeText(textarea, 'make this connection intentional');
  await keyIn(textarea, 'Enter', { ctrlKey: true });
  const edgeNote = (scene().intentNotes ?? []).find(entry => entry.targetIds?.includes(edge?.id));
  check(Boolean(edgeNote), 'edge note was not saved');
  check(edgeNote?.status === 'open' || edgeNote?.status === undefined, 'edge note should start open');

  document.querySelector('[aria-label="Select (V)"]').click();
  await settle();
  const nodeElement = document.querySelector(`[data-node-id="${target.id}"]`);
  check(Boolean(nodeElement), 'screen node element missing for reselection');
  const targetCenter = screenPoint({ x: target.bounds.x + target.bounds.width / 2, y: target.bounds.y + target.bounds.height / 2 });
  if (nodeElement) {
    pointer(nodeElement, 'pointerdown', targetCenter, 1);
    pointer(canvas, 'pointerup', targetCenter);
    await settle();
  }
  await press('c');
  textarea = document.querySelector('.intent-composer textarea');
  check(Boolean(textarea), 'composer did not reopen for the screen target');
  await typeText(textarea, 'simplify this screen');
  await keyIn(textarea, 'Enter', { ctrlKey: true });
  const screenNote = (scene().intentNotes ?? []).find(entry => entry.targetIds?.includes(target.id));
  check(Boolean(screenNote), 'screen note was not saved');
  const beforeSend = scene();
  check((beforeSend.intentNotes ?? []).filter(entry => (entry.status ?? 'open') === 'open').length === 2, 'expected two open notes before send');
  check(window.wireframeHost.intentNotes().notes.every(entry => entry.status === 'open' && Array.isArray(entry.targetIds)), 'host intentNotes should normalize open status and target ids');

  const sendButton = document.querySelector('[aria-label="Send intent note batch"]');
  check(Boolean(sendButton), 'open notes should expose one Send batch control');
  sendButton?.click();
  await settle();
  await settle();
  const queued = scene();
  const noteIds = [edgeNote?.id, screenNote?.id].filter(Boolean);
  check(queued.rev === beforeSend.rev, `send changed visual rev ${beforeSend.rev} → ${queued.rev}`);
  check(noteIds.every(id => queued.intentNotes?.find(entry => entry.id === id)?.status === 'queued'), 'send did not lock both notes as queued');
  check(window.wireframeHost.intentNotes().notes.length === 2, 'host intentNotes read did not expose both notes');
  check(window.wireframeHost.pendingIntentNotes().notes.length === 2, 'host pendingIntentNotes read did not expose both queued notes');
  const packetNotes = window.wireframeHost.packet().intentNotes ?? [];
  check(noteIds.every(id => packetNotes.some(entry => entry.id === id && entry.body && entry.createdRev !== undefined)), 'agent packet missing queued note ids, bodies, or createdRev');
  check(packetNotes.every(entry => Array.isArray(entry.targetIds) && Array.isArray(entry.targetContext)), 'agent packet missing explicit target ids or target context');
  check(document.querySelector('.intent-batch')?.textContent.includes('No agent was triggered'), 'batch chrome must not claim the agent was triggered');
  check(document.querySelector('.intent-batch-prompt')?.textContent.includes('Process the queued wireframe intent notes'), 'manual host prompt missing');

  const makePatch = () => ({
    baseRev: scene().rev,
    ops: [
      { op: 'set', id: target.id, field: 'label', value: 'Simplified home', sourceNoteId: screenNote.id },
      { op: 'set', id: edge.id, field: 'role', value: 'depends-on', sourceNoteId: edgeNote.id }
    ]
  });
  const explanation = {
    inferredActions: ['apply the two targeted corrections'],
    notes: [
      { noteId: screenNote.id, recognizedInput: [`${screenNote.id}: simplify this screen`], inferredActions: [`label ${target.id} as Simplified home`], affectedTargets: [target.id], rationale: 'The note targets the screen explicitly.' },
      { noteId: edgeNote.id, recognizedInput: [`${edgeNote.id}: make this connection intentional`], inferredActions: [`infer ${edge.id} as depends-on`], affectedTargets: [edge.id], rationale: 'The note targets the edge explicitly.' }
    ]
  };
  const staged = await window.wireframeHost.stagePatch(makePatch(), explanation);
  check(staged.ok, `note patch staging failed: ${staged.message}`);
  await settle();
  const previewReady = scene();
  check(previewReady.rev === beforeSend.rev, 'staging a note patch changed the visual rev');
  check(noteIds.every(id => previewReady.intentNotes?.find(entry => entry.id === id)?.status === 'preview-ready'), 'staged provenance did not mark both notes preview-ready');
  check(Boolean(document.querySelector(`[data-intent-note-group="${screenNote.id}"]`)), 'preview is missing the screen note group');
  check(Boolean(document.querySelector(`[data-intent-note-group="${edgeNote.id}"]`)), 'preview is missing the edge note group');
  check(document.querySelector('.preview-panel')?.textContent.includes('label ' + target.id + ' as Simplified home'), 'preview note group missing inferred action');
  check(document.querySelector('.preview-panel')?.textContent.includes('The note targets the edge explicitly'), 'preview note group missing rationale');

  button('Cancel preview').click();
  await settle();
  const canceled = scene();
  check(canceled.rev === beforeSend.rev, `cancel changed visual rev ${beforeSend.rev} → ${canceled.rev}`);
  check(noteIds.every(id => (canceled.intentNotes?.find(entry => entry.id === id)?.status ?? 'open') === 'open'), 'cancel did not return both notes to open');

  const resent = await window.wireframeHost.sendIntentNotes();
  check(resent.ok, `host sendIntentNotes failed after cancel: ${resent.message}`);
  await settle();
  const restaged = await window.wireframeHost.stagePatch(makePatch(), explanation);
  check(restaged.ok, `restaging after cancel failed: ${restaged.message}`);
  await settle();
  button('Apply preview').click();
  await settle();
  const applied = scene();
  check(applied.rev > beforeSend.rev, `apply did not increment visual rev ${beforeSend.rev} → ${applied.rev}`);
  check(applied.nodes.find(node => node.id === target.id)?.label === 'Simplified home', 'applied patch missing screen label');
  check(applied.edges.find(entry => entry.id === edge.id)?.role === 'depends-on', 'applied patch missing edge role');
  for (const id of noteIds) {
    const note = applied.intentNotes?.find(entry => entry.id === id);
    check(note?.status === 'applied', `${id} was not marked applied`);
    check(note?.resolution?.rev === applied.rev, `${id} resolution rev mismatch`);
    check(typeof note?.resolution?.versionId === 'string' && note.resolution.versionId.length > 0, `${id} missing version provenance`);
  }
  check(window.wireframeHost.pendingIntentNotes().notes.length === 0, 'applied notes should leave the pending queue');
  check(window.wireframeHost.intentNotes().notes.length === 2, 'applied notes should remain readable for audit');
  check(!document.querySelector('.intent-batch'), 'resolved notes should hide the batch control');

  check(await clickControl('Approve version'), 'approve control after applying notes did not run');
  const cleanHandoff = await window.wireframeHost.implementationHandoff();
  check(cleanHandoff.ok, `handoff with resolved notes failed: ${cleanHandoff.message}`);
  const reselect = document.querySelector(`[data-node-id="${target.id}"]`);
  if (reselect) {
    pointer(reselect, 'pointerdown', targetCenter, 1);
    pointer(canvas, 'pointerup', targetCenter);
    await settle();
  }
  await press('c');
  textarea = document.querySelector('.intent-composer textarea');
  await typeText(textarea, 'one more unresolved correction');
  await keyIn(textarea, 'Enter', { ctrlKey: true });
  const blockedHandoff = await window.wireframeHost.implementationHandoff();
  check(!blockedHandoff.ok && blockedHandoff.message.includes('blocked by unresolved intent notes'), `handoff did not block an open working-copy note: ${blockedHandoff.message}`);

  if (failures.length) throw new Error(failures.join('; '));
  return 'intent-note keyboard, batching, provenance, and lifecycle regression checks passed';
})()
