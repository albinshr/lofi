import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const browserDir = dirname(fileURLToPath(import.meta.url));
const root = dirname(dirname(browserDir));
const requested = process.argv.slice(2);
const files = requested.length > 0
  ? requested
  : readdirSync(browserDir).filter((file) => file.endsWith('.js') || file.endsWith('.playwright.mjs')).sort();

let server;
let browser;
const failures = [];

try {
  server = await createServer({
    root,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0 }
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('Could not determine Vite test server port.');
  const baseUrl = `http://127.0.0.1:${address.port}/`;
  browser = await chromium.launch({ headless: true });

  for (const file of files) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error instanceof Error ? error.message : String(error)));
      await page.goto(baseUrl);
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.waitForFunction(() => window.wireframeHost?.format === 'wireframe-host-api/v1');
      const result = file.endsWith('.playwright.mjs')
        ? await (await import(pathToFileURL(join(browserDir, file)).href)).default(page)
        : await page.evaluate(readFileSync(join(browserDir, file), 'utf8'));
      if (pageErrors.length > 0) throw new Error(`browser page error(s): ${pageErrors.join(' | ')}`);
      console.log(`PASS ${file}: ${result}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${file}: ${message}`);
      console.error(`FAIL ${file}: ${message}`);
    } finally {
      await context.close().catch(() => {});
    }
  }
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
}

if (failures.length > 0) {
  console.error(`${failures.length} browser regression file(s) failed.`);
  process.exit(1);
}
console.log(`${files.length} browser regression file(s) passed.`);
