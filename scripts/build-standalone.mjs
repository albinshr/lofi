import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const assets = join(dist, 'assets');
const jsFile = readdirSync(assets).find((file) => file.endsWith('.js'));
const cssFile = readdirSync(assets).find((file) => file.endsWith('.css'));
if (!jsFile || !cssFile) throw new Error('Build assets missing; run vite build first');

let html = readFileSync(join(dist, 'index.html'), 'utf8');
const js = readFileSync(join(assets, jsFile), 'utf8').replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(assets, cssFile), 'utf8');

html = html.replace(/<script type="module" crossorigin src="\/assets\/[^"]+"><\/script>/, () => `<script type="module">\n${js}\n</script>`);
html = html.replace(/<link rel="stylesheet" crossorigin href="\/assets\/[^"]+">/, () => `<style>\n${css}\n</style>`);

writeFileSync(join(dist, 'wireframe-standalone.html'), html);
writeFileSync(join(dist, 'index.html'), html);
console.log(`standalone build: dist/wireframe-standalone.html (${Math.round(html.length / 1024)} kB)`);
