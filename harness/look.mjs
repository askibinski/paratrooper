// Close-ups of the models and a turn around the arena, to judge the shapes.
//   node harness/look.mjs [output directory]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, start } from './browser.mjs';

const OUT = process.argv[2] ?? path.join(ROOT, 'harness/out');
fs.mkdirSync(OUT, { recursive: true });
const { open, stop } = await start({ port: 5295 });
const save = (name, url) => fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
try {
  const page = await open('index.html');
  save('models', await page.evaluate(async () => {
    const { default: Flight } = await import('/src/flight.ts');
    const H = window.harness; const g = window.game;
    H.quiet(); H.key('KeyV'); H.tick(96, false);
    g.view.elevation = 0.45;
    [0, 0.6, 1.2, 1.9, 2.6].forEach((heading, i) => {
      const h = H.heli(1, 0, 0); h.enter(new Flight(800 - 300 + i * 150, 690, -330, heading, 0, 690)); h.flight.freedom = 1; h.rotorBladeLength = 110;
      const j = H.jet(1, 0); j.enter(new Flight(800 - 300 + i * 150, 580, -330, heading, 0, 580)); j.flight.freedom = 1;
    });
    H.trooper(650, 830, 'open', { z: -330 }); H.trooper(960, 830, 'open', { z: -330 }); H.trooper(800, 780, 'packed', { z: -330 });
    H.tick(2);
    return H.capture();
  }));
  // A normal game with nobody shooting: how full is the sky, from all sides?
  const shots = await page.evaluate(() => {
    const H = window.harness; const g = window.game; const result = [];
    g.restart(); H.tick(700, false);
    for (let i = 0; i < 4; i++) { g.view.heading = i * Math.PI / 2; g.view.elevation = 0.35; H.tick(1); result.push(H.capture()); }
    return result;
  });
  shots.forEach((shot, i) => save(`around-${i * 90}`, shot));
} finally { await stop(); }
