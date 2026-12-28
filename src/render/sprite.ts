// A picture made of pixels: a character per pixel, with a color for some.
export interface Sprite {
  rows: string[];
  colors: Record<string, string>;
  pixelWidth: number;
  pixelHeight: number;
}

export const drawSprite = (ctx: CanvasRenderingContext2D, { rows, colors, pixelWidth, pixelHeight }: Sprite, x: number, y: number): void => {
  rows.forEach((row, j) => [...row].forEach((pixel, i) => {
    if (!(pixel in colors)) return;
    ctx.fillStyle = colors[pixel];
    ctx.fillRect(x + i * pixelWidth, y + j * pixelHeight, pixelWidth, pixelHeight);
  }));
};
