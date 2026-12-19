import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sourceDir = path.resolve(__dirname, '..');
const mode = process.argv[2] || 'dev';
const extraArgs = process.argv.slice(3).filter((arg) => arg !== '--');
const hasPortArg = extraArgs.some(
  (a) => a === '--port' || a === '-p' || a.startsWith('--port=')
);

const COMMANDS = {
  dev: {
    entry: ['node_modules', 'next', 'dist', 'bin', 'next'],
    args: ['dev', ...(hasPortArg ? [] : ['--port', '3000']), ...extraArgs],
  },
  build: {
    entry: ['node_modules', 'next', 'dist', 'bin', 'next'],
    args: ['build', ...extraArgs],
  },
  start: {
    entry: ['node_modules', 'next', 'dist', 'bin', 'next'],
    args: ['start', ...(hasPortArg ? [] : ['--port', '3000']), ...extraArgs],
  },
  typecheck: {
    entry: ['node_modules', 'typescript', 'bin', 'tsc'],
    args: ['--noEmit', ...extraArgs],
  },
  test: {
    entry: ['node_modules', 'vitest', 'vitest.mjs'],
    args: ['run', ...extraArgs],
  },
  'test:watch': {
    entry: ['node_modules', 'vitest', 'vitest.mjs'],
    args: [...extraArgs],
  },
};

const targetCmd = COMMANDS[mode];
if (!targetCmd) {
  console.error(`Unknown mode: ${mode}`);
  process.exit(1);
}

function runNodeEntry(cwd, entryParts, args) {
  const scriptPath = path.join(cwd, ...entryParts);
  return spawn(process.execPath, [scriptPath, ...args], {
    cwd,
    stdio: 'inherit',
  });
}

// If local node_modules already exists here (e.g. NTFS drive), run directly.
const localNext = path.join(sourceDir, 'node_modules', 'next');
if (fs.existsSync(localNext)) {
  const child = runNodeEntry(sourceDir, targetCmd.entry, targetCmd.args);
  child.on('exit', (code) => process.exit(code ?? 0));
} else {
  // Running from Google DriveFS (H:\My Drive): mirror source to fast local NTFS runtime
  const baseLocal =
    process.env.LOCALAPPDATA ||
    path.join(process.env.USERPROFILE || process.cwd(), '.local-dev-runtime');
  const runtimeDir = path.join(
    baseLocal,
    'dev-node-modules',
    path.basename(sourceDir)
  );

  fs.mkdirSync(runtimeDir, { recursive: true });

  const syncSource = () => {
    const res = spawnSync(
      'robocopy',
      [
        sourceDir,
        runtimeDir,
        '/MIR',
        '/XD',
        'node_modules',
        '.next',
        '.git',
        '/XF',
        '*.tsbuildinfo',
        '/NFL',
        '/NDL',
        '/NJH',
        '/NJS',
        '/NP',
      ],
      { stdio: 'ignore' }
    );
    if ((res.status ?? 0) > 7) {
      console.error(`Failed to sync source to local NTFS runtime (code ${res.status})`);
      process.exit(1);
    }
  };

  console.log(`[local-runtime] Syncing source -> ${runtimeDir}`);
  syncSource();

  if (!fs.existsSync(path.join(runtimeDir, 'node_modules', 'next'))) {
    console.log('[local-runtime] Installing npm dependencies on local NTFS (one-time)...');
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const install = spawnSync(npmCmd, ['install', '--no-audit', '--no-fund'], {
      cwd: runtimeDir,
      stdio: 'inherit',
    });
    if (install.status !== 0) {
      process.exit(install.status ?? 1);
    }
  }

  // Watch src/ and public/ in dev mode so edits on Google Drive trigger instant Next.js HMR
  const watchers = [];
  let debounceTimer = null;
  if (mode === 'dev' || mode === 'test:watch') {
    for (const sub of ['src', 'public']) {
      const watchPath = path.join(sourceDir, sub);
      if (fs.existsSync(watchPath)) {
        try {
          const w = fs.watch(watchPath, { recursive: true }, () => {
            if (debounceTimer) clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
              syncSource();
            }, 250);
          });
          watchers.push(w);
        } catch {
          // Non-fatal if recursive watch unavailable
        }
      }
    }
  }

  const child = runNodeEntry(runtimeDir, targetCmd.entry, targetCmd.args);
  const cleanup = () => {
    watchers.forEach((w) => w.close());
  };
  process.on('SIGINT', () => {
    cleanup();
    child.kill('SIGINT');
  });
  child.on('exit', (code) => {
    cleanup();
    process.exit(code ?? 0);
  });
}
