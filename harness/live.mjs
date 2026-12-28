// Plays the production build with real keys and the real game loop, and
// measures how long a frame takes. Needs `npm run build`.
//   node harness/live.mjs [chrome flags]
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import { ROOT } from './browser.mjs';

const args = process.argv.slice(2).length ? process.argv.slice(2) : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const server = await preview({ root: ROOT, configFile: false, preview: { port: 5294, strictPort: true, open: false, host: '127.0.0.1' } });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args });
try {
  for (const query of ['?renderer=canvas', '?aa=1', '?aa=2']) {
    const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|AudioContext was not allowed/.test(m.text())) errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:5294/${query}`);
    await page.waitForTimeout(500);
    // The start button, and then the title.
    await page.keyboard.press('Space');
    await page.waitForTimeout(700);
    await page.keyboard.press('Space');
    const result = await page.evaluate(async () => {
      const { renderer } = window.game;
      const times = [];
      const { frame } = window.game;
      window.game.frame = () => { const t = performance.now(); frame(); times.push(performance.now() - t); };
      window.game.flightController.intermission = 0;
      const start = performance.now();
      for (let i = 0; i < 25; i++) {
        window.game.barrel.fire();
        window.game.effects.explode(400 + i * 30, 400);
        await new Promise((r) => setTimeout(r, 200));
      }
      const seconds = (performance.now() - start) / 1000;
      times.sort((a, b) => a - b);
      const gl = renderer.webgl?.getContext();
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      // Waits for the GPU: how long does a frame really take?
      let gpu = null;
      if (gl) {
        const pixel = new Uint8Array(4);
        const t = performance.now();
        for (let i = 0; i < 20; i++) { renderer.present(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); }
        gpu = (performance.now() - t) / 20;
      }
      return {
        gl: gl ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '2d', fps: +(times.length / seconds).toFixed(1),
        frameMsMedian: +times[times.length >> 1].toFixed(2), frameMs95: +times[Math.floor(times.length * 0.95)].toFixed(2), presentIncludingGpuMs: gpu && +gpu.toFixed(2), phase: window.game.state.phase,
      };
    });
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(200);
    console.log(query, JSON.stringify(result), 'paused', await page.evaluate(() => window.game.state.paused), 'errors', errors);
    await page.close();
  }
} finally { await browser.close(); await new Promise((r) => server.httpServer.close(r)); }
