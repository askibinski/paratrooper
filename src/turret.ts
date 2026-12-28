import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import GameState from "./game-state";
import Effects from "./effects";
import Sound from "./sound";

export default class Turret {

  static readonly BASE_SIZE = 200;

  // Turret width/height (the pink part on top of the base).
  readonly twh = Math.round(Turret.BASE_SIZE / 3);

  constructor(readonly canvas: Canvas, readonly state: GameState, readonly effects: Effects, readonly sound: Sound, readonly renderer: GameRenderer) { }

  get baseTop(): number {
    return this.canvas.groundY - Turret.BASE_SIZE;
  }

  get baseLeft(): number {
    return this.canvas.centerX - Turret.BASE_SIZE / 2;
  }

  get baseRight(): number {
    return this.canvas.centerX + Turret.BASE_SIZE / 2;
  }

  // The point the barrel rotates around (and bullets are fired from).
  get pivotX(): number {
    return this.canvas.centerX;
  }

  get pivotY(): number {
    return this.baseTop - this.twh;
  }

  get isDestroyed(): boolean {
    return this.state.phase === 'destroyed' || this.state.phase === 'over';
  }

  // Kaboom. Game over.
  destroy = (): void => {
    if (this.isDestroyed) return;

    this.state.setPhase('destroyed');
    this.effects.explode(this.pivotX, this.pivotY, { count: 80, speed: 14, size: 14, life: 120 });
    this.effects.explode(this.pivotX, this.baseTop + Turret.BASE_SIZE / 2, { count: 60, speed: 10, size: 18, life: 140 });
    this.canvas.shake();
    this.sound.turretExplosion();
  }

  draw = (): void => {
    this.renderer.turret(this);
  }

}
