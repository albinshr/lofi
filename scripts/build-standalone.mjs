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

const scriptPattern = /<script type="module" crossorigin src="\/assets\/[^"]+"><\/script>/;
const stylePattern = /<link rel="stylesheet" crossorigin href="\/assets\/[^"]+">/;
const hadExternalScript = scriptPattern.test(html);
const hadExternalStyle = stylePattern.test(html);

html = html.replace(scriptPattern, () => `<script type="module">\n${js}\n</script>`);
html = html.replace(stylePattern, () => `<style>\n${css}\n</style>`);

if (hadExternalScript && scriptPattern.test(html)) throw new Error('standalone build failed to inline the JavaScript entry asset');
if (hadExternalStyle && stylePattern.test(html)) throw new Error('standalone build failed to inline the CSS entry asset');
if (!/<script type="module">/.test(html)) throw new Error('standalone build missing inline JavaScript');
if (!/<style>/.test(html)) throw new Error('standalone build missing inline CSS');
if (/(?:src|href)="\/assets\//.test(html)) throw new Error('standalone build still references external build assets');

writeFileSync(join(dist, 'wireframe.html'), html);
writeFileSync(join(dist, 'index.html'), html);
console.log(`standalone build: dist/wireframe.html (${Math.round(html.length / 1024)} kB)`);
