// Checks of the gunner view: does the 2D game stay the same game, is the move
// one continuous thing, and can everything be hit?
//   node harness/gunner.mjs
import { start } from './browser.mjs';
import { compare, decode } from './compare.mjs';

const { open, stop } = await start({ port: 5297 + 1 });
// --quick: a shorter game.
const FRAMES = process.argv.includes('--quick') ? 900 : 9000;
let failed = 0;
const report = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`); };
try {
  const original = await open('reference.html');
  const plain = await open('index.html');
  const switching = await open('index.html');
  const looking = await open('index.html');

  // Plays a whole game and keeps the state of every frame. mode: '' plays on;
  // 'switch': there and back at busy moments; 'look': the robot rests at those
  // moments for 240 frames, in the gunner view (new) or in 2D (original).
  const play = (page, mode) => page.evaluate(([n, m]) => {
    const H = window.harness; const g = window.game; const log = [];
    const moments = [700, 2100, 3600, 5200, 7400];
    let rest = 0; let used = 0; let shown = 0;
    for (let i = 0; i < n; i++) {
      if (m && i >= moments[used] && g.state.phase === 'playing' && g.flightController.helis.length >= 2 && rest === 0) {
        used++;
        if (m === 'switch') {
          g.view.toggle(); while (g.view.isSwitching) H.tick(1, false);
          g.view.toggle(); while (g.view.isSwitching) H.tick(1, false);
        } else { rest = 240; g.barrel.rotateDirection = 0; if (m === 'look') { g.view.toggle(); while (g.view.isSwitching) H.tick(1, false); } }
      }
      if (rest > 0) {
        H.frame(1, 20);
        if (g.view?.isGunner) shown++;
        if (--rest === 0 && m === 'look') { g.view.toggle(); while (g.view.isSwitching) H.tick(1, false); }
      } else {
        if (g.state.phase === 'title' || g.state.phase === 'over') g.restart();
        if (i % 40 === 0) g.barrel.rotate(Math.random() < 0.5 ? -1 : 1);
        if (i % 11 === 0) { const d = g.barrel.rotateDirection; g.barrel.fire(); g.barrel.rotateDirection = d; }
        H.frame(1, 20);
      }
      const state = H.state(); let h = 0;
      for (let k = 0; k < state.length; k++) h = (Math.imul(h, 31) + state.charCodeAt(k)) | 0;
      log.push(h);
    }
    return { log, used, shown, score: g.score.score, wave: g.flightController.wave };
  }, [FRAMES, mode]);
  const same = (a, b) => { const i = a.log.findIndex((h, k) => h !== b.log[k]); return [i === -1, `frames ${FRAMES}, first difference: ${i === -1 ? 'none' : i}, switches ${b.used}, gunner frames ${b.shown}`]; };
  const first = await play(original, '');
  report('2D game identical to the original on every frame', ...same(first, await play(plain, '')));
  report('identical with 5 switches there and back', ...same(first, await play(switching, 'switch')));
  const rested = await play(await open('reference.html'), 'rest');
  report('identical while watched from the gunner view', ...same(rested, await play(looking, 'look')));

  // One continuous move.
  const page = await open('index.html');
  const move = await page.evaluate(() => {
    const H = window.harness; const g = window.game; const r = g.renderer;
    H.quiet();
    H.heli(1, 1100, 100); H.heli(-1, 500, 200); H.jet(1, 900);
    H.trooper(300, 400, 'open'); H.trooper(1200, 600, 'open'); H.land(500, 2); H.land(1000, 1);
    H.bullet(0.1, 200); H.step(8);
    const all = () => { const list = []; r.scene.traverse((o) => list.push(o.uuid)); return list.join(); };
    const project = () => { const out = []; r.scene.updateMatrixWorld(); r.camera.updateMatrixWorld(); r.scene.children.forEach((o) => { const v = o.position.clone().project(r.camera); if (o.visible) out.push([800 + v.x * 800, 600 - v.y * 600]); }); return out; };
    const before = { objects: all(), camera: r.camera, scene: r.scene, state: H.state().split(',').slice(0, -1).join(), frames: g.state.phaseFrames };
    window.start = H.capture();
    let last = project(); let largest = 0; let steps = 0; const same = { objects: true, camera: true, state: true };
    g.view.toggle();
    const check = () => {
      H.tick(1); steps++;
      const now = project(); now.forEach(([x, y], i) => { largest = Math.max(largest, Math.hypot(x - last[i][0], y - last[i][1])); }); last = now;
      same.objects &&= all() === before.objects; same.camera &&= r.camera === before.camera; same.state &&= H.state().split(',').slice(0, -1).join() === before.state;
    };
    while (g.view.isSwitching) check();
    const there = steps;
    g.view.toggle(); for (let i = 0; i < 30; i++) check();
    const mid = g.view.t; g.view.toggle(); check(); const reversed = g.view.t > mid; g.view.toggle();
    while (g.view.isSwitching) check();
    return { there, steps, largest, reversed, ...same, start: window.start, end: H.capture() };
  });
  const { start: a, end: b, ...info } = move;
  const pictures = compare(decode(a), decode(b));
  report('move: same objects, camera and game state', info.objects && info.camera && info.state && info.reversed, JSON.stringify(info));
  report('back in 2D: the same picture', pictures.differing === 0, `${pictures.differing} pixels differ`);

  // Paused and on the title screen.
  const others = await page.evaluate(() => {
    const H = window.harness; const g = window.game;
    H.key('KeyP'); H.tick(2); H.key('KeyV'); H.tick(200); const paused = [g.state.paused, g.view.isGunner];
    H.key('KeyV'); H.tick(200); H.key('KeyP'); H.tick(1);
    return { paused, flat: g.view.isFlat, running: !g.state.paused };
  });
  report('switching while paused', others.paused.every(Boolean) && others.flat && others.running, JSON.stringify(others));
  const title = await (await open('index.html')).evaluate(() => {
    const H = window.harness; const g = window.game;
    H.tick(5); H.key('KeyV'); H.tick(97); const at = [g.state.phase, g.view.isGunner];
    H.key('Space'); H.tick(3); return [...at, g.state.phase, g.barrel.bullets.length];
  });
  report('switching on the title screen, start without a shot', String(title) === 'title,true,playing,0', String(title));

  // Every kind of target, through the crosshair.
  const hits = await page.evaluate(async () => {
    const { listTargets } = await import('/src/targets.ts');
    const { project } = await import('/src/render/view-projection.ts');
    const H = window.harness; const g = window.game; const r = g.renderer;
    // The plain maths and the three.js matrix are the same camera.
    let worst = 0;
    const p = r.camera.position.clone();
    for (const s of [0, 0.02, 0.3, 0.7, 1]) {
      r.viewCamera.pose(s); r.viewCamera.updateMatrixWorld();
      for (const [x, y, z] of [[100, 100, -850], [900, 1000, -200], [1500, 400, -1000]]) {
        p.set(x - 800, 1120 - y, z).project(r.viewCamera); const q = project(s, { x, y, z });
        worst = Math.max(worst, Math.hypot(800 + 800 * p.x - q.x, 600 - 600 * p.y - q.y));
      }
    }
    if (!g.view.isGunner) { g.view.toggle(); H.tick(97, false); }
    const kinds = {
      'heli from the right': () => H.heli(1, 1250, 100), 'heli from the left': () => H.heli(-1, 350, 200),
      jet: () => H.jet(1, 1300), bomb: () => { g.flightController.dropBomb(1300, 60, -700); return g.flightController.bombs[0]; },
      'trooper body': () => H.trooper(400, 350, 'open'), 'trooper chute': () => H.trooper(1150, 350, 'open'), 'trooper free fall': () => H.trooper(1000, 200, 'packed'),
    };
    const result = {};
    for (const [name, create] of Object.entries(kinds)) {
      result[name] = { 0: 0, 1: 0, 2: 0 };
      for (const error of [0, 1, 2]) for (let i = 0; i < 30; i++) {
        H.quiet(); const e = create(); if (e.lane !== undefined) e.lane = (e.direction === 1 ? [-700, -775, -850] : [-850, -925, -1000])[i % 3];
        g.gunner.isFiring = false;
        const wasOpen = e.hasOpenChute;
        const aim = () => { const t = listTargets(g.flightController, g.trooperController).filter((q) => q.key === e); const part = name === 'trooper chute' ? t[1] : t[0]; if (!part) return; const l = g.gunner.leadFor(part); const px = 960 * Math.tan(error * Math.PI / 180); const a = i / 30 * 2 * Math.PI; g.gunner.moveCrosshair(l.x + Math.cos(a) * px, l.y + Math.sin(a) * px); };
        for (let k = 0; k < 12; k++) { aim(); H.tick(1, false); }
        aim(); g.barrel.fire();
        for (let k = 0; k < 60; k++) H.tick(1, false);
        const hit = name === 'trooper chute' ? wasOpen && e.chute === 'shot' : e.isGone || !!e.isExploding;
        if (hit) result[name][error]++;
      }
    }
    return { worst, result };
  });
  report('camera maths equals the three.js matrix', hits.worst < 0.001, `largest difference ${hits.worst.toExponential(1)} px`);
  console.log('hits of 30 single shots, by aim error in degrees (at the middle of the screen)');
  for (const [name, r] of Object.entries(hits.result)) report(`  ${name}`, r[0] >= 29, JSON.stringify(r));
} finally { await stop(); }
console.log(failed ? `${failed} FAILED` : 'all passed');
