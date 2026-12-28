import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
// REAL_GPU=1: use the graphics card of this computer (Linux, Vulkan).
const REAL_GPU = ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu'];

// A private dev server and a private headless Chrome with software WebGL.
export async function start({ port = 5291, args = [] } = {}) {
  const server = await createServer({
    root: ROOT, configFile: false, logLevel: 'error',
    optimizeDeps: { entries: ['index.html', 'reference.html'] },
    server: { port, strictPort: true, open: false, host: '127.0.0.1', hmr: false },
  });
  await server.listen();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome', headless: true,
    args: [...(process.env.REAL_GPU ? REAL_GPU : SOFTWARE), '--ignore-gpu-blocklist', ...args],
  });
  const openOnce = async (url) => {
    const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
    page.on('pageerror', (e) => console.error('PAGE ERROR', url, e.message));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|AudioContext was not allowed/.test(m.text())) console.error('CONSOLE', url, m.text()); });
    await page.addInitScript({ path: path.join(ROOT, 'harness/scenarios.js') });
    await page.goto(`http://127.0.0.1:${port}/${url}`);
    await page.waitForFunction(() => window.game, null, { timeout: 8000 });
    await page.evaluate(() => window.harness.prepare());
    return page;
  };
  // A change of the network on this computer aborts requests, even local ones.
  const open = async (url, attempts = 3) => {
    try {
      return await openOnce(url);
    } catch (e) {
      if (attempts <= 1) throw e;
      return open(url, attempts - 1);
    }
  };
  const stop = async () => { await browser.close(); await server.close(); };
  return { open, stop, browser };
}
