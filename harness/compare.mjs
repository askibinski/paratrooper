import { PNG } from 'pngjs';

export const decode = (dataUrl) => PNG.sync.read(Buffer.from(dataUrl.split(',')[1], 'base64'));

// a: reference, b: candidate.
// differing: any channel differs at all. visible: by more than 8 of 255.
// solid: differs by more than 2 while the reference is one flat color in the
// 3x3 pixels around it, so it can't be the antialiasing of an edge.
export function compare(a, b) {
  const { width, height } = a;
  if (b.width !== width || b.height !== height) throw new Error('size');
  const diff = new PNG({ width, height });
  let differing = 0, visible = 0, solid = 0, max = 0, sum = 0;
  const solidAt = [];
  for (let i = 0; i < a.data.length; i += 4) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a.data[i + c] - b.data[i + c]));
    diff.data[i] = diff.data[i + 1] = diff.data[i + 2] = a.data[i + 1] >> 2;
    diff.data[i + 3] = 255;
    if (d === 0) continue;
    differing++; sum += d; max = Math.max(max, d);
    if (d > 8) visible++;
    if (d > 2) {
      const x = i / 4 % width, y = Math.floor(i / 4 / width);
      let flat = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = Math.min(width - 1, Math.max(0, x + dx)), Y = Math.min(height - 1, Math.max(0, y + dy));
        const j = (Y * width + X) * 4;
        for (let c = 0; c < 3; c++) if (Math.abs(a.data[j + c] - a.data[i + c]) > 2) flat = false;
      }
      if (flat) { solid++; if (solidAt.length < 5) solidAt.push([x, y, d]); }
    }
    diff.data[i] = 255; diff.data[i + 1] = d > 8 ? 0 : 160; diff.data[i + 2] = 0;
  }
  return { differing, percent: differing / (width * height) * 100, visible, solid, solidAt, max, mean: differing ? sum / differing : 0, diff };
}
