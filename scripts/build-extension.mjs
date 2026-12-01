import { copyFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const standalone = 'dist/wireframe-standalone.html';
if (!existsSync(standalone)) {
  console.error('missing dist/wireframe-standalone.html; run npm run build first');
  process.exit(1);
}
copyFileSync(standalone, 'extension/wireframe-standalone.html');

const out = execFileSync('npx', ['--yes', '@vscode/vsce', 'package', '--out', 'wireframe-canvas.vsix'], {
  cwd: 'extension',
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit']
});
process.stdout.write(out);
console.log('extension packaged: extension/wireframe-canvas.vsix');
