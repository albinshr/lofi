// Run in a disposable browser on Wireframe, e.g. agent-browser --session ID eval --stdin < tests/browser/keyboard.js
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
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  document.querySelector('[aria-label="Add mobile screen"]').click();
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
  for (const [key, label] of [['v', 'Select'], ['d', 'Draw'], ['e', 'Erase'], ['t', 'Text']]) {
    await press(key);
    check(document.querySelector(`[aria-label="${label} (${key.toUpperCase()})"]`).ariaPressed === 'true', `${key} should select ${label}`);
  }
  const snap = document.querySelector('[aria-label="Toggle autosnap"]');
  const wasOn = snap.ariaPressed === 'true';
  await press('a');
  check(snap.ariaPressed === String(!wasOn), 'A should toggle autosnap');
  check(localStorage.getItem('wireframe.autosnap') === (wasOn ? 'off' : 'on'), 'snap preference should persist');
  await press('a', { repeat: true });
  await press('a', { ctrlKey: true });
  check(snap.ariaPressed === String(!wasOn), 'repeat and Ctrl+A must not toggle autosnap');
  await press('a');
  check(snap.ariaPressed === String(wasOn), 'second A should restore autosnap');
  if (failures.length) throw new Error(failures.join('; '));
  return 'keyboard regression checks passed';
})()
