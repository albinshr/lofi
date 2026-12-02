import { copyFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const standalone = 'dist/lofi.html';
if (!existsSync(standalone)) {
  console.error('missing dist/lofi.html; run npm run build first');
  process.exit(1);
}
copyFileSync(standalone, 'extension/lofi.html');

const out = execFileSync('npx', ['--yes', '@vscode/vsce@4.1.1', 'package', '--out', 'lofi-canvas.vsix'], {
  cwd: 'extension',
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit']
});
process.stdout.write(out);
console.log('extension packaged: extension/lofi-canvas.vsix');
