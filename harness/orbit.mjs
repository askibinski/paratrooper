// Shows that the scene is really 3D: one frozen game state, seen from other
// places. Nothing is rebuilt between the pictures, only the camera changes.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, start } from './browser.mjs';

const { open, stop } = await start({ port: 5293 });
const save = (name, dataUrl) => fs.writeFileSync(path.join(ROOT, 'harness/out', `orbit-${name}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
fs.mkdirSync(path.join(ROOT, 'harness/out'), { recursive: true });
try {
  const page = await open('index.html');
  save('0-front', await page.evaluate(() => {
    const H = window.harness;
    H.quiet();
    window.game.barrel.position = 0.15;
    H.heli(1, 1050, 100); H.heli(-1, 450, 200);
    H.heli(1, 500, 100).isExploding = true;
    H.jet(1, 700);
    H.trooper(550, 560, 'open'); H.trooper(1150, 700, 'open'); H.land(1000, 2); H.land(400, 1);
    H.bullet(0.15, 200); H.bullet(0.15, 320);
    H.step(9);
    window.game.effects.popup(1000, 500, '+10');
    window.game.effects.explode(1000, 560, { count: 25 });
    H.step(6);
    return H.capture();
  }));
  for (const [name, from, at] of [
    ['1-left', [-1100, 500, 1200], [0, 420, 0]],
    ['2-above', [500, 1500, 1100], [0, 350, 0]],
    ['3-side', [-1500, 330, 60], [0, 420, 0]],
  ]) {
    save(name, await page.evaluate(async ([f, a]) => {
      const { look } = await import('/harness/orbit-camera.js');
      look(f, a);
      return window.harness.capture();
    }, [from, at]));
  }
} finally { await stop(); }
