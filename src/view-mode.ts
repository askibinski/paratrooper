import type { GameRenderer } from "./render/renderer";
import GameState from "./game-state";
import { isTyping } from "./utils";

export type View = 'flat' | 'gunner';

const ease = (t: number): number => t * t * t * (6 * t * t - 15 * t + 10);

const inverseEase = (s: number): number => {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (ease(middle) < s) low = middle;
    else high = middle;
  }
  return high;
};

// Which view the player chose, and where the camera is on its way there.
export default class ViewMode {

  // Duration of the whole move.
  static readonly FRAMES = 96;
  // From behind the gun, you can't see how the turret is stormed. The camera
  // then moves back until it almost has the 2D view again.
  static readonly OVERVIEW = inverseEase(0.1);

  target: View = 'flat';
  // Progress of the move in time (0: 2D view, 1: gunner view).
  t = 0;
  // The player is switching: the game stands still until the camera arrives.
  isSwitching = false;
  onSwitch: (target: View) => void = () => undefined;
  private readonly button = document.querySelector<HTMLButtonElement>('#view');

  constructor(readonly state: GameState, readonly renderer: GameRenderer) {
    if (!renderer.hasDepth) {
      this.button?.remove();
      return;
    }
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyV' && !e.repeat && !isTyping()) this.toggle();
    });
    this.button?.addEventListener('click', () => {
      this.toggle();
      // Otherwise the space bar would "click" the button again.
      this.button?.blur();
    });
  }

  // Position of the camera, see render/view-projection.ts.
  get s(): number {
    return ease(this.t);
  }

  get isFlat(): boolean {
    return this.target === 'flat' && this.t === 0;
  }

  get isGunner(): boolean {
    return this.target === 'gunner' && this.t === 1;
  }

  private get goal(): number {
    if (this.target === 'flat') return 0;
    const { phase } = this.state;
    return phase === 'title' || phase === 'playing' ? 1 : ViewMode.OVERVIEW;
  }

  // During the move, this turns the camera around.
  toggle = (): void => {
    if (!this.renderer.hasDepth) return;
    this.target = this.target === 'flat' ? 'gunner' : 'flat';
    this.isSwitching = true;
    if (this.button) this.button.textContent = this.target === 'flat' ? '3D view (V)' : '2D view (V)';
    this.onSwitch(this.target);
  }

  // Moves the camera one frame. Returns whether it moved.
  advance = (): boolean => {
    const distance = this.goal - this.t;
    if (distance === 0) {
      this.isSwitching = false;
      return false;
    }
    const step = 1 / ViewMode.FRAMES;
    this.t = Math.abs(distance) <= step + 1e-9 ? this.goal : this.t + Math.sign(distance) * step;
    if (this.t === this.goal) this.isSwitching = false;
    return true;
  }

}
