// Pictures of one switch in the middle of a game, the gunner view, an assault
// and the way back. Real keys and mouse, but the clock is driven by hand.
//   node harness/shots.mjs [output directory]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, start } from './browser.mjs';

const OUT = process.argv[2] ?? path.join(ROOT, 'harness/out');
fs.mkdirSync(OUT, { recursive: true });
const { stop, browser } = await start({ port: 5296 });
try {
  const page = await (await browser.newContext({ viewport: { width: 900, height: 760 }, deviceScaleFactor: 2 })).newPage();
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text())) console.error('CONSOLE', m.text()); });
  await page.addInitScript({ path: path.join(ROOT, 'harness/scenarios.js') });
  await page.goto('http://127.0.0.1:5296/index.html');
  await page.waitForFunction(() => window.game);
  await page.evaluate(() => window.harness.prepare(7));
  const save = async (name) => { await page.locator('.stage canvas').screenshot({ path: path.join(OUT, `${name}.png`) }); };
  const tick = (n) => page.evaluate((k) => window.harness.tick(k), n);

  // A real game: the robot plays in 2D until it's busy.
  await page.evaluate(() => {
    const H = window.harness; const g = window.game;
    H.autoplay(1);
    for (let i = 0; i < 30000; i++) {
      H.autoplay(1);
      const air = g.trooperController.troopers.filter((t) => t.hasOpenChute);
      const helis = g.flightController.helis.filter((h) => !h.isExploding && Math.abs(h.startX - 800) < 600);
      const both = (list, x) => list.some((e) => x(e) < 800) && list.some((e) => x(e) > 800);
      if (g.state.phase === 'playing' && helis.length >= 3 && both(helis, (h) => h.startX) && both(air, (t) => t.x) && g.trooperController.landed.length >= 2 && g.barrel.bullets.length >= 2) break;
    }
    H.tick(1);
  });
  await save('01-2d-start');
  await page.keyboard.press('v');
  const steps = [12, 24, 32, 40, 48, 56, 64, 76, 88];
  let at = 0;
  for (const [i, f] of steps.entries()) {
    await tick(f - at); at = f;
    const s = await page.evaluate(() => window.game.view.s);
    await save(`${String(i + 2).padStart(2, '0')}-move-frame${f}-s${s.toFixed(3)}`);
  }
  await tick(96 - at);
  await save('11-gunner-arrived');

  // The robot gunner: puts the real mouse on the lead marker.
  const box = await page.locator('.stage canvas').boundingBox();
  const play = async (frames, fire = true) => {
    for (let i = 0; i < frames; i++) {
      const aim = await page.evaluate((shoot) => {
        const { gunner, flightController: f, trooperController: t } = window.game;
        gunner.isFiring = false;
        const pick = window.pickTarget ? window.pickTarget() : [...t.troopers.filter((p) => p.hasOpenChute && p.y > 450 && p.y < 760), ...f.bombs, ...f.jets, ...f.helis.filter((h) => !h.isExploding && Math.abs(h.startX - 800) < 750), ...t.troopers.filter((p) => p.state === 'falling' && p.y < 760)][0];
        const all = window.listTargets(f, t).filter((q) => q.key === pick);
        if (!all.length) return null;
        const lead = gunner.leadFor(all[all.length - 1]);
        window.wantsFire = shoot;
        return { x: lead.x, y: lead.y };
      }, fire);
      if (aim) await page.mouse.move(box.x + aim.x / 1600 * box.width, box.y + aim.y / 1200 * box.height);
      await page.evaluate((a) => { if (a && window.wantsFire && Math.hypot(window.game.gunner.crosshair.x - a.x, window.game.gunner.crosshair.y - a.y) < 6) window.game.gunner.isFiring = true; window.harness.tick(1); }, aim);
    }
  };
  await page.evaluate(async () => { window.listTargets = (await import('/src/targets.ts')).listTargets; });
  const info = () => page.evaluate(() => ({ score: window.game.score.score, wave: window.game.flightController.wave, phase: window.game.state.phase, helis: window.game.flightController.helis.length, troopers: window.game.trooperController.troopers.length, bullets: window.game.barrel.bullets.map((b) => b.rule) }));
  console.log('arrived', await info());
  for (let i = 0; i < 6; i++) { await play(25); await save(`12-gunner-play-${i + 1}`); console.log(i + 1, await info()); }
  // Air attack.
  await page.evaluate(() => { const f = window.game.flightController; f.helis = []; f.startPhase('jets', 'AIR ATTACK!'); f.intermission = 60; });
  await tick(30); await save('13-gunner-banner');
  await tick(30);
  await page.evaluate(() => { window.pickTarget = () => window.game.flightController.bombs[0]; });
  for (let i = 0; i < 400 && !(await page.evaluate(() => window.game.flightController.bombs.length && window.game.flightController.bombs[0].y > 200)); i++) await tick(1);
  await play(6, false); await save('14-gunner-jet-and-bomb');
  await play(30); console.log('bomb', await info()); await save('15-gunner-bomb-hit');
  await page.keyboard.press('v');
  await tick(48); await save('16-way-back-halfway');
  await tick(48); await tick(1); await save('17-back-in-2d');
  await page.keyboard.press('v'); await tick(97);
  // Assault, seen from the gunner view.
  await page.evaluate(() => { const H = window.harness; window.game.flightController.bombs = []; window.game.flightController.jets = []; H.quiet(); H.land(500, 1); H.land(550, 1); H.land(600, 1); H.land(650, 1); });
  await tick(40); await save('18-assault-a'); await tick(120); await save('19-assault-b'); await tick(190); await save('20-assault-c');
  await page.evaluate(() => { for (let i = 0; i < 900 && window.game.state.phase === 'assault'; i++) window.harness.tick(1, false); }); await tick(25); await save('21-destroyed'); console.log(await info());
  await page.screenshot({ path: path.join(OUT, '22-page.png') });
} finally { await stop(); }
