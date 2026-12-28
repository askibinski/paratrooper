// Are the remaining differences only antialiasing, or also shapes?
//
// The original drawing code is also run on a canvas that is 4 times as large
// and then scaled down, which gives a nearly exact picture of what it means to
// draw. Both the original at its normal size and the three.js version are
// compared with that. Only the world is compared: text looks different at
// another size.
import { start } from './browser.mjs';
import { decode } from './compare.mjs';

const SCALE = 4;
const SCENES = ['helis, both sides', 'exploding helis', 'jets with bomb', 'troopers', 'barrel and bullets', 'barrel horizontal', 'turret explodes (rubble)'];
// Above the score; the AIR ATTACK banner of some scenes is skipped as well.
const inWorld = (x, y) => y < 1122 && !(y > 425 && y < 525 && x > 370 && x < 1230);

const { open, stop } = await start({ port: 5295 });
const shot = async (url, scene, scale = 1) => {
  const page = await open(url);
  const image = await page.evaluate(([s, k]) => {
    if (k > 1) {
      const canvas = document.querySelector('#paratrooper');
      canvas.width *= k;
      canvas.height *= k;
      canvas.getContext('2d').scale(k, k);
    }
    window.harness.scenes[s]();
    return window.harness.capture();
  }, [scene, scale]);
  await page.close();
  return decode(image);
};
const shrink = (image) => {
  const width = image.width / SCALE, height = image.height / SCALE;
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) for (let c = 0; c < 3; c++) {
    data[((y / SCALE | 0) * width + (x / SCALE | 0)) * 4 + c] += image.data[(y * image.width + x) * 4 + c] / SCALE ** 2;
  }
  return { width, height, data };
};
const error = (truth, image) => {
  let max = 0, sum = 0, over = 0;
  for (let y = 0; y < truth.height; y++) for (let x = 0; x < truth.width; x++) {
    if (!inWorld(x, y)) continue;
    let d = 0;
    const i = (y * truth.width + x) * 4;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(truth.data[i + c] - image.data[i + c]));
    max = Math.max(max, d); sum += d; if (d > 32) over++;
  }
  return `max ${max.toFixed(0).padStart(3)}  sum ${sum.toFixed(0).padStart(6)}  >32: ${String(over).padStart(4)}`;
};
try {
  for (const scene of SCENES) {
    const truth = shrink(await shot('reference.html', scene, SCALE));
    console.log(scene);
    console.log('  original canvas  ', error(truth, await shot('reference.html', scene)));
    for (const aa of [1, 2, 4]) console.log(`  three aa=${aa}       `, error(truth, await shot(`index.html?aa=${aa}`, scene)));
  }
} finally { await stop(); }
