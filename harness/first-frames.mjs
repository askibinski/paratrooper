// Does anything jump in the first frames of the move? Writes one picture per
// frame and prints how many pixels change from each frame to the next.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, start } from './browser.mjs';
import { compare, decode } from './compare.mjs';
const { open, stop } = await start({ port: 5299 });
try {
  const page = await open('index.html');
  await page.evaluate(() => { const H = window.harness; H.quiet(); H.heli(1, 1100, 100); H.heli(-1, 500, 200); H.jet(1, 900); H.trooper(300, 400, 'open'); H.trooper(1200, 600, 'open'); H.land(500, 2); H.land(1000, 1); H.bullet(0.1, 200); H.step(8); window.game.view.toggle(); });
  let last = decode(await page.evaluate(() => { window.harness.skipPresent = false; window.game.renderer.present(); return window.harness.capture(); }));
  for (let i = 1; i <= 12; i++) {
    const [url, s] = await page.evaluate(() => { window.harness.tick(1); return [window.harness.capture(), window.game.view.s]; });
    fs.writeFileSync(path.join(ROOT, 'harness/out', `first-${i}.png`), Buffer.from(url.split(',')[1], 'base64'));
    const now = decode(url); const r = compare(last, now);
    console.log(i, `s ${s.toExponential(1)}`, 'changed', r.differing, 'max', r.max, '>8', r.visible); last = now;
  }
} finally { await stop(); }
