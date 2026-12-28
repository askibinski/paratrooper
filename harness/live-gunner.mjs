// The production build with the real loop, real keys and a real mouse: frame
// times in the 2D view, during the move and behind the gun.
//   node harness/live-gunner.mjs [chrome flags]
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import { ROOT } from './browser.mjs';
const args = process.argv.slice(2).length ? process.argv.slice(2) : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const server = await preview({ root: ROOT, configFile: false, preview: { port: 5294, strictPort: true, open: false, host: '127.0.0.1' } });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args });
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 760 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall/.test(m.text())) errors.push(m.text()); });
  await page.goto('http://127.0.0.1:5294/');
  await page.waitForTimeout(500);
  await page.keyboard.press('Space');
  await page.evaluate(() => { const g = window.game; g.flightController.intermission = 0; window.times = []; const { tick } = g; g.tick = () => { const t = performance.now(); tick(); window.times.push([t, performance.now() - t]); }; });
  const measure = async (label, ms, during = async () => page.waitForTimeout(ms)) => {
    await page.evaluate(() => { window.times.length = 0; }); await during();
    console.log(label, JSON.stringify(await page.evaluate(() => {
      const { times } = window; const own = times.map((t) => t[1]).sort((a, b) => a - b); const gaps = times.slice(1).map((t, i) => t[0] - times[i][0]).sort((a, b) => a - b);
      const gl = window.game.renderer.webgl.getContext(); const pixel = new Uint8Array(4); const t = performance.now();
      for (let i = 0; i < 20; i++) { window.game.renderer.present(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); }
      const gpu = (performance.now() - t) / 20; const g = window.game;
      return { frames: times.length, fps: +(1000 * gaps.length / (times.at(-1)[0] - times[0][0])).toFixed(1), slowestGapMs: +gaps.at(-1).toFixed(1), jsMedianMs: +own[own.length >> 1].toFixed(2), presentWithGpuMs: +gpu.toFixed(2), t: g.view.t, phase: g.state.phase, score: g.score.score, gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) };
    })));
  };
  await measure('2D', 5000);
  await measure('move', 0, async () => { await page.click('#view'); await page.waitForFunction(() => window.game.view.isGunner, null, { timeout: 60000 }); });
  const box = await page.locator('canvas').boundingBox();
  await measure('gunner', 0, async () => {
    await page.mouse.move(box.x + 400, box.y + 100); await page.mouse.down();
    for (let i = 0; i < 100; i++) { await page.mouse.move(box.x + 400 + 300 * Math.sin(i / 8), box.y + 60 + 30 * Math.cos(i / 5)); await page.waitForTimeout(50); }
    await page.mouse.up();
  });
  await page.keyboard.down('ArrowLeft'); await page.keyboard.down('Space'); await page.waitForTimeout(400); await page.keyboard.up('ArrowLeft'); await page.keyboard.up('Space');
  console.log('keys', JSON.stringify(await page.evaluate(() => ({ x: window.game.gunner.crosshair.x, shots: window.game.barrel.bullets.length }))));
  await page.keyboard.press('v'); await page.waitForFunction(() => window.game.view.isFlat, null, { timeout: 60000 });
  console.log('errors', errors);
} finally { await browser.close(); await new Promise((r) => server.httpServer.close(r)); }
