// Run with Vite dev on a fresh board, e.g. clear storage, reload, then:
// agent-browser eval --stdin < tests/browser/website-import.js
(async () => {
  const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const scene = () => {
    const { pages, activePageId } = JSON.parse(localStorage.getItem('wireframe.pages.v1'));
    return pages.find(p => p.id === activePageId).artifact;
  };
  const failures = [];
  const check = (ok, message) => { if (!ok) failures.push(message); };
  const host = window.wireframeHost;
  const clickControl = async (label) => {
    const target = [...document.querySelectorAll('button')].find((entry) => entry.textContent === label || entry.getAttribute('aria-label') === label);
    check(Boolean(target), `${label} control missing`);
    if (!target || target.disabled) return false;
    target.click();
    await settle();
    return true;
  };
  const url = `${location.origin}/examples/customer-service.html`;

  check(host?.format === 'wireframe-host-api/v1', 'host bridge missing');
  const unassisted = await host.importWebsite(url);
  check(!unassisted.ok && unassisted.message.includes('does not make network requests'), `URL-only website import was not refused: ${unassisted.message}`);
  const fixtureHtml = await (await fetch(url)).text();
  const generated = await host.importWebsite(url, fixtureHtml);
  check(generated.ok, `host-fetched HTML import failed: ${generated.message}`);
  await settle();
  check(scene().kind === 'ui-wireframe', `expected UI wireframe, got ${scene().kind}`);
  check(scene().template === 'desktop', `expected desktop template, got ${scene().template}`);
  check(scene().metadata.sourceUrl === url, `expected sourceUrl ${url}, got ${scene().metadata.sourceUrl}`);
  check(scene().nodes.some(node => node.role === 'input' && node.label === 'Search customer service topics'), 'import missing search input');
  check(scene().nodes.some(node => node.role === 'doc.section' && node.label === 'Track your order'), 'import missing card title');
  check(scene().nodes.some(node => node.role === 'button' && node.label === 'Returns'), 'import missing action button');

  const html = '<!doctype html><html><head><title>Example Domain</title><meta name="description" content="Example hero copy."></head><body><nav><a href="/docs">Docs</a></nav><main><h1>Example hero</h1><a class="button" href="/start">Get started</a><article><h2>Fast setup</h2><p>Start in minutes.</p></article></main><footer>Example footer</footer></body></html>';
  const beforeReplacement = scene().title;
  const staged = await host.importWebsite('https://example.com', html);
  check(staged.ok, `supplied HTML import failed: ${staged.message}`);
  await settle();
  check(Boolean(document.querySelector('.preview-panel')), 'website replacement did not stage preview');
  check(scene().title === beforeReplacement, 'website replacement mutated artifact before apply');
  check(document.querySelector('.preview-panel')?.textContent.includes('website URL'), 'website replacement preview missing URL input');

  check(await clickControl('Apply preview'), 'website replacement apply control did not run');
  check(scene().title === 'Example Domain', `expected Example Domain, got ${scene().title}`);
  check(scene().nodes.some(node => node.role === 'navigation' && node.label === 'Docs'), 'supplied HTML import missing navigation');
  check(scene().nodes.some(node => node.role === 'button' && node.label === 'Get started'), 'supplied HTML import missing CTA');
  check(scene().nodes.some(node => node.role === 'footer' && node.label === 'Example footer'), 'supplied HTML import missing footer');

  if (failures.length) throw new Error(failures.join('; '));
  return 'website-import regression checks passed';
})()
