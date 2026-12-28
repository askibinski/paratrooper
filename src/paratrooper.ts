import TrooperController from "./trooper-controller";
import type { Capsule } from "./arena";
import { Bounds, getRndInteger } from "./utils";

// falling: in the air. landed: on the ground (or on top of other troopers).
// assault: storming the turret.
export type TrooperState = 'falling' | 'landed' | 'assault';
// packed: not deployed (yet). open: floating down. shot: bad luck.
export type ChuteState = 'packed' | 'open' | 'shot';

interface Waypoint {
  x: number;
  y: number;
  z: number;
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

  // x is the center of the trooper, y the top of the head.
  x = 0;
  y = 0;
  // He falls straight down, but in the 2D view he can land on someone at
  // another depth. Then he drifts there, so a stack is a stack in 3D too.
  z = 0;
  state: TrooperState = 'falling';
  chute: ChuteState = 'packed';
  // Used to know who is standing on whom.
  landOrder = 0;
  waypoints: Waypoint[] = [];
  isGone = false;
  // Frames of free fall before the chute opens.
  private deployDelay = getRndInteger(10, 60);

  constructor(readonly trooperController: TrooperController) { }

  get bodyShape(): Capsule {
    const { x, z } = this;
    return { a: { x, y: this.y + 8, z }, b: { x, y: this.y + Paratrooper.HEIGHT - 8, z }, radius: Paratrooper.WIDTH / 2 };
  }

  get chuteShape(): Capsule {
    const center = { x: this.x, y: this.y - Paratrooper.CHUTE_OFFSET - 8, z: this.z };
    return { a: center, b: center, radius: Paratrooper.CHUTE_RADIUS - 4 };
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
    const { surface, z } = this.trooperController.landingAt(this);

    if (this.y + Paratrooper.HEIGHT + speed < surface) {
      this.z += (z - this.z) * speed / Math.max(speed, surface - this.y - Paratrooper.HEIGHT);
      this.y += speed;
      return;
    }

    this.y = surface - Paratrooper.HEIGHT;
    this.z = z;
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
  // In the 2D view, the depth just comes along.
  march = (): boolean => {
    const waypoint = this.waypoints[0];
    if (!waypoint) return true;

    const step = (from: number, to: number): number => from + Math.sign(to - from) * Math.min(Paratrooper.WALK_SPEED, Math.abs(to - from));
    if (this.x !== waypoint.x || this.z !== waypoint.z) {
      const [dx, dz] = [waypoint.x - this.x, waypoint.z - this.z];
      const distance = this.trooperController.isSpatial ? Math.hypot(dx, dz) : Math.abs(dx);
      const part = distance > Paratrooper.WALK_SPEED ? Paratrooper.WALK_SPEED / distance : 1;
      this.z = part === 1 ? waypoint.z : this.z + dz * part;
      this.x = part === 1 ? waypoint.x : this.trooperController.isSpatial ? this.x + dx * part : step(this.x, waypoint.x);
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
