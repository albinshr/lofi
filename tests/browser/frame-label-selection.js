// Run in a disposable Chromium board with agent-browser eval --stdin.
(async () => {
  for (const kind of ['mobile', 'desktop']) {
    document.querySelector(`[aria-label="Add ${kind} screen"]`).click();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }
  document.execCommand('selectAll');
  const selected = window.getSelection().toString();
  window.getSelection().removeAllRanges();
  if (/Mobile \d|Desktop \d/.test(selected)) throw new Error(`Browser selected frame labels: ${selected}`);
  return 'Frame labels excluded from native text selection';
})()
