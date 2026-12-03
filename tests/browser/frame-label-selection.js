// Run in a disposable Chromium board with agent-browser eval --stdin.
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  for (const kind of ['mobile', 'desktop']) {
    document.querySelector('[aria-label="Choose screen type"]').click();
    await settle();
    document.querySelector(`[data-screen-menu-item="${kind}"]`).click();
    await settle();
  }
  document.execCommand('selectAll');
  const selected = window.getSelection().toString();
  window.getSelection().removeAllRanges();
  if (/Mobile \d|Desktop \d/.test(selected)) throw new Error(`Browser selected frame labels: ${selected}`);
  return 'Frame labels excluded from native text selection';
})()
