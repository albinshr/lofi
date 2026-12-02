// Canonical intent-note correction proof on a dense internal-tool scene. Run with tests/browser/run.mjs on a fresh board.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const waitFor = async (predicate) => {
    const start = Date.now();
    while (!predicate()) {
      if (Date.now() - start > 1500) return false;
      await settle();
    }
    return true;
  };
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const history = () => JSON.parse(localStorage.getItem('wireframe.version-history.v1'));
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const buttonByText = label => [...document.querySelectorAll('button')].find(entry => entry.textContent === label);
  const buttonByAria = label => document.querySelector(`[aria-label="${label}"]`);
  const note = id => (scene().intentNotes ?? []).find(entry => entry.id === id);
  const noteStatus = id => note(id)?.status ?? 'open';

  const [draftResponse, correctionResponse] = await Promise.all([
    fetch(`${location.origin}/examples/intent-note-correction/support-console-draft.json`),
    fetch(`${location.origin}/examples/intent-note-correction/correction-patch.json`)
  ]);
  check(draftResponse.ok, `draft fixture fetch failed with ${draftResponse.status}`);
  check(correctionResponse.ok, `correction fixture fetch failed with ${correctionResponse.status}`);
  const draft = await draftResponse.json();
  const correction = await correctionResponse.json();

  const imported = await host.importScene(draft);
  check(imported.ok, `support-console draft import failed: ${imported.message}`);
  await settle();
  const baseRev = scene().rev;
  check(scene().title === 'Support console review queue', 'draft title missing after import');
  check(scene().nodes.length >= 25, `dense internal-tool scene has only ${scene().nodes.length} nodes`);
  check(scene().nodes.some(node => node.id === 'queuePanel' && node.role === 'list'), 'draft missing queue list');
  check(scene().nodes.some(node => node.id === 'detailPanel' && node.role === 'content.panel'), 'draft missing detail panel');
  check(scene().nodes.some(node => node.id === 'contextPanel'), 'draft missing customer context panel');
  check(!scene().edges.some(edge => edge.id === 'assignFlow' || edge.id === 'escalateFlow'), 'draft unexpectedly starts with correction flows');
  check(history()?.activeVersionId === 'v1', 'draft did not commit as v1');

  Element.prototype.setPointerCapture = function setPointerCapture() {};
  Element.prototype.releasePointerCapture = function releasePointerCapture() {};
  const viewport = document.querySelector('.canvas-viewport');
  const pointer = (target, type, x, y, buttons = 0) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 13,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons,
      clientX: x,
      clientY: y
    }));
  };
  const clickNode = async (id) => {
    const element = document.querySelector(`[data-node-id="${id}"]`);
    const rect = element?.getBoundingClientRect();
    check(Boolean(element && rect && rect.width > 0), `rendered node ${id} missing`);
    if (!element || !rect) return false;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    pointer(element, 'pointerdown', x, y, 1);
    pointer(viewport, 'pointerup', x, y);
    await settle();
    return host.selection()[0] === id;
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
  const createNote = async (targetId, body) => {
    check(await clickNode(targetId), `Select-tool click did not select ${targetId}`);
    await press('c');
    const composer = document.querySelector('.intent-composer');
    const textarea = document.querySelector('.intent-composer textarea');
    check(Boolean(composer), `C did not open the intent composer for ${targetId}`);
    check(composer?.textContent.includes(targetId), `composer is not anchored to ${targetId}`);
    if (!textarea) return null;
    await typeText(textarea, body);
    await keyIn(textarea, 'Enter', { ctrlKey: true });
    const created = (scene().intentNotes ?? []).find(entry => entry.body === body);
    check(Boolean(created), `note was not saved for ${targetId}`);
    check(created?.targetIds?.join(',') === targetId, `note target ${created?.targetIds} expected ${targetId}`);
    check((created?.status ?? 'open') === 'open', `note for ${targetId} did not start open`);
    check(created?.createdRev === baseRev, `note createdRev ${created?.createdRev}, expected ${baseRev}`);
    check(Number.isFinite(created?.anchor?.x) && Number.isFinite(created?.anchor?.y), `note for ${targetId} is missing its canvas anchor`);
    return created ?? null;
  };

  buttonByAria('Select (V)')?.click();
  await settle();
  const assignNote = await createNote('assignBtn', 'Connect this action to the owner selector.');
  const escalateNote = await createNote('escalateBtn', 'Connect this action to Tier 2 support.');
  check(assignNote?.id === 'c1', `first note id ${assignNote?.id}, expected deterministic c1 for the packaged patch`);
  check(escalateNote?.id === 'c2', `second note id ${escalateNote?.id}, expected deterministic c2 for the packaged patch`);
  check(scene().rev === baseRev, `note creation changed visual rev ${baseRev} → ${scene().rev}`);
  check(Boolean(document.querySelector('[data-intent-note-pin="c1"][data-status="open"]')), 'open assign note pin missing');
  check(Boolean(document.querySelector('[data-intent-note-pin="c2"][data-status="open"]')), 'open escalation note pin missing');

  const beforeSend = scene();
  const sendButton = buttonByAria('Send intent note batch');
  check(Boolean(sendButton), 'open notes do not expose the Send batch control');
  sendButton?.click();
  check(await waitFor(() => noteStatus('c1') === 'queued' && noteStatus('c2') === 'queued'), 'Send batch did not queue both notes');
  check(scene().rev === beforeSend.rev, `Send batch changed visual rev ${beforeSend.rev} → ${scene().rev}`);
  check(host.pendingIntentNotes().notes.map(entry => entry.id).join(',') === 'c1,c2', 'host pendingIntentNotes does not expose the queued c1/c2 batch');
  const packetNotes = host.packet('interpret', 'summary').intentNotes ?? [];
  check(packetNotes.some(entry => entry.id === 'c1' && entry.body === 'Connect this action to the owner selector.' && entry.createdRev === baseRev && entry.targetIds?.includes('assignBtn') && entry.targetContext?.length), 'agent packet missing c1 body, createdRev, or target context');
  check(packetNotes.some(entry => entry.id === 'c2' && entry.body === 'Connect this action to Tier 2 support.' && entry.createdRev === baseRev && entry.targetIds?.includes('escalateBtn') && entry.targetContext?.length), 'agent packet missing c2 body, createdRev, or target context');
  check(document.querySelector('.intent-batch-prompt')?.textContent.includes('Process the queued wireframe intent notes'), 'manual host prompt missing after Send batch');
  check(document.querySelector('.intent-batch')?.textContent.includes('No agent was triggered'), 'batch chrome must not claim automatic agent invocation');

  const stageCorrection = async () => {
    const staged = await host.stagePatch(correction.patch, correction.explanation);
    check(staged.ok, `agent correction patch did not stage: ${staged.message}`);
    await settle();
    return staged;
  };
  const assertPreviewBoundary = () => {
    check(scene().rev === baseRev, `visible preview mutated rev from ${baseRev} to ${scene().rev}`);
    check(!scene().edges.some(edge => edge.id === 'assignFlow'), 'preview added assignFlow before apply');
    check(!scene().edges.some(edge => edge.id === 'escalateFlow'), 'preview added escalateFlow before apply');
    check(noteStatus('c1') === 'preview-ready' && noteStatus('c2') === 'preview-ready', 'staged provenance did not mark both notes preview-ready');
    check(host.summary().preview?.patchOps === 2, 'summary does not expose the staged two-op patch');
    check(host.summary().preview?.stale === false, 'freshly staged note patch is unexpectedly stale');
    const panel = document.querySelector('.preview-panel');
    check(Boolean(panel), 'staged patch did not show a visible preview');
    check(Boolean(document.querySelector('[data-intent-note-group="c1"]')), 'preview missing per-note group c1');
    check(Boolean(document.querySelector('[data-intent-note-group="c2"]')), 'preview missing per-note group c2');
    check(panel?.textContent.includes('add assignFlow from assignBtn to ownerSelect'), 'preview missing c1 inferred action');
    check(panel?.textContent.includes('explicitly names Tier 2 support'), 'preview missing c2 rationale');
    check(panel?.textContent.includes('assignBtn, ownerSelect, assignFlow'), 'preview missing c1 affected targets');
  };

  await stageCorrection();
  assertPreviewBoundary();

  buttonByText('Cancel preview')?.click();
  check(await waitFor(() => !document.querySelector('.preview-panel')), 'Cancel preview did not close the preview panel');
  check(await waitFor(() => noteStatus('c1') === 'open' && noteStatus('c2') === 'open'), 'Cancel preview did not reopen both notes');
  check(scene().rev === baseRev, `Cancel preview changed visual rev ${baseRev} → ${scene().rev}`);
  check(!scene().edges.some(edge => edge.id === 'assignFlow' || edge.id === 'escalateFlow'), 'Cancel preview still mutated the scene');

  buttonByAria('Send intent note batch')?.click();
  check(await waitFor(() => noteStatus('c1') === 'queued' && noteStatus('c2') === 'queued'), 'reopened notes could not be sent as a batch again');
  await stageCorrection();
  assertPreviewBoundary();

  buttonByText('Apply preview')?.click();
  check(await waitFor(() => !document.querySelector('.preview-panel')), 'Apply preview did not close the preview panel');
  await settle();
  const applied = scene();
  const assignFlow = applied.edges.find(edge => edge.id === 'assignFlow');
  const escalateFlow = applied.edges.find(edge => edge.id === 'escalateFlow');
  check(applied.rev === baseRev + 1, `apply did not increment visual rev ${baseRev} → ${applied.rev}`);
  check(assignFlow?.fromId === 'assignBtn' && assignFlow?.toId === 'ownerSelect', 'applied patch did not connect assignment flow');
  check(assignFlow?.role === 'ui.assigns' && assignFlow?.label === 'assigns owner', 'applied patch missing assignment semantics');
  check(escalateFlow?.fromId === 'escalateBtn' && escalateFlow?.toId === 'tier2Target', 'applied patch did not connect escalation flow');
  check(escalateFlow?.role === 'ui.escalates' && escalateFlow?.label === 'escalates to tier 2', 'applied patch missing escalation semantics');
  check(assignFlow?.source === 'agent' && escalateFlow?.source === 'agent', 'applied flows did not preserve agent source');
  const appliedHistory = history();
  check(Boolean(appliedHistory?.activeVersionId), 'apply did not activate a version');
  for (const id of ['c1', 'c2']) {
    const resolved = applied.intentNotes?.find(entry => entry.id === id);
    check(resolved?.status === 'applied', `${id} was not marked applied`);
    check(resolved?.resolution?.rev === applied.rev, `${id} resolution rev ${resolved?.resolution?.rev}, expected ${applied.rev}`);
    check(resolved?.resolution?.versionId === appliedHistory?.activeVersionId, `${id} resolution version ${resolved?.resolution?.versionId}, expected active ${appliedHistory?.activeVersionId}`);
    check(typeof resolved?.resolution?.summary === 'string' && resolved.resolution.summary.length > 0, `${id} missing resolution summary`);
    check(resolved?.resolution?.confidence === correction.explanation.confidence, `${id} missing resolution confidence provenance`);
  }
  check(host.pendingIntentNotes().notes.length === 0, 'applied notes should leave the pending queue');
  check(host.intentNotes().notes.length === 2, 'applied notes should remain readable for audit');

  buttonByAria('Approve version')?.click();
  await settle();
  const approvedHistory = history();
  check(approvedHistory?.approvedVersionId === appliedHistory?.activeVersionId, `approved version ${approvedHistory?.approvedVersionId}, expected ${appliedHistory?.activeVersionId}`);
  check(host.summary().versions.workingCopyMatchesApproved === true, 'approved working copy is not clean');
  const handoff = await host.implementationHandoff();
  check(handoff.ok, `approved implementation handoff failed: ${handoff.message}`);
  check(handoff.markdown?.includes(`Approved version: ${appliedHistory?.activeVersionId} · rev ${applied.rev}`), 'handoff missing approved version/revision provenance');
  check(handoff.markdown?.includes('e|assignFlow|arrow|assignBtn|ownerSelect|ui.assigns|assigns owner'), 'handoff .wf missing connected assignment flow');
  check(handoff.markdown?.includes('e|escalateFlow|arrow|escalateBtn|tier2Target|ui.escalates|escalates to tier 2'), 'handoff .wf missing connected escalation flow');
  check(handoff.markdown?.includes('c|c1|applied') && handoff.markdown?.includes('c|c2|applied'), 'handoff .wf missing applied intent-note audit records');
  check(handoff.markdown?.includes('- None recorded.'), 'handoff unexpectedly reports unresolved questions');

  if (failures.length) throw new Error(failures.join('; '));
  return 'intent-note correction proof passed';
})()
