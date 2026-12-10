// Prepare the static site uploaded by Cloudflare Workers Builds.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist');

const lmDir = path.join(root, 'lm');
const slotsPath = path.join(lmDir, 'slots.json');
if (!existsSync(slotsPath)) throw new Error('LM Pack is not installed: export traveler_stay and Sim from LM Pack into the game root first.');
const slots = JSON.parse(readFileSync(slotsPath, 'utf8')).slots || {};
const body = slots.body;
if (typeof body !== 'string' || !existsSync(path.join(lmDir, 'packs', body, 'model.json')) || !existsSync(path.join(lmDir, 'packs', body, 'pack.json')) || !existsSync(path.join(lmDir, 'runtime', 'sim', 'index.js')) || !existsSync(path.join(lmDir, 'adapter.yaml')))
  throw new Error('LM Pack is incomplete: body data, Sim runtime, or game adapter is missing. See lm/README.md.');

execFileSync(process.execPath, ['tools/build_data.mjs'], { cwd: root, stdio: 'inherit' });

// Only clear the generated dist directory in this checkout.
rmSync(output, { recursive: true, force: true });
mkdirSync(output);
for (const file of ['index.html', 'LICENSE']) {
  copyFileSync(path.join(root, file), path.join(output, file));
}
for (const directory of ['assets', 'css', 'data', 'js', 'lm', 'vendor']) {
  cpSync(path.join(root, directory), path.join(output, directory), { recursive: true });
}

console.log('Cloudflare static site ready at dist/index.html');
