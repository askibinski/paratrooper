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
  await page.keyboard.press('v'); await page.waitForTimeout(200); await game(() => window.harness.tick(100, false));
  report('the tune starts with the first key', (await voices()) === 'running: tune', await voices());
  await page.keyboard.press('v'); await game(() => window.harness.tick(100, false)); await page.keyboard.press('Space');
  report('and goes on when the game starts', (await voices()) === 'running: tune', await voices());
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
} finally { await stop(); }
process.exit(failed ? 1 : 0);
