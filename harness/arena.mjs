// Checks of the 3D view: does the 2D game stay the same game, is the move one
// continuous thing, does everything end up in 2D again, can everything be hit?
//   node harness/arena.mjs [part ...]    (parts: same, move, back, hits, play)
// The parts are independent. Without arguments they run at the same time.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { start } from './browser.mjs';
import { compare, decode } from './compare.mjs';

const PARTS = ['same', 'move', 'back', 'hits', 'play'];
const parts = process.argv.slice(2);
if (parts.length !== 1) {
  const codes = await Promise.all((parts.length ? parts : PARTS).map((part) => new Promise((resolve) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), part]);
    let output = '';
    child.stdout.on('data', (d) => (output += d)); child.stderr.on('data', (d) => (output += d));
    child.on('close', (code) => { console.log(`== ${part}\n${output.trimEnd()}`); resolve(code); });
  })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}

const [part] = parts;
const { open, stop } = await start({ port: 5300 + PARTS.indexOf(part) });
let failed = 0;
const report = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`); };

const CHECKS = {
  // A whole game in 2D, frame by frame, with and without switching.
  async same() {
    const FRAMES = 9000;
    const play = (page, doSwitch) => page.evaluate(([n, s]) => {
      const H = window.harness; const g = window.game; const log = [];
      const moments = [700, 2100, 3600, 5200, 7400]; let used = 0;
      for (let i = 0; i < n; i++) {
        if (s && i >= moments[used] && g.state.phase === 'playing' && g.flightController.helis.length >= 2) {
          used++;
          for (let k = 0; k < 2; k++) { g.view.toggle(); while (g.view.isSwitching) H.tick(1, false); }
        }
        if (g.state.phase === 'title' || g.state.phase === 'over') g.restart();
        if (i % 40 === 0) g.barrel.rotate(Math.random() < 0.5 ? -1 : 1);
        if (i % 11 === 0) { const d = g.barrel.rotateDirection; g.barrel.fire(); g.barrel.rotateDirection = d; }
        H.frame(1, 20);
        const state = H.state(); let h = 0;
        for (let k = 0; k < state.length; k++) h = (Math.imul(h, 31) + state.charCodeAt(k)) | 0;
        log.push(h);
      }
      return { log, used };
    }, [FRAMES, doSwitch]);
    const pages = await Promise.all(['reference.html', 'index.html', 'index.html'].map((url) => open(url)));
    const [original, plain, switching] = await Promise.all(pages.map((page, i) => play(page, i === 2)));
    const first = (b) => original.log.findIndex((h, k) => h !== b.log[k]);
    report('2D game identical to the original on every frame', first(plain) === -1, `${FRAMES} frames, first difference ${first(plain)}`);
    report('identical with switches there and back', first(switching) === -1 && switching.used === 5, `${switching.used} switches, first difference ${first(switching)}`);
  },

  // One continuous move, with everything in the air.
  async move() {
    const page = await open('index.html');
    const move = await page.evaluate(() => {
      const H = window.harness; const g = window.game; const r = g.renderer;
      H.quiet();
      H.heli(1, 1100, 100); H.heli(-1, 500, 200); H.jet(1, 900);
      H.trooper(300, 400, 'open'); H.trooper(1200, 600, 'open'); H.land(500, 2); H.land(1000, 1);
      H.bullet(0.1, 200); H.step(8);
      const state = () => H.state().split(',').slice(0, -1).join();
      const all = () => { const list = []; r.scene.traverse((o) => list.push(o.uuid)); return list.join(); };
      const places = () => { const out = []; r.scene.updateMatrixWorld(); r.camera.updateMatrixWorld(); r.scene.children.forEach((o) => { const v = o.position.clone().project(r.camera); if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1) out[o.id] = [800 + v.x * 800, 600 - v.y * 600]; }); return out; };
      const before = [all(), r.camera, state()]; const picture = H.capture();
      let last = places(); let largest = 0; let same = true;
      const check = () => {
        H.tick(1); const now = places();
        now.forEach((p, id) => { if (last[id]) largest = Math.max(largest, Math.hypot(p[0] - last[id][0], p[1] - last[id][1])); }); last = now;
        same &&= all() === before[0] && r.camera === before[1] && state() === before[2];
      };
      g.view.toggle(); while (g.view.isSwitching) check();
      const arrived = g.view.isGunner;
      g.view.toggle(); for (let i = 0; i < 30; i++) check(); g.view.toggle(); check(); g.view.toggle();
      while (g.view.isSwitching) check();
      return { arrived, same, largest, picture, end: H.capture() };
    });
    report('same objects, camera and game state during the move', move.same && move.arrived, `largest step ${move.largest.toFixed(1)} px per frame`);
    const { differing } = compare(decode(move.picture), decode(move.end));
    report('back in 2D: the same picture', differing === 0, `${differing} pixels differ`);
    const maths = await page.evaluate(async () => {
      const { project } = await import('/src/render/view-projection.ts');
      const r = window.game.renderer; const p = r.camera.position.clone(); let worst = 0;
      for (const s of [0, 0.05, 0.4, 1]) for (const heading of [0, 1.3, -2.8]) for (const [elevation, overview] of [[0, 0], [0.7, 0], [1.4, 0], [0.4, 0.5], [0.4, 1]]) {
        const view = { s, heading, elevation, overview, overviewHeading: 0.65 };
        r.viewCamera.pose(view); r.viewCamera.updateMatrixWorld();
        for (const [x, y, z] of [[100, 100, -850], [900, 700, 500], [1500, 400, 100]]) {
          const q = project(view, { x, y, z }); if (!q.isInFront) continue;
          p.set(x - 800, 1120 - y, z).project(r.viewCamera);
          worst = Math.max(worst, Math.hypot(800 + 800 * p.x - q.x, 600 - 600 * p.y - q.y));
        }
      }
      return worst;
    });
    report('camera maths equals the three.js matrix', maths < 0.01, `${maths.toExponential(1)} px`);
    const lowest = await page.evaluate(async () => {
      const { eyeHeight } = await import('/src/render/view-projection.ts');
      let low = Infinity;
      for (let s = 0.002; s <= 1; s += 0.002) for (let elevation = 0; elevation <= 1.5; elevation += 0.05) for (const overview of [0, 0.25, 0.5, 0.75, 1]) {
        low = Math.min(low, eyeHeight({ s, heading: 1, elevation, overview, overviewHeading: 0.65 }));
      }
      return low;
    });
    report('the eye stays above the ground', lowest > 120, `lowest ${lowest.toFixed(0)}`);
    const paused = await page.evaluate(() => {
      const H = window.harness; const g = window.game;
      H.key('KeyP'); H.tick(2); H.key('KeyV'); H.tick(100); const there = g.state.paused && g.view.isGunner;
      H.key('KeyV'); H.tick(100); H.key('KeyP'); H.tick(1);
      return there && g.view.isFlat && !g.state.paused;
    });
    report('switching while paused', paused);
    const title = await (await open('index.html')).evaluate(() => {
      const H = window.harness; const g = window.game;
      H.tick(5); H.key('KeyV'); H.tick(97); H.key('Space'); H.tick(40); H.key('Space'); H.tick(3);
      return [g.view.isGunner, g.state.phase, g.barrel.bullets.length].join();
    });
    report('switching on the title screen, start without a shot', title === 'true,playing,0', title);
  },

  // Random switching in busy games: always a valid state, and 2D gets its own
  // kind of aircraft back.
  async back() {
    const page = await open('index.html');
    const result = await page.evaluate(() => {
      const H = window.harness; const g = window.game; const problems = new Set();
      let longest = 0; let trips = 0; let assaults = 0;
      const numbers = (o) => Object.values(o).every((v) => typeof v !== 'number' || Number.isFinite(v));
      for (let i = 0; i < 25000; i++) {
        if (g.state.phase === 'title' || g.state.phase === 'over') g.restart();
        if (Math.random() < 1 / 250) { g.view.toggle(); trips++; }
        if (Math.random() < 0.05) H.key(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'][Math.floor(Math.random() * 4)], Math.random() < 0.5 ? 'keydown' : 'keyup');
        if (i % 9 === 0 && !g.view.isSwitching) g.barrel.fire();
        const was = g.state.phase; H.tick(1, false); if (was !== 'assault' && g.state.phase === 'assault') assaults++;
        const { helis, jets, bombs } = g.flightController; const { troopers } = g.trooperController;
        const lists = [helis, jets, bombs, troopers, g.barrel.bullets, g.effects.particles];
        if (!lists.flat().every(numbers) || !numbers(g.view)) problems.add('not a number');
        if (Math.abs(g.barrel.position) > 0.5) problems.add('barrel too far');
        if (g.view.isFlat && [...helis, ...jets].some((e) => e.flight && !e.isExploding)) longest = Math.max(longest, (window.leveling = (window.leveling ?? 0) + 1));
        else window.leveling = 0;
        if (g.view.isGunner && troopers.some((t) => t.state === 'landed' && t.y > 1120 - 48)) problems.add('trooper in the ground');
      }
      return { problems: [...problems], longest, trips, assaults };
    });
    report('random switching keeps everything valid', result.problems.length === 0, JSON.stringify(result));
    // Everything in the middle of the arena, on its way anywhere.
    const level = await page.evaluate(async () => {
      const { default: Flight } = await import('/src/flight.ts');
      const H = window.harness; const g = window.game; let worst = 0;
      if (g.view.target === 'flat') g.view.toggle(); while (g.view.isSwitching) H.tick(1, false);
      for (let n = 0; n < 40; n++) {
        H.quiet();
        for (let i = 0; i < 5; i++) H.heli(1, 0, 0).enter(new Flight(200 + 300 * i, 150 + 40 * i, 500 - 200 * i, n / 40 * 2 * Math.PI + i, 5, 150 + 40 * i));
        H.tick(30, false); g.view.toggle(); while (g.view.isSwitching) H.tick(1, false);
        let frames = 0; while (g.flightController.helis.some((h) => h.flight) && frames < 500) { H.tick(1, false); frames++; }
        worst = Math.max(worst, frames);
        if (g.flightController.helis.some((h) => ![100, 200].includes(h.startY))) return -1;
        g.view.toggle(); while (g.view.isSwitching) H.tick(1, false);
      }
      return worst;
    });
    report('back in 2D, helis soon fly sideways at a 2D height', level > 0 && level < 130, `at most ${level} frames`);
    const storm = await page.evaluate(() => {
      const H = window.harness; const g = window.game; H.quiet();
      [[400, 500], [500, -600], [350, -300], [600, 650]].forEach(([x, z]) => { const t = H.trooper(x, 1072, 'open', { z }); g.trooperController.land(t); });
      let frames = 0; while (g.state.phase !== 'destroyed' && frames < 3000) { H.tick(1, false); frames++; }
      return frames;
    });
    report('four on one half storm the turret from all depths', storm < 3000, `${storm} frames`);
  },

  // Every kind of target from every side, steering straight at the marker.
  async hits() {
    const page = await open('index.html');
    const result = await page.evaluate(async () => {
      const { default: Flight } = await import('/src/flight.ts');
      const { listTargets } = await import('/src/targets.ts');
      const H = window.harness; const g = window.game; const out = {};
      H.quiet(); g.view.toggle(); while (g.view.isSwitching) H.tick(1, false);
      const around = (r, a) => [800 + r * Math.cos(a), r * Math.sin(a)];
      const kinds = {
        heli: (a) => { const [x, z] = around(600, a); const h = H.heli(1, 0, 0); h.enter(new Flight(x, 200, z, a * 3, 5.5, 200)); return h; },
        jet: (a) => { const [x, z] = around(700, a); const j = H.jet(1, 0); j.enter(new Flight(x, 100, z, a * 3, 11, 100)); return j; },
        bomb: (a) => { const [x, z] = around(700, a); g.flightController.dropBomb(x, 80, z); return g.flightController.bombs[0]; },
        body: (a) => { const [x, z] = around(500, a); return H.trooper(x, 350, 'open', { z }); },
        chute: (a) => { const [x, z] = around(500, a); return H.trooper(x, 350, 'open', { z }); },
        'free fall': (a) => { const [x, z] = around(500, a); return H.trooper(x, 200, 'packed', { z }); },
      };
      for (const [name, create] of Object.entries(kinds)) {
        out[name] = {};
        for (const error of [0, 1, 3, 5]) {
          let hits = 0;
          for (let i = 0; i < 40; i++) {
            H.quiet(); const e = create(i / 40 * 2 * Math.PI);
            const t = listTargets(g.flightController, g.trooperController)[name === 'chute' ? 1 : 0];
            const { direction: d } = g.gunner.leadFor(t);
            const off = error * Math.PI / 180;
            g.view.heading = Math.atan2(d.x, -d.z) + off * Math.cos(i) / Math.max(0.3, Math.hypot(d.x, d.z));
            g.view.elevation = Math.max(0, Math.asin(d.y) + off * Math.sin(i));
            g.gunner.isFiring = true; g.barrel.lastShot = -1000; H.tick(1, false); g.gunner.isFiring = false;
            for (let k = 0; k < 60; k++) H.tick(1, false);
            if (name === 'chute' ? e.chute === 'shot' : e.isGone || e.isExploding) hits++;
          }
          out[name][error] = hits;
        }
      }
      return out;
    });
    console.log('hits of 40 shots from all sides, by aim error in degrees');
    for (const [name, r] of Object.entries(result)) report(`  ${name}`, r[0] >= 37 && r[5] <= 25, JSON.stringify(r));
  },

  // A robot with real keys, a reaction time and the view of a player.
  async play() {
    const games = await Promise.all([1, 2, 3, 4, 5, 6].map(async (seed) => {
      const page = await open('index.html');
      return page.evaluate(async ([n, limit]) => {
        const { listTargets } = await import('/src/targets.ts');
        const H = window.harness; const g = window.game; H.prepare(n);
        g.view.toggle(); while (g.view.isSwitching) H.tick(1, false);
        g.restart();
        const { gunner, view, flightController: f, trooperController: t } = g;
        const REACTION = 14; const queue = []; const down = new Set(); let target = null; let shots = 0; let most = 0;
        const press = (key, on) => { if (on === down.has(key)) return; H.key(key, on ? 'keydown' : 'keyup'); if (on) down.add(key); else down.delete(key); };
        const { sound } = g.barrel; const fire = sound.shoot; sound.shoot = () => { shots++; fire(); };
        let i = 0;
        for (; i < limit && !['destroyed', 'over'].includes(g.state.phase); i++) {
          most = Math.max(most, f.helis.length + f.jets.length);
          const leads = listTargets(f, t).map((x) => gunner.leadFor(x)).filter((l) => l.point.y < 850);
          const cost = (l) => { const p = l.target.at(0); const isBomb = f.bombs.includes(l.target.key); const isMan = t.troopers.includes(l.target.key); return l.angle * 400 + (isBomb ? -600 : isMan ? (l.target.part === 'chute' ? 40 : 0) - p.y * 0.4 : 150) + (l.target.key === target ? -150 : 0); };
          leads.sort((a, b) => cost(a) - cost(b)); const best = leads[0]; target = best?.target.key ?? null;
          const seen = best ? { turn: Math.atan2(best.direction.x, -best.direction.z), lift: Math.asin(best.direction.y) } : null;
          queue.push(seen); const aim = queue.length > REACTION ? queue.shift() : null;
          let turn = 0; let lift = 0;
          if (aim) { turn = aim.turn - view.heading; turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI)); lift = aim.lift - view.elevation; }
          press('ArrowRight', turn > 0.03); press('ArrowLeft', turn < -0.03); press('ArrowUp', lift > 0.03); press('ArrowDown', lift < -0.03);
          press('Space', gunner.isOnTarget);
          H.tick(1, false);
        }
        return { seconds: Math.round(i / 60), wave: f.wave, score: g.score.score, shots, most, end: g.state.phase };
      }, [seed, 60 * 300]);
    }));
    games.forEach((g) => console.log('    ', JSON.stringify(g)));
    report('a robot with keys gets somewhere', games.every((g) => g.seconds > 40), '');
  },
};

try {
  await CHECKS[part]();
} finally { await stop(); }
process.exit(failed ? 1 : 0);
