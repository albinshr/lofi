import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const installer = join(root, 'scripts', 'install-agent-space.cjs');
function git(cwd, args) {
  execFileSync('git', ['-C', cwd, ...args], { stdio: 'pipe' });
}

function commit(cwd, message) {
  git(cwd, ['add', '.']);
  execFileSync('git', ['-C', cwd, '-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', message]);
}

function runInstaller(source, target) {
  return spawnSync(process.execPath, [installer, '--install-only', '--dir', target], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, WIREFRAME_INSTALL_REPO_URL: pathToFileURL(source).href }
  });
}

it('installs and fast-forward updates an agent-space checkout without discarding changes', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'wireframe-install-test-'));
  try {
    const source = join(workspace, 'source');
    const target = join(workspace, 'target');
    mkdirSync(source);
    execFileSync('git', ['init', '-q', '-b', 'main', source]);
    writeFileSync(join(source, 'package.json'), JSON.stringify({
      name: 'wireframe-install-fixture',
      private: true,
      version: '0.0.1',
      scripts: { 'agent-space': 'node server.js', 'devin-space': 'node server.js' }
    }));
    writeFileSync(join(source, 'package-lock.json'), JSON.stringify({
      name: 'wireframe-install-fixture',
      version: '0.0.1',
      lockfileVersion: 3,
      requires: true,
      packages: { '': { name: 'wireframe-install-fixture', version: '0.0.1' } }
    }));
    writeFileSync(join(source, 'server.js'), 'console.log("fixture server");\n');
    commit(source, 'initial');

    const first = runInstaller(source, target);
    expect(first.status, first.stderr + first.stdout).toBe(0);
    expect(first.stdout).toContain('install-only verification complete');
    expect(readFileSync(join(target, 'package.json'), 'utf8')).toContain('wireframe-install-fixture');

    writeFileSync(join(source, 'marker.txt'), 'updated\n');
    commit(source, 'update');
    const second = runInstaller(source, target);
    expect(second.status, second.stderr + second.stdout).toBe(0);
    expect(readFileSync(join(target, 'marker.txt'), 'utf8').replace(/\r\n/g, '\n')).toBe('updated\n');

    writeFileSync(join(target, 'local-change.txt'), 'do not discard\n');
    const dirty = runInstaller(source, target);
    expect(dirty.status).toBe(1);
    expect(dirty.stderr).toContain('never discards user changes');
    expect(readFileSync(join(target, 'local-change.txt'), 'utf8')).toBe('do not discard\n');
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}, 20000);

it('rejects unknown arguments before doing install work', () => {
  const result = spawnSync(process.execPath, [installer, '--unknown'], { cwd: root, encoding: 'utf8' });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('unknown argument --unknown');
});

it('prints usage without installing when help is requested', () => {
  const result = spawnSync(process.execPath, [installer, '--help'], { cwd: root, encoding: 'utf8' });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('--devin');
  expect(result.stdout).toContain('WIREFRAME_INSTALL_DIR');
  expect(result.stderr).toBe('');
});
