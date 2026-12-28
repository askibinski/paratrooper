// Compares every scene of the original game with the new renderers.
// Set REAL_GPU=1 to use the graphics card instead of software rendering.
//   node harness/parity.mjs [--scenes=regex] [--frames=9000] [--every=150]
//     [--variants=regex] [--port=5291]
// To save time, run parts at the same time: each needs its own two ports.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { ROOT, start } from './browser.mjs';
import { compare, decode } from './compare.mjs';

const option = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
// What to compare with the original game (drawn by the GPU rasterizer of Chrome).
const VARIANTS = {
  // The unchanged original again, with the software rasterizer of Chrome. This
  // is how much "the same" 2D canvas differs from one computer to another.
  'original, cpu canvas': { url: 'reference.html', cpu: true },
  'canvas (refactored)': { url: 'index.html?renderer=canvas' },
  'three aa=1': { url: 'index.html?aa=1' },
  'three aa=2': { url: 'index.html?aa=2' },
  'three aa=4': { url: 'index.html?aa=4' },
  // Every entity at a random place on the z-axis. Must look the same.
  'three aa=1, random z': { url: 'index.html?aa=1', randomZ: true },
  // Without the painter's order, to see whether it is needed.
  'three aa=1, depth only': { url: 'index.html?aa=1', mix: 0 },
};
const OUT = path.join(ROOT, process.env.REAL_GPU ? 'harness/out-gpu' : 'harness/out');
fs.mkdirSync(OUT, { recursive: true });

// Too heavy for the graphics card of a computer that is in use.
if (process.env.REAL_GPU) delete VARIANTS['three aa=4'];

const only = new RegExp(option('variants', ''));
for (const name of Object.keys(VARIANTS)) if (!only.test(name)) delete VARIANTS[name];
const port = Number(option('port', 5291));

const gpu = await start({ port });
const cpu = await start({ port: port + 1, args: ['--disable-accelerated-2d-canvas'] });
const stop = async () => { await gpu.stop(); await cpu.stop(); };
const open = async ({ url, cpu: useCpu, randomZ, mix }) => {
  const page = await (useCpu ? cpu : gpu).open(url);
  if (randomZ || mix !== undefined) {
    await page.evaluate(([z, m]) => window.harness.adjust(z, m), [randomZ, mix]);
  }
  return page;
};
const REFERENCE = { url: 'reference.html' };
const results = [];
const report = (scene, variant, r, same) => {
  const { diff, ...numbers } = r;
  results.push({ scene, variant, sameState: same, ...numbers });
  console.log(`${scene.padEnd(32)} ${variant.padEnd(24)} differs ${String(r.differing).padStart(6)} (${r.percent.toFixed(4)}%)  >8: ${String(r.visible).padStart(5)}  solid: ${r.solid} ${r.solid ? JSON.stringify(r.solidAt) : ''} max ${r.max} mean ${r.mean.toFixed(1)} state ${same ? 'same' : 'DIFFERENT'}`);
};

try {
  const filter = new RegExp(option('scenes', ''));
  const probe = await open(REFERENCE);
  const names = (await probe.evaluate(() => Object.keys(window.harness.scenes))).filter((n) => filter.test(n));
  await probe.close();

  const run = async (options, scene) => {
    const page = await open(options);
    const result = await page.evaluate((s) => { window.harness.scenes[s](); return { png: window.harness.capture(), state: window.harness.state() }; }, scene);
    await page.close();
    return result;
  };
  for (const scene of names) {
    // The original of this repository had another title screen, so there the
    // 2D canvas is the example.
    const reference = await run(scene.startsWith('title') ? { url: 'index.html?renderer=canvas' } : REFERENCE, scene);
    const image = decode(reference.png);
    const file = scene.replace(/\W+/g, '-');
    fs.writeFileSync(path.join(OUT, `${file}-original.png`), PNG.sync.write(image));
    for (const [variant, options] of Object.entries(VARIANTS)) {
      const candidate = await run(options, scene);
      const shot = decode(candidate.png);
      const r = compare(image, shot);
      report(scene, variant, r, candidate.state === reference.state);
      if (variant === 'three aa=1') {
        fs.writeFileSync(path.join(OUT, `${file}-three.png`), PNG.sync.write(shot));
        fs.writeFileSync(path.join(OUT, `${file}-diff.png`), PNG.sync.write(r.diff));
      }
    }
  }

  // A whole game, in parallel on all of them.
  const frames = Number(option('frames', 9000)), every = Number(option('every', 150));
  if (frames) {
    const reference = await open(REFERENCE);
    const pages = {};
    for (const [variant, options] of Object.entries(VARIANTS)) pages[variant] = await open(options);
    const total = {};
    const play = (page) => page.evaluate((n) => { window.harness.autoplay(n); return { png: window.harness.capture(), state: window.harness.state() }; }, every);
    for (let f = every; f <= frames; f += every) {
      const a = await play(reference);
      const image = decode(a.png);
      for (const [variant, page] of Object.entries(pages)) {
        const b = await play(page);
        const r = compare(image, decode(b.png));
        const t = total[variant] ??= { shots: 0, sameState: true, worst: 0, differing: 0, visible: 0, solid: 0, max: 0, solidAt: [] };
        t.shots++; t.sameState &&= a.state === b.state;
        t.differing += r.differing; t.visible += r.visible; t.solid += r.solid; t.max = Math.max(t.max, r.max); t.worst = Math.max(t.worst, r.differing);
        if (r.solid) t.solidAt.push([f, ...r.solidAt[0]]);
      }
    }
    for (const [variant, t] of Object.entries(total)) console.log(`autoplay ${frames} frames`, variant, JSON.stringify(t));
    results.push({ scene: 'autoplay', frames, total });
  }
} finally {
  await stop();
}
fs.writeFileSync(path.join(OUT, `results-${port}.json`), JSON.stringify(results, null, 1));
