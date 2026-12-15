// Capture the 4 dossier screenshots from the real game in headless Chromium,
// and run the scripted playthrough (?playtest=1) checking for console errors.
// Usage: node capture.mjs
import { spawn, execFileSync } from 'node:child_process';
import { statSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const here = fileURLToPath(new URL('.', import.meta.url));
const gameRoot = join(here, 'game');
const chrome = join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const server = createServer(async (req, res) => {
  const rel = (req.url || '/').split('?')[0];
  const path = normalize(join(gameRoot, rel === '/' ? 'index.html' : rel));
  if (!path.startsWith(gameRoot)) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

function runChrome(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(chrome, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

const shots = [
  ['1-cover.jpg', 'cover'], ['2-lens.jpg', 'lens'],
  ['3-choice.jpg', 'choice'], ['4-win.jpg', 'win'],
];
await mkdir(join(here, 'screenshots'), { recursive: true });
for (const [name, shot] of shots) {
  const png = join(here, 'screenshots', name.replace('.jpg', '.png'));
  const jpg = join(here, 'screenshots', name);
  const url = `http://127.0.0.1:${port}/index.html?shot=${shot}`;
  const { code, err } = await runChrome([
    '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--window-size=1280,720',
    '--virtual-time-budget=4000', `--screenshot=${png}`, url,
  ]);
  if (code !== 0) throw new Error(`chrome failed for ${shot}: ${err.slice(0, 400)}`);
  const consoleErrors = err.match(/CONSOLE.*(error|Error)|Uncaught/g) || [];
  if (consoleErrors.length) throw new Error(`console errors on ${shot}: ${consoleErrors.join('; ')}`);
  execFileSync('python3', ['-c',
    'import sys; from PIL import Image; im=Image.open(sys.argv[1]).convert("RGB"); ' +
    'assert im.size==(1280,720), im.size; im.save(sys.argv[2], quality=84)',
    png, jpg]);
  unlinkSync(png);
  const bytes = statSync(jpg).size;
  if (bytes > 262144) throw new Error(`${name} is ${bytes} bytes, over 256KiB`);
  console.log(name, bytes, 'bytes');
}

{
  const url = `http://127.0.0.1:${port}/index.html?playtest=1`;
  const { code, out, err } = await runChrome([
    '--no-sandbox', '--disable-gpu', '--window-size=1280,720',
    '--virtual-time-budget=30000', '--dump-dom', url,
  ]);
  if (code !== 0) throw new Error(`playtest chrome failed: ${err.slice(0, 400)}`);
  const consoleErrors = err.match(/CONSOLE.*(error|Error)|Uncaught/g) || [];
  if (consoleErrors.length) throw new Error(`playtest console errors: ${consoleErrors.join('; ')}`);
  const m = out.match(/PLAYTEST (OK|FAIL)[^<]*/);
  console.log(m ? m[0] : 'PLAYTEST NO RESULT IN DOM');
  if (!m || m[1] !== 'OK') throw new Error('playtest did not pass');
}
server.close();
console.log('capture + playtest OK');
