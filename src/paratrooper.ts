import TrooperController from "./trooper-controller";
import { glideDepth, groundDepth } from "./depth";
import { Bounds, getRndInteger } from "./utils";

// falling: in the air. landed: on the ground (or on top of other troopers).
// assault: storming the turret.
export type TrooperState = 'falling' | 'landed' | 'assault';
// packed: not deployed (yet). open: floating down. shot: bad luck.
export type ChuteState = 'packed' | 'open' | 'shot';

interface Waypoint {
  x: number;
  y: number;
}

export default class Paratrooper {

  static readonly HEAD_SIZE = 12;
  static readonly WIDTH = 2 * Paratrooper.HEAD_SIZE;
  static readonly HEIGHT = 4 * Paratrooper.HEAD_SIZE;
  static readonly CHUTE_RADIUS = 30;
  static readonly CHUTE_LINE_WIDTH = 5;
  // Distance between the top of the head and the canopy.
  static readonly CHUTE_OFFSET = 48;
  static readonly CHUTE_FALL_SPEED = 1;
  static readonly FREE_FALL_SPEED = 4;
  static readonly SETTLE_SPEED = 4;
  static readonly WALK_SPEED = 2;
  static readonly HALF_DEPTH = 12;
  static readonly CHUTE_HALF_DEPTH = 30;

  // x is the center of the trooper, y the top of the head.
  x = 0;
  y = 0;
  // Where he left the heli.
  jumpY = 0;
  jumpZ = 0;
  state: TrooperState = 'falling';
  chute: ChuteState = 'packed';
  // Used to know who is standing on whom.
  landOrder = 0;
  waypoints: Waypoint[] = [];
  isGone = false;
  // Frames of free fall before the chute opens.
  private deployDelay = getRndInteger(10, 60);

  constructor(readonly trooperController: TrooperController) { }

  // He glides from the depth of the heli to his place on the ground. All
  // troopers with the same x land at the same depth, so a stack is a stack.
  depthAt = (y: number): number => (this.state === 'falling' ? glideDepth(this.x, y, this.jumpY, this.jumpZ) : groundDepth(this.x));

  get z(): number {
    return this.depthAt(this.y);
  }

  get hasOpenChute(): boolean {
    return this.state === 'falling' && this.chute === 'open';
  }

  get fallSpeed(): number {
    if (this.state !== 'falling') return 0;
    return this.chute === 'open' ? Paratrooper.CHUTE_FALL_SPEED : Paratrooper.FREE_FALL_SPEED;
  }

  bodyBounds = (): Bounds => {
    return {
      left: this.x - Paratrooper.WIDTH / 2,
      right: this.x + Paratrooper.WIDTH / 2,
      top: this.y,
      bottom: this.y + Paratrooper.HEIGHT,
    };
  }

  chuteBounds = (): Bounds => {
    const canopy = this.y - Paratrooper.CHUTE_OFFSET;
    return {
      left: this.x - Paratrooper.CHUTE_RADIUS,
      right: this.x + Paratrooper.CHUTE_RADIUS,
      top: canopy - Paratrooper.CHUTE_RADIUS,
      bottom: canopy + Paratrooper.CHUTE_RADIUS / 2,
    };
  }

  update = (): void => {
    switch (this.state) {
      case 'falling':
        this.fall();
        break;
      case 'landed':
        this.settle();
        break;
      case 'assault':
        // Marching is coordinated by the trooper controller.
        break;
    }
  }

  fall = (): void => {
    if (this.chute === 'packed' && --this.deployDelay <= 0) {
      this.chute = 'open';
    }

    // Obviously, because of Newton, a trooper falls faster without a chute.
    // There are 2 scenarios: he didn't deploy yet, or the poor bastard got
    // his chute shot down (which by the way is not against the convention
    // of Geneva apparently: https://en.wikipedia.org/wiki/Attacks_on_parachutists
    const speed = this.fallSpeed;
    const surface = this.trooperController.surfaceAt(this.x);

    if (this.y + Paratrooper.HEIGHT + speed < surface) {
      this.y += speed;
      return;
    }

    this.y = surface - Paratrooper.HEIGHT;
    if (this.chute === 'open') {
      this.trooperController.land(this);
    }
    else {
      this.trooperController.crash(this);
    }
  }

  // Troopers standing on someone who got shot drop down.
  settle = (): void => {
    const restingY = this.trooperController.restingY(this);
    if (this.y < restingY) {
      this.y = Math.min(restingY, this.y + Paratrooper.SETTLE_SPEED);
    }
  }

  // Move towards the next waypoint: first horizontally, then vertically.
  // Returns true when all waypoints are reached.
  march = (): boolean => {
    const waypoint = this.waypoints[0];
    if (!waypoint) return true;

    const step = (from: number, to: number): number => from + Math.sign(to - from) * Math.min(Paratrooper.WALK_SPEED, Math.abs(to - from));
    if (this.x !== waypoint.x) {
      this.x = step(this.x, waypoint.x);
    }
    else if (this.y !== waypoint.y) {
      this.y = step(this.y, waypoint.y);
    }
    else {
      this.waypoints.shift();
    }
    return this.waypoints.length === 0;
  }

}
