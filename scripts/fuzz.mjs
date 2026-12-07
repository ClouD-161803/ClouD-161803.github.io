import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const bombadil = '@antithesishq/bombadil@0.8.1';
const port = 4329;
const origin = `http://127.0.0.1:${port}/`;
const limit = process.argv[2] ?? '60s';
const viewports = [
  ['desktop', 1280, 800],
  ['phone', 390, 844],
];
const scratch = mkdtempSync(join(tmpdir(), 'site-fuzz-'));
const env = { ...process.env };

const run = (command, args, options = {}) => spawnSync(command, args, { stdio: 'inherit', env, ...options }).status;

const darwin = process.platform === 'darwin';
const clones = darwin ? join(dirname(spawnSync('getconf', ['DARWIN_USER_TEMP_DIR']).stdout.toString().trim()), 'X') : null;
const countClones = () =>
  clones && existsSync(clones)
    ? readdirSync(clones)
        .filter((name) => name.includes('code_sign_clone'))
        .reduce((sum, name) => sum + readdirSync(join(clones, name)).length, 0)
    : 0;

if (darwin && !env.CHROME) {
  const wrapper = join(scratch, 'chrome');
  writeFileSync(
    wrapper,
    '#!/bin/sh\nexec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --disable-features=MacAppCodeSignClone "$@"\n',
  );
  chmodSync(wrapper, 0o755);
  env.CHROME = wrapper;
}

if (run('node_modules/.bin/astro', ['build']) !== 0) process.exit(1);

const server = spawn('node_modules/.bin/astro', ['preview', '--port', String(port), '--host', '127.0.0.1', '--ignore-lock'], {
  stdio: 'ignore',
});
const stop = () => server.kill();
process.on('exit', stop);

for (let attempt = 0; ; attempt++) {
  try {
    if ((await fetch(origin)).ok) break;
  } catch {}
  if (attempt > 100) throw new Error(`the preview server did not answer at ${origin}`);
  await new Promise((resolve) => setTimeout(resolve, 100));
}

const before = countClones();
const failed = viewports.filter(([name, width, height]) => {
  console.log(`\nbombadil, ${name} at ${width}x${height}, for ${limit}`);
  const trace = join(scratch, `${name}.bin`);
  const args = ['--yes', bombadil, 'browser', 'test', origin, 'scripts/fuzz-spec.mjs'];
  args.push('--headless', '--exit-on-violation', '--time-limit', limit, '--width', String(width), '--height', String(height));
  return run('npx', [...args, '--output-path', trace]) !== 0;
});
const leaked = countClones() - before;

if (failed.length === 0) rmSync(scratch, { recursive: true, force: true });
else console.log(`\ntraces in ${scratch}`);
if (darwin) console.log(`code-sign clones of Chrome: ${before} before, ${before + leaked} after`);
if (leaked > 0) console.error(`${leaked} code-sign clones of Chrome were left in ${clones}`);
if (failed.length > 0) console.error(`properties violated at: ${failed.map(([name]) => name).join(', ')}`);
process.exit(failed.length > 0 || leaked > 0 ? 1 : 0);
