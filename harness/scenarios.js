// Runs inside the page, against the original game and the new one alike. Only
// uses what both have in common: window.game and the public entity fields.
(() => {
  const nativeRandom = Math.random;
  let state = 1;
  const seeded = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // The game loop is driven by hand, with a clock that ticks per frame.
  let clock = 1000;
  performance.now = () => clock;
  window.requestAnimationFrame = () => 0;
  // This file is loaded before the game, so not a single frame is lost.

  const H = window.harness = {
    prepare(seed = 1982) {
      state = seed;
      Math.random = seeded;
      // three.js also calls Math.random (for uuids), which would change the
      // course of the game.
      const { renderer } = window.game;
      if (renderer && !renderer.isolated) {
        renderer.isolated = true;
        for (const [name, fn] of Object.entries(renderer)) {
          if (typeof fn !== 'function' || name === 'zOf') continue;
          renderer[name] = (...args) => {
            if (name === 'present' && H.skipPresent) return undefined;
            const before = Math.random;
            Math.random = nativeRandom;
            try { return fn(...args); } finally { Math.random = before; }
          };
        }
      }
    },
    step(frames = 1) {
      for (let i = 0; i < frames; i++) H.frame(i, frames);
    },
    frame(i, frames) {
      clock += 1000 / 60;
      // Software WebGL is slow, so most frames in between aren't rendered.
      H.skipPresent = i < frames - 1 && i % 10 !== 0;
      window.game.frame();
    },
    // One step of the real loop: a game frame or a step of the camera move.
    // Only the new game has this.
    tick(times = 1, render = true) {
      for (let i = 0; i < times; i++) {
        clock += 1000 / 60;
        H.skipPresent = !render;
        window.game.tick();
      }
    },
    key(code, type = 'keydown') {
      window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    },
    // Settings of the three.js renderer.
    adjust(randomZ, mix) {
      const { renderer } = window.game;
      if (mix !== undefined) Object.defineProperty(renderer.paintOrder, 'mix', { get: () => mix, set: () => undefined });
      if (randomZ) {
        const places = new WeakMap();
        renderer.zOf = (entity) => {
          if (!places.has(entity)) places.set(entity, -5000 + nativeRandom() * 5900);
          return places.get(entity);
        };
      }
    },
    // A quiet game: no banner, nothing spawns by itself.
    quiet() {
      const g = window.game;
      g.restart();
      g.flightController.intermission = 0;
      g.flightController.spawned = 1000;
      g.flightController.airPhase = 'helis';
      g.flightController.helis = [];
      g.flightController.wave = 3;
    },
    heli(direction, x, y, speed = 5) {
      const heli = window.game.container.get('heli');
      heli.launch(direction, y);
      heli.startX = x;
      heli.speed = speed;
      heli.maxTroopers = 0;
      window.game.flightController.helis.push(heli);
      return heli;
    },
    jet(direction, x) {
      const jet = window.game.container.get('jet');
      jet.launch(direction);
      jet.x = x;
      jet.hasDropped = true;
      window.game.flightController.jets.push(jet);
      return jet;
    },
    trooper(x, y, chute = 'packed', extra = {}) {
      const controller = window.game.trooperController;
      controller.createTrooper(x, y);
      const trooper = controller.troopers[controller.troopers.length - 1];
      trooper.chute = chute;
      trooper.deployDelay = 1000;
      return Object.assign(trooper, extra);
    },
    land(x, count) {
      for (let i = 0; i < count; i++) {
        const trooper = H.trooper(x, 1120 - 48 * (i + 1));
        window.game.trooperController.land(trooper);
      }
    },
    bullet(position, distance) {
      const { barrel, container } = window.game;
      const bullet = container.get('bullet');
      bullet.aim(position);
      bullet.x += Math.sin(bullet.angle) * distance;
      bullet.y -= Math.cos(bullet.angle) * distance;
      barrel.bullets.push(bullet);
    },
    capture() {
      return document.querySelector('#paratrooper').toDataURL('image/png');
    },
    // Proof that both games are in the same state.
    state() {
      const g = window.game;
      const pick = (list, keys) => list.map((e) => keys.map((k) => e[k]));
      return JSON.stringify([
        g.state.phase, g.state.phaseFrames, g.score.score, g.barrel.position, g.flightController.wave,
        pick(g.barrel.bullets, ['x', 'y', 'angle']),
        pick(g.flightController.helis, ['startX', 'startY', 'direction', 'rotorBladeLength', 'tailRotation', 'frameSinceExplosion', 'multipliers']),
        pick(g.flightController.jets, ['x', 'y', 'direction']),
        pick(g.flightController.bombs, ['x', 'y', 'frame']),
        pick(g.trooperController.troopers, ['x', 'y', 'state', 'chute']),
        pick(g.effects.particles, ['x', 'y', 'life', 'size', 'color']),
        pick(g.effects.popups, ['x', 'y', 'text', 'life']),
        seeded(),
      ]);
    },
  };

  H.scenes = {
    'title, waiting': () => H.step(1),
    'title': () => { window.game.overlay.start(); H.step(1); },
    'title, half': () => { window.game.overlay.start(); H.step(75); },
    'title, complete': () => { window.game.overlay.start(); H.step(160); },
    'helis, both sides': () => {
      H.quiet();
      H.heli(1, 1100, 100, 5.5);
      H.heli(1, 420, 100, 5.5);
      H.heli(-1, 300, 200, 5.5);
      H.heli(-1, 1250, 200, 5.5);
      H.step(6);
    },
    'exploding helis': () => {
      H.quiet();
      [[1, 1300, 100], [-1, 500, 200], [1, 900, 100]].forEach(([d, x, y], i) => {
        H.heli(d, x, y, 5.5).isExploding = true;
        H.step(12 + i * 4);
      });
    },
    'jets with bomb': () => {
      H.quiet();
      H.jet(1, 1200);
      H.jet(-1, 450);
      H.step(3);
      window.game.flightController.dropBomb(1210.5, 60);
      H.step(35);
      window.game.flightController.dropBomb(400.25, 60);
      H.step(8);
    },
    'troopers': () => {
      H.quiet();
      H.trooper(300, 400, 'open');
      H.trooper(350, 430, 'open');
      H.trooper(500, 700, 'open');
      H.trooper(1100, 640, 'packed');
      H.trooper(1200, 500, 'shot');
      H.trooper(1300, 1120 - 48 * 3 - 60, 'open');
      H.land(200, 2);
      H.land(1300, 3);
      H.land(550, 1);
      H.step(5);
    },
    'barrel and bullets': () => {
      H.quiet();
      window.game.barrel.position = 0.237;
      [-0.5, -0.41, -0.3, -0.17, 0.05, 0.237, 0.35].forEach((p, i) => H.bullet(p, 60 + i * 73));
      H.bullet(0.237, 40);
      H.step(2);
    },
    'barrel horizontal': () => {
      H.quiet();
      window.game.barrel.position = -0.5;
      H.bullet(-0.5, 55);
      H.step(1);
    },
    'particles and popups': () => {
      H.quiet();
      const { effects } = window.game;
      effects.explode(500, 400, { count: 40, speed: 8, size: 10, life: 70 });
      effects.explode(800, 850, { count: 30 });
      effects.popup(500, 440, '+30');
      effects.popup(803.4, 850, '+5');
      effects.splat(1100, 1090);
      H.step(14);
    },
    'turret explodes (rubble)': () => {
      H.quiet();
      H.land(500, 2);
      window.game.turret.destroy();
      H.step(40);
    },
    'game over': () => {
      H.quiet();
      window.game.turret.destroy();
      H.step(200);
    },
    'game over, dimmed': () => {
      H.quiet();
      H.land(500, 2);
      window.game.turret.destroy();
      H.step(290);
    },
    'banner': () => {
      window.game.restart();
      H.step(5);
    },
    'banner fading behind troopers': () => {
      H.quiet();
      window.game.flightController.startPhase('jets', 'AIR ATTACK!');
      window.game.flightController.intermission = 20;
      H.trooper(600, 470, 'open');
      H.trooper(900, 460, 'open');
      H.step(4);
    },
    'assault': () => {
      H.quiet();
      H.land(500, 1); H.land(550, 1); H.land(600, 1); H.land(650, 1);
      H.step(420);
    },
    'paused, FPS on': () => {
      H.quiet();
      window.game.fps.visible = true;
      H.heli(-1, 700, 200);
      H.trooper(500, 700, 'open');
      H.step(4);
      window.game.overlay.drawPause();
    },
  };

  // A complete game played by a simple robot. Captures every so many frames.
  H.autoplay = (frames) => {
    const g = window.game;
    for (let i = 0; i < frames; i++) {
      if (g.state.phase === 'title' || g.state.phase === 'over') g.restart();
      if (i % 40 === 0) g.barrel.rotate(Math.random() < 0.5 ? -1 : 1);
      if (i % 11 === 0) {
        const { rotateDirection } = g.barrel;
        g.barrel.fire();
        g.barrel.rotateDirection = rotateDirection;
      }
      H.frame(i, frames);
    }
  };
})();
