import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import TrooperController from "./trooper-controller";
import GameState from "./game-state";
import Turret from "./turret";
import Paratrooper from "./paratrooper";
import { Capsule, heliLane, LANDING_EDGE, LANDING_MIN_RADIUS, Point3 } from "./arena";
import Flight from "./flight";
import FlightController from "./flight-controller";
import type ViewMode from "./view-mode";
import { Bounds, getRndInteger, shuffle } from "./utils";

// The parts of a heli, drawn back to front. When the heli explodes, every
// part falls down separately.
export const HELI_PARTS = [
  'tail-long',
  'tail-short',
  'heli-body',
  'heli-body-stroke',
  'heli-body-window',
  'rotor-connection',
  'top-rotor-left',
  'top-rotor-right',
  'landing-gear-left',
  'landing-gear-right',
  'landing-gear-bar',
  'tail-rotor',
] as const;

export type HeliPart = typeof HELI_PARTS[number];

// The point every part spins around when the heli explodes, relative to the
// heli and before scaling (y points down).
export const HELI_PART_CENTERS: Record<HeliPart, [number, number]> = {
  'tail-long': [240, -15],
  'tail-short': [210, 0],
  'heli-body': [100, 0],
  'heli-body-stroke': [100, 0],
  'heli-body-window': [62.5, -25],
  'rotor-connection': [100, -65],
  'top-rotor-left': [100, -80],
  'top-rotor-right': [100, -80],
  'landing-gear-left': [50, 67.5],
  'landing-gear-right': [150, 76.5],
  'landing-gear-bar': [105, 85],
  'tail-rotor': [330, -15],
};

export default class Heli {

  static readonly SCALE = 0.36;
  static readonly ROTOR_BLADE_MAX_LENGTH = 130;
  static readonly ROTOR_SPEED = 20;
  static readonly START_CANVAS_OFFSET = 100;
  static readonly TAIL_LENGTH = 180;
  static readonly JUMP_MARGIN = 50;
  // Troopers stay clear of the turret, so there is room to storm it.
  static readonly TURRET_MARGIN = 50;
  static readonly DROP_COOLDOWN = 40;
  static readonly HIT_HEIGHT = 30;
  // Frames after which all exploding parts have fallen off canvas.
  static readonly EXPLOSION_FRAMES = 60;
  // Horizontal reach of the falling debris, measured from the heli center.
  static readonly DEBRIS_RADIUS = 60;
  // From the nose to the mast of the rotor.
  static readonly MAST = Heli.SCALE * 100;
  static readonly HIT_RADIUS = 20;

  // 1: flies from right to left. -1: flies from left to right (mirrored).
  direction = 1;
  startX = 0;
  startY = 0;
  speed = 5;
  maxTroopers = 1;
  troopersDropped = 0;
  dropCooldown = 0;
  rotorBladeLength = 0;
  rotorBladeDirection = -1;
  tailRotation = 0;
  isExploding = false;
  // Shot down from the gunner view: the debris has a depth too.
  isSpatialKill = false;
  // The depth at which it flies in the 2D view. Doesn't matter there.
  lane = 0;
  // Only in the 3D view: flies anywhere, in any direction.
  flight: Flight | null = null;
  frame = 0;
  frameSinceExplosion = 0;
  isGone = false;
  // How far the debris had fallen in the previous frame.
  private lastDebrisY = 0;

  // "explode" multipliers. These are used to change the direction and speed
  // of the falling parts in a random way. One for every part.
  readonly multipliers: number[];
  readonly explodeRotateDirections: number[];

  // If you look at the original game, I think helis from the right always
  // fly above the helis from the left (they never use the same height).
  constructor(readonly canvas: Canvas, readonly trooperController: TrooperController, readonly state: GameState, readonly renderer: GameRenderer, readonly view: ViewMode) {
    this.multipliers = shuffle([0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3]);
    this.explodeRotateDirections = shuffle([-1, -1, -1, -1, -1, -1, 1, 1, 1, 1, 1, 1]);
  }

  // index: helis take the lanes of their side in turn.
  launch = (direction: number, height: number, index = 0): void => {
    this.direction = direction;
    this.lane = heliLane(direction, index);
    this.startY = height;
    this.startX = (direction === -1) ? -Heli.START_CANVAS_OFFSET : this.canvas.width + Heli.START_CANVAS_OFFSET;
  }

  // Comes from any side (3D view).
  enter = (flight: Flight): void => {
    this.flight = flight;
    this.followFlight();
  }

  // From the 2D view into free flight. It keeps its course at first.
  takeOff = (): void => {
    this.flight ??= new Flight(this.centerX, this.startY, this.lane, this.direction === 1 ? 0 : Math.PI, this.speed, getRndInteger(180, 420));
  }

  // The 2D view knows where it is as well.
  private followFlight(): void {
    if (!this.flight) return;
    const { x, y, z, forward } = this.flight;
    this.direction = forward.x <= 0 ? 1 : -1;
    this.startX = x + forward.x * Heli.MAST;
    this.startY = y;
    this.lane = z;
  }

  get centerX(): number {
    return this.flight ? this.flight.x : this.startX + this.direction * Heli.MAST;
  }

