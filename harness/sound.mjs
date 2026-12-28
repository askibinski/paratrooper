// Checks of the sound: do the same events sound like the original game, and
// does the game play them at the right moments?
//   node harness/sound.mjs [output.wav]
import fs from 'node:fs';
import { start } from './browser.mjs';

const { open, stop } = await start({ port: 5360 });
let failed = 0;
const report = (name, ok, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`); };

// What was heard per tick in a recording of the original: two shots and an
// explosion (tick 4 to 21) that they interrupt.
const EXPECTED = [1381, 920.5, 0, 0, 1954, 1817, 1381, 920.5, 1074, 816, 590, 404, 264, 164, 97, 54, 29, 29, 29, 29, 29, 29, 0];

try {
  const page = await open('index.html');
  const { heard, theme, data } = await page.evaluate(async () => {
    const { default: PcSpeaker } = await import('/src/pc-speaker.ts');
    const S = await import('/src/original-sounds.ts');
    const T = PcSpeaker.TICK; const RATE = 44100;
    const render = async (ticks, events) => {
      const ctx = new OfflineAudioContext(1, Math.ceil(ticks * T * RATE), RATE);
      const speaker = new PcSpeaker(ctx);
      events.forEach(([tick, action]) => (tick === 0 ? action(speaker) : ctx.suspend(tick * T).then(() => { action(speaker); void ctx.resume(); })));
      return (await ctx.startRendering()).getChannelData(0);
    };
    // The pitch in the middle of a tick, from the time between rising edges.
    const pitch = (samples, tick) => {
      const part = samples.slice(Math.round((tick + 0.06) * T * RATE), Math.round((tick + 0.94) * T * RATE)); const edges = [];
      if (!part.some((v) => Math.abs(v) > 0.01)) return 0;
      for (let i = 1; i < part.length; i++) if (part[i - 1] < 0 && part[i] >= 0) edges.push(i - 1 + part[i - 1] / (part[i - 1] - part[i]));
      return edges.length > 1 ? (edges.length - 1) * RATE / (edges.at(-1) - edges[0]) : -1;
    };
    const shot = (s) => s.play('shot', S.SHOT);
    const events = await render(23, [[0, shot], [4, (s) => s.play('blast', S.BLAST)], [6, shot]]);
    const tune = await render(S.THEME.steps.length, [[0, (s) => s.play('tune', S.THEME)]]);
    const all = await render(480, [[0, (s) => s.play('tune', S.THEME)], [140, shot], [146, shot], [150, (s) => s.play('blast', S.BLAST)], [154, shot], [185, (s) => s.play('bomb', S.BOMB)], [195, shot], [201, shot],
      [225, (s) => { s.stop('bomb'); s.play('turret', S.TURRET_BLAST); s.play('tune', S.FINALE, S.TURRET_TICKS); }]]);
    return {
      heard: Array.from({ length: 23 }, (_, i) => pitch(events, i)),
      theme: S.THEME.steps.map((f, i) => [f, pitch(tune, i)]),
      data: Array.from(all, (v) => Math.round(v * 32767 * 4)),
    };
  });
  const near = (a, b) => (b === 0 ? a === 0 : a === -1 ? b < 40 : Math.abs(a / b - 1) < 0.03);
  report('shots interrupt an explosion like in the original', heard.every((f, i) => near(f, EXPECTED[i])), heard.map(Math.round).join(' '));
  report('the tune plays every note', theme.every(([want, got]) => near(got, want)), `${theme.length} ticks`);
  if (process.argv[2]) {
    const pcm = Buffer.from(Int16Array.from(data).buffer); const head = Buffer.alloc(44);
    head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
    head.writeUInt32LE(44100, 24); head.writeUInt32LE(88200, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
    fs.writeFileSync(process.argv[2], Buffer.concat([head, pcm]));
  }

  // Real keys, and the voices the game asks for.
  const voices = () => page.evaluate(() => { const o = window.game.sound.output; return `${o?.ctx.state}: ${[...(o?.voices.keys() ?? [])].join()}`; });
  const game = (code) => page.evaluate(code);
  const button = page.locator('#start');
  await game(() => window.harness.tick(200, false));
  report('nothing happens before the start button', await button.isVisible() && await game(() => window.game.overlay.title.isWaiting && window.game.state.phase === 'title'));
  await button.click(); await button.waitFor({ state: 'hidden' });
  // A double click doesn't skip the intro.
  await page.locator('#paratrooper').click(); await page.waitForTimeout(200);
  const letters = await page.evaluate(() => {
    const { harness: H, game: g } = window; const counts = []; const { sprite } = g.renderer; let count = 0; let tune = -1;
    g.renderer.sprite = (...a) => { count++; sprite(...a); };
    for (let i = 0; i < 160; i++) { count = 0; H.tick(1, false); counts.push(count); if (tune < 0 && g.sound.isTuneHeard) tune = i; }
    g.renderer.sprite = sprite; return { at: Array.from({ length: 11 }, (_, k) => counts.indexOf(k + 1)), tune, isIntro: g.overlay.title.isIntro };
  });
  report('letters appear one by one, 4 ticks apart', letters.at.every((f, k) => Math.abs(f - k * 13.18) <= 1.01), letters.at.join(' '));
  report('then the tune plays, still without text', Math.abs(letters.tune - 149) < 3 && letters.isIntro, `frame ${letters.tune}`);
  await page.keyboard.press('Space');
  report('it goes on when the game starts', (await voices()) === 'running: tune' && await game(() => window.game.state.phase === 'playing'), await voices());
  await game(() => { window.game.barrel.lastShot = -1e6; window.game.barrel.fire(); });
  report('until the first shot', (await voices()) === 'running: shot', await voices());
  await game(() => { const g = window.game; window.harness.quiet(); g.flightController.dropBomb(300, 80); window.harness.tick(1, false); });
  report('a bomb whistles', /bomb/.test(await voices()), await voices());
  await game(() => { window.game.overlay.togglePause(); window.harness.tick(1); }); await page.waitForTimeout(100);
  report('silent while paused', /^suspended/.test(await voices()), await voices());
  await game(() => { window.game.overlay.togglePause(); window.harness.tick(1); }); await page.waitForTimeout(100);
  await game(() => { for (let i = 0; i < 2000 && window.game.state.phase === 'playing'; i++) window.harness.tick(1, false); });
  report('it hits: explosions, then the last tune', /turret,tune/.test(await voices()) && !/bomb/.test(await voices()), await voices());
  await game(() => window.game.restart());
  report('silent after a restart', (await voices()) === 'running: ', await voices());

  // The whole intro in real time, with and without sound.
  const intro = async (isMuted) => {
    const other = await open('index.html');
    if (isMuted) await other.keyboard.press('m');
    await other.locator('#start').click();
    const result = await other.evaluate(async () => {
      const g = window.game; const begin = performance.now(); let tune = null; let heardFrom = 0; const clock = () => g.sound.output.ctx.currentTime;
      return new Promise((resolve) => { const timer = setInterval(() => {
        window.harness.tick(1, false); const now = (performance.now() - begin) / 1000;
        if (tune === null && g.sound.isTuneHeard) { tune = now; heardFrom = clock(); }
        if (!g.overlay.title.isIntro || now > 14) { clearInterval(timer); resolve({ tune, length: clock() - heardFrom, now }); }
      }, 1000 / 60); });
    });
    await other.close(); return result;
  };
  // The audio clock of a headless browser is a few percent slow, so the length
  // of the tune is measured with that clock.
  const loud = await intro(false);
  report('with sound: letters, tune, text', Math.abs(loud.tune - 2.47) < 0.15 && Math.abs(loud.length - 6.7) < 0.1, `tune at ${loud.tune?.toFixed(2)} s, text ${loud.length.toFixed(2)} s later`);
  const muted = await intro(true);
  report('muted: the text comes right after the letters', muted.tune === null && Math.abs(muted.now - 2.47) < 0.15, `at ${muted.now.toFixed(2)} s`);
} finally { await stop(); }
process.exit(failed ? 1 : 0);
