import type { GameRenderer } from "./render/renderer";
import type { ViewState } from "./render/view-projection";
import { smooth } from "./render/view-projection";
import { clamp, wrapAngle } from "./arena";
import GameState from "./game-state";
import { isTyping } from "./utils";

export type View = 'flat' | 'gunner';

const ease = (t: number): number => t * t * t * (6 * t * t - 15 * t + 10);

// Which view the player chose, and where the camera is on its way there.
export default class ViewMode implements ViewState {

  // Duration of the whole move.
  static readonly FRAMES = 96;
  // To the overview and back.
  static readonly OVERVIEW_FRAMES = 60;

  target: View = 'flat';
  // Progress of the move in time (0: 2D view, 1: gunner view).
  t = 0;
  // The player is switching: the game stands still until the camera arrives.
  isSwitching = false;
  // Direction of the gun, set by the gunner. The camera follows it.
  heading = 0;
  elevation = 0;
  overviewHeading = 0;
  onSwitch: (target: View) => void = () => undefined;
  // From behind the gun, you can't see how the turret is stormed. The camera
  // then moves back and turns to the front.
  private overviewProgress = 0;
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

  get overview(): number {
    return smooth(this.overviewProgress);
  }

  get isFlat(): boolean {
    return this.target === 'flat' && this.t === 0;
  }

  get isGunner(): boolean {
    return this.target === 'gunner' && this.t === 1;
  }

  // During the move, this turns the camera around.
  toggle = (): void => {
    if (!this.renderer.hasDepth) return;
    this.target = this.target === 'flat' ? 'gunner' : 'flat';
    this.isSwitching = true;
    // The camera takes the short way back.
    this.heading = wrapAngle(this.heading);
    if (this.button) this.button.textContent = this.target === 'flat' ? '3D view (V)' : '2D view (V)';
    this.onSwitch(this.target);
  }

  // Moves the camera one frame towards the chosen view.
  advance = (): void => {
    const goal = this.target === 'flat' ? 0 : 1;
    this.t = this.towards(this.t, goal, 1 / ViewMode.FRAMES);
    if (this.t === goal) this.isSwitching = false;
  }

  // Every frame of the game.
  follow = (): void => {
    const { phase } = this.state;
    const goal = phase === 'title' || phase === 'playing' ? 0 : 1;
    // The short way around.
    if (goal === 1 && this.overviewProgress === 0) this.heading = wrapAngle(this.heading);
    this.overviewProgress = this.isFlat ? goal : this.towards(this.overviewProgress, goal, 1 / ViewMode.OVERVIEW_FRAMES);
  }

  private towards(value: number, goal: number, step: number): number {
    return Math.abs(goal - value) <= step + 1e-9 ? goal : value + clamp(goal - value, -step, step);
  }

}