  get hitShape(): Capsule {
    const { x, z } = this.flight?.forward ?? { x: -this.direction, z: 0 };
    const at = (offset: number): Point3 => ({ x: this.centerX + x * offset, y: this.startY, z: this.lane + z * offset });
    return { a: at(28), b: at(-75), radius: Heli.HIT_RADIUS };
  }

  private get debrisY(): number {
    return this.startY + this.frameSinceExplosion * this.frameSinceExplosion;
  }

  get z(): number {
    return this.lane;
  }

  bounds = (): Bounds => {
    const width = Math.round(2 * Heli.SCALE * Heli.TAIL_LENGTH);
    if (this.flight) {
      // Seen from the front, it is shorter while it turns.
      const { x } = this.flight.forward;
      const [nose, tail] = [this.startX, this.startX - x * width];
      return { left: Math.min(nose, tail) - 10, right: Math.max(nose, tail) + 10, top: this.startY - Heli.HIT_HEIGHT, bottom: this.startY + Heli.HIT_HEIGHT };
    }
    const left = this.direction === 1 ? this.startX : this.startX - width;
    return { left, right: left + width, top: this.startY - Heli.HIT_HEIGHT, bottom: this.startY + Heli.HIT_HEIGHT };
  }

  run = (): void => {
    this.frame++;
    this.maybeDropTrooper();

    // This is a trick to use the frames since explosion for altering the
    // positions of the exploding parts. We only use half the frames (even
    // numbers) otherwise the animation is too fast.
    if (this.isExploding && this.frame % 2 === 0) {
      this.frameSinceExplosion++;
    }
    if (this.isExploding) {
      this.hitWithDebris();
    }

    this.renderer.heli(this);

    // Visually, this gives the impression of rotating blades, because our brain want to believe.
    this.rotorBladeLength += this.rotorBladeDirection * Heli.ROTOR_SPEED;
    if (this.rotorBladeLength < 0 || this.rotorBladeLength > Heli.ROTOR_BLADE_MAX_LENGTH) {
      this.rotorBladeDirection = -this.rotorBladeDirection;
    }
    this.tailRotation += 0.1;

    // Make the whole thing fly!
    if (this.flight) this.fly(this.flight);
    else this.startX -= this.direction * this.speed;

    if (this.wentOffCanvas() || this.frameSinceExplosion > Heli.EXPLOSION_FRAMES) {
      this.isGone = true;
    }
  }

  private fly(flight: Flight): void {
    if (this.isExploding || this.view.target === 'gunner') {
      flight.step();
      this.followFlight();
      return;
    }
    // Back in the 2D view: turn until it flies like the others.
    const isLevel = flight.level(this.direction === -1 ? FlightController.HELI_HEIGHT_LOW : FlightController.HELI_HEIGHT_HIGH);
    this.followFlight();
    if (isLevel) this.flight = null;
  }

  // Each frame there is a small chance a trooper will jump, but not near the
  // canvas border or above (or close to) the turret.
  maybeDropTrooper = (): void => {
    if (this.dropCooldown > 0) {
      this.dropCooldown--;
      return;
    }
    if (this.isExploding || !this.state.isPlaying || this.troopersDropped >= this.maxTroopers) return;
    if (getRndInteger(0, 100) !== 0) return;

    // Troopers land on a grid, so they can stack (and be killed by a
    // trooper falling on top of them).
    const x = TrooperController.snapToGrid(this.centerX);
    const z = this.flight ? TrooperController.snapToGrid(this.lane) : this.lane;
    const turretZone = Turret.BASE_SIZE / 2 + Heli.TURRET_MARGIN;
    if (x < Heli.JUMP_MARGIN || x > this.canvas.width - Heli.JUMP_MARGIN || Math.abs(x - this.canvas.centerX) < turretZone) return;
    if (this.flight && (Math.abs(z) > LANDING_EDGE || Math.hypot(x - this.canvas.centerX, z) < LANDING_MIN_RADIUS)) return;

    this.trooperController.createTrooper(x, this.startY + 40, z);
    this.troopersDropped++;
    this.dropCooldown = Heli.DROP_COOLDOWN;
  }

  // Like in the original, falling debris kills troopers below the heli.
  hitWithDebris = (): void => {
    const { debrisY } = this;
    const fromY = this.lastDebrisY || this.startY;
    this.lastDebrisY = debrisY;

    this.trooperController.troopers
      .filter((trooper) => !trooper.isGone
        && trooper.state !== 'assault'
        && Math.abs(trooper.x - this.centerX) <= Heli.DEBRIS_RADIUS
        && (!this.isSpatialKill || Math.abs(trooper.z - this.z) <= Heli.DEBRIS_RADIUS)
        // The debris passed the trooper since the previous frame.
        && trooper.y <= debrisY
        && trooper.y + Paratrooper.HEIGHT >= fromY)
      .forEach((trooper) => this.trooperController.kill(trooper));
  }

  // Check if the heli flew over and went off canvas.
  wentOffCanvas = (): boolean => {
    if (this.flight) return this.flight.hasLeft;
    return this.startX > this.canvas.width + Heli.START_CANVAS_OFFSET || this.startX < -Heli.START_CANVAS_OFFSET;
  }

}
