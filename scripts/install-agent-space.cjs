#!/usr/bin/env node
'use strict';

const { existsSync, mkdirSync } = require('node:fs');
const { homedir, platform } = require('node:os');
const { dirname, join } = require('node:path');
const { spawnSync } = require('node:child_process');

const DEFAULT_REF = 'main';
const DEFAULT_REPO = 'https://github.com/albinshr/wireframe.git';

function fail(message) {
  console.error(`wireframe installer: ${message}`);
  process.exit(1);
}

function usage() {
  console.log(`Usage: node scripts/install-agent-space.cjs [--devin|--agent-space] [--install-only] [--dir <path>]

Bootstrap from a shell:
  curl -fsSL https://raw.githubusercontent.com/albinshr/wireframe/main/scripts/install-agent-space.cjs | node - --devin

Options:
  --devin         install, configure Devin MCP, and open the live canvas
  --agent-space   install and start the generic MCP agent space (default)
  --install-only  install or update, run npm ci, and exit without starting
  --dir <path>    override the user-owned install location
  --help          show this help

Environment:
  WIREFRAME_INSTALL_DIR  default install directory when --dir is not used`);
}

function parseArgs(argv) {
  const options = { devin: false, installOnly: false, dir: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--devin') options.devin = true;
    else if (arg === '--agent-space') options.devin = false;
    else if (arg === '--install-only') options.installOnly = true;
    else if (arg === '--dir') {
      index += 1;
      if (!argv[index]) fail('--dir requires a path');
      options.dir = argv[index];
    } else {
      fail(`unknown argument ${arg}; use --devin, --agent-space, --install-only, --dir <path>, or --help`);
    }
  }
  return options;
}

function supportedNode(version) {
  const match = /^v(\d+)\.(\d+)\./.exec(version);
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return (major === 22 && minor >= 12) || major === 24 || major >= 26;
}

function npmCommand() {
  return platform() === 'win32' ? 'npm.cmd' : 'npm';
}

function needsShell(command) {
  return platform() === 'win32' && /\.(cmd|bat)$/i.test(command);
}

function commandExists(command, args = ['--version']) {
  const result = spawnSync(command, args, { stdio: 'ignore', shell: needsShell(command) });
  return !result.error && result.status === 0;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options, shell: needsShell(command) });
  if (result.error) throw new Error(`${command} failed to start: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`);
}

function output(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options, shell: needsShell(command) });
  if (result.error) throw new Error(`${command} failed to start: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`);
  return String(result.stdout).trim();
}

function defaultInstallDir() {
  if (platform() === 'win32') return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'wireframe', 'agent-space');
  const dataHome = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  return join(dataHome, 'wireframe', 'agent-space');
}

function ensurePrerequisites() {
  if (!supportedNode(process.version)) {
    fail(`unsupported Node.js ${process.version}; install Node.js ^22.12.0, ^24.0.0, or >=26.0.0`);
  }
  if (!commandExists('git')) fail('git is not installed or not on PATH');
  if (!commandExists(npmCommand())) fail('npm is not installed or not on PATH');
}

function installOrUpdate({ dir, repo, ref }) {
  if (!existsSync(dir)) {
    mkdirSync(dirname(dir), { recursive: true });
    console.log(`wireframe installer: cloning ${repo} (${ref}) into ${dir}`);
    run('git', ['clone', '--depth', '1', '--branch', ref, repo, dir]);
    return 'installed';
  }
  if (!existsSync(join(dir, '.git'))) {
    fail(`${dir} already exists and is not a wireframe git checkout; choose another --dir or move it aside`);
  }
  const dirty = output('git', ['-C', dir, 'status', '--porcelain']);
  if (dirty) {
    fail(`${dir} has uncommitted changes; commit, move, or remove them before updating. The installer never discards user changes.`);
  }
  console.log(`wireframe installer: updating ${dir} from ${repo} (${ref})`);
  run('git', ['-C', dir, 'pull', '--ff-only', 'origin', ref]);
  return 'updated';
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }
  ensurePrerequisites();
  const dir = options.dir || process.env.WIREFRAME_INSTALL_DIR || defaultInstallDir();
  const repo = process.env.WIREFRAME_INSTALL_REPO_URL || DEFAULT_REPO;
  const ref = process.env.WIREFRAME_INSTALL_REF || DEFAULT_REF;
  const action = installOrUpdate({ dir, repo, ref });

  console.log(`wireframe installer: running npm ci in ${dir}`);
  run(npmCommand(), ['ci'], { cwd: dir });
  console.log(`wireframe installer: ${action} at ${dir}`);

  if (options.installOnly) {
    console.log('wireframe installer: install-only verification complete');
    return;
  }

  const script = options.devin ? 'devin-space' : 'agent-space';
  console.log(`wireframe installer: starting npm run ${script}`);
  if (options.devin) console.log('wireframe installer: Devin mode may register the user-scope wireframe MCP adapter and open an external browser');
  run(npmCommand(), ['run', script], { cwd: dir });
}

try {
  main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
