import Canvas from "../../canvas";
import { drawSprite, type Sprite } from "../sprite";
import { createCanvasTexture, drawText, TextStyle } from "./text";
import { HEIGHT, WIDTH } from "./world";

// Just below the floor line.
const BAR_TOP = HEIGHT - Canvas.HUD_HEIGHT + 2;

type Command = { dim: number } | { text: string, x: number, y: number, style: TextStyle } | { sprite: Sprite, x: number, y: number };

// Everything on the screen instead of in the world: score, title, pause and
// game over. Drawn by the browser on a transparent canvas as large as the
// screen, and only when something changed.
export default class HudLayer {

  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  readonly texture;
  private commands: Command[] = [];
  private drawnKey = '';

  constructor() {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get a 2D context.');
    this.ctx = ctx;
    this.texture = createCanvasTexture(this.canvas);
  }

  beginFrame(): void {
    this.commands = [];
  }

  add(command: Command): void {
    this.commands.push(command);
  }

  // Remove the last dim and everything after it.
  undim(): void {
    for (let i = this.commands.length - 1; i >= 0; i--) {
      if ('dim' in this.commands[i]) {
        this.commands.length = i;
        return;
      }
    }
  }

  update(): void {
    const key = JSON.stringify(this.commands);
    if (key === this.drawnKey) return;
    this.drawnKey = key;

    this.ctx.clearRect(0, 0, WIDTH, HEIGHT);
    // The score bar. In the 2D view it's black already.
    this.ctx.fillStyle = Canvas.BLACK;
    this.ctx.fillRect(0, BAR_TOP, WIDTH, HEIGHT - BAR_TOP);
    this.commands.forEach((command) => {
      if ('dim' in command) {
        this.ctx.save();
        this.ctx.globalAlpha = command.dim;
        this.ctx.fillStyle = Canvas.BLACK;
        this.ctx.fillRect(0, 0, WIDTH, HEIGHT);
        this.ctx.restore();
      }
      else if ('sprite' in command) {
        drawSprite(this.ctx, command.sprite, command.x, command.y);
      }
      else {
        drawText(this.ctx, command.text, command.x, command.y, command.style);
      }
    });
    this.texture.needsUpdate = true;
  }

}
