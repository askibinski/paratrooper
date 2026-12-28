import type { GameRenderer } from "./render/renderer";
import { lineDepth } from "./depth";
import { Bounds } from "./utils";

// A bomb flies in a straight line towards its target (the turret).
export default class Bomb {

  static readonly RADIUS = 14;
  static readonly HALF_DEPTH = 14;

  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  targetY = 0;
  frame = 0;
  isGone = false;
  private fromY = 0;
  private fromZ = 0;

  constructor(readonly renderer: GameRenderer) { }

  launch = (x: number, y: number, targetX: number, targetY: number, speed: number, z = 0): void => {
    const distance = Math.hypot(targetX - x, targetY - y);
    this.x = x;
    this.y = y;
    this.targetY = targetY;
    this.fromY = y;
    this.fromZ = z;
    this.vx = (targetX - x) / distance * speed;
    this.vy = (targetY - y) / distance * speed;
  }

  // In a straight line to the turret, also in depth.
  depthAt = (y: number): number => lineDepth(y, this.fromY, this.fromZ, this.targetY);

  get z(): number {
    return this.depthAt(this.y);
  }

  get hasReachedTarget(): boolean {
    return this.y >= this.targetY;
  }

  bounds = (): Bounds => {
    return { left: this.x - Bomb.RADIUS, right: this.x + Bomb.RADIUS, top: this.y - Bomb.RADIUS, bottom: this.y + Bomb.RADIUS };
  }

  run = (): void => {
    this.frame++;
    this.x += this.vx;
    this.y += this.vy;

    this.renderer.bomb(this);
  }

}
