// Pictures of one switch in the middle of a game, the 3D view, an assault
// and the way back. Real keys, but the clock is driven by hand.
//   node harness/shots.mjs [output directory]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, start } from './browser.mjs';

const OUT = process.argv[2] ?? path.join(ROOT, 'harness/out');
fs.mkdirSync(OUT, { recursive: true });
const { stop, browser } = await start({ port: 5296 });
try {
  const page = await (await browser.newContext({ viewport: { width: 900, height: 760 }, deviceScaleFactor: 1.5 })).newPage();
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|AudioContext was not allowed/.test(m.text())) console.error('CONSOLE', m.text()); });
  await page.addInitScript({ path: path.join(ROOT, 'harness/scenarios.js') });
  await page.goto('http://127.0.0.1:5296/index.html');
  await page.waitForFunction(() => window.game);
  await page.evaluate(() => window.harness.prepare(7));
  const save = async (name) => { await page.locator('.stage').screenshot({ path: path.join(OUT, `${name}.jpg`), type: "jpeg", quality: 85, animations: "disabled" }); };
  // Only the last frame is rendered.
  const tick = (n) => page.evaluate((k) => { window.harness.tick(k - 1, false); window.harness.tick(1); }, n);

  // A real game: the robot plays in 2D until it's busy.
  await page.evaluate(() => {
    const H = window.harness; const g = window.game;
    for (let i = 0; i < 30000; i++) {
      if (g.state.phase === 'title' || g.state.phase === 'over') g.restart();
      if (i % 40 === 0) g.barrel.rotate(Math.random() < 0.5 ? -1 : 1);
      if (i % 11 === 0) { const d = g.barrel.rotateDirection; g.barrel.fire(); g.barrel.rotateDirection = d; }
      H.tick(1, false);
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
  await save('11-arrived');

  // A robot gunner that turns the gun straight to its marker.
  const play = (frames, fire = true) => page.evaluate(async ([n, shoot]) => {
    const { listTargets } = await import('/src/targets.ts');
    const { gunner, view, flightController: f, trooperController: t } = window.game;
    for (let i = 0; i < n; i++) {
      const leads = listTargets(f, t).map(gunner.leadFor).filter((l) => l.point.y < 850).sort((a, b) => a.angle - b.angle);
      const lead = leads.find((l) => f.bombs.includes(l.target.key)) ?? leads[0];
      if (lead) {
        const turn = Math.atan2(lead.direction.x, -lead.direction.z) - view.heading;
        view.heading += Math.max(-0.035, Math.min(0.035, turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))));
        view.elevation += Math.max(-0.018, Math.min(0.018, Math.asin(lead.direction.y) - view.elevation));
      }
      gunner.isFiring = shoot && gunner.isOnTarget;
      window.harness.tick(1, i === n - 1);
    }
    gunner.isFiring = false;
    return { score: window.game.score.score, helis: f.helis.length, troopers: t.troopers.length };
  }, [frames, fire]);
  for (let i = 1; i <= 8; i++) { console.log(i, await play(45)); await save(`12-play-${i}`); }
  await page.evaluate(() => { const f = window.game.flightController; f.helis = []; f.startPhase('jets', 'AIR ATTACK!'); f.intermission = 60; });
  await tick(30); await save('13-banner'); await tick(31);
  for (let i = 0; i < 600 && !(await page.evaluate(() => window.game.flightController.bombs.length)); i += 5) await tick(5);
  for (let i = 1; i <= 3; i++) { await play(20, false); await save(`14-air-attack-${i}`); }
  await play(60); await save('15-bomb');
  await page.keyboard.press('v');
  for (const f of [32, 32, 32]) { await tick(f); await save(`16-way-back-${await page.evaluate(() => window.game.view.s.toFixed(2))}`); }
  await tick(12); await save('17-2d-turning'); await tick(100); await save('18-2d-again');
  await page.keyboard.press('v'); await tick(97);
  await page.evaluate(() => { const H = window.harness; const g = window.game; H.quiet(); g.view.heading = 2; [[500, 300], [550, -500], [600, 450], [650, -300]].forEach(([x, z]) => g.trooperController.land(H.trooper(x, 1072, 'open', { z }))); });
  await tick(30); await save('19-assault-a'); await tick(300); await save('20-assault-b');
  await page.evaluate(() => { for (let i = 0; i < 2000 && window.game.state.phase === 'assault'; i++) window.harness.tick(1, false); });
  await tick(25); await save('21-destroyed');
  await page.screenshot({ path: path.join(OUT, '22-page.png') });
} finally { await stop(); }
