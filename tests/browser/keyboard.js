// Run in a disposable browser on wireframe, e.g. agent-browser --session ID eval --stdin < tests/browser/keyboard.js
// Exercises the mounted app, not the shortcut or screen helpers in isolation.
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
  const dispatchClipboard = async (type, data) => {
    const transfer = new DataTransfer();
    if (data) transfer.setData('text/plain', data);
    const event = new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData: transfer });
    window.dispatchEvent(event);
    await settle();
    return { event, transfer };
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const initial = scene();
  const screen = initial.nodes.at(-1);
  const x = () => scene().nodes.find(n => n.id === screen.id).bounds.x;
  await press('ArrowRight');
  check(x() === screen.bounds.x + 1, `ArrowRight moved ${x() - screen.bounds.x} world px, expected 1`);
  const beforeShift = x();
  await press('ArrowRight', { shiftKey: true });
  check(x() === beforeShift + 8, `Shift+ArrowRight moved ${x() - beforeShift} world px, expected 8`);
  for (const mod of ['ctrlKey', 'metaKey']) {
    const current = scene();
    await press('d', { [mod]: true });
    check(scene().nodes.length === current.nodes.length + 1 && scene().rev === current.rev + 1,
      `${mod}+D: ${current.nodes.length} → ${scene().nodes.length} nodes; expected one duplicate`);
  }
  const rev = scene().rev;
  await press('z', { ctrlKey: true });
  check(scene().rev === rev + 1, `undo: rev ${rev} → ${scene().rev}; expected ${rev + 1}`);
  await press('z', { ctrlKey: true, shiftKey: true });
  check(scene().rev === rev + 2, `redo: rev ${scene().rev}; expected ${rev + 2}`);
  for (const [key, label] of [['v', 'Select'], ['d', 'Shape'], ['a', 'Arrow'], ['e', 'Erase'], ['t', 'Text'], ['l', 'Line']]) {
    await press(key);
    check(document.querySelector(`[aria-label="${label} (${key.toUpperCase()})"]`).ariaPressed === 'true', `${key} should select ${label}`);
  }
  const snap = document.querySelector('[aria-label="Toggle autosnap"]');
  const wasOn = snap.ariaPressed === 'true';
  await press('s');
  check(snap.ariaPressed === String(!wasOn), 'S should toggle autosnap');
  check(localStorage.getItem('wireframe.autosnap') === (wasOn ? 'off' : 'on'), 'snap preference should persist');
  await press('s', { repeat: true });
  await press('s', { ctrlKey: true });
  check(snap.ariaPressed === String(!wasOn), 'repeat and Ctrl+S must not toggle autosnap');
  await press('s');
  check(snap.ariaPressed === String(wasOn), 'second S should restore autosnap');
  document.querySelector('[aria-label="Choose screen type"]').click();
  await settle();
  document.querySelector('[data-screen-menu-item="mobile"]').click();
  await settle();
  const clipboardBase = scene();
  const baseCount = clipboardBase.nodes.length;
  const copied = await dispatchClipboard('copy');
  const copiedText = copied.transfer.getData('text/plain');
  check(copied.event.defaultPrevented && copiedText.includes('wireframe-clipboard/v1'), 'copy should write a scene fragment');
  const copiedCount = JSON.parse(copiedText).nodes.length;
  await dispatchClipboard('paste', copiedText);
  check(scene().nodes.length === baseCount + copiedCount, `paste: ${scene().nodes.length} nodes, expected ${baseCount + copiedCount}`);
  await dispatchClipboard('cut');
  check(scene().nodes.length === baseCount, `cut: ${scene().nodes.length} nodes, expected ${baseCount}`);
  await dispatchClipboard('paste', copiedText);
  check(scene().nodes.length === baseCount + copiedCount, `cut paste: ${scene().nodes.length} nodes, expected ${baseCount + copiedCount}`);
  if (failures.length) throw new Error(failures.join('; '));
  return 'keyboard regression checks passed';
})()
