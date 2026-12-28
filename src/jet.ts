import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import FlightController from "./flight-controller";
import GameState from "./game-state";
import { Capsule, jetLane, Point3 } from "./arena";
import Flight from "./flight";
import type ViewMode from "./view-mode";
import { Bounds, getRndInteger } from "./utils";

// The jet of the original game as a pixel sprite, facing left: an outlined
// fuselage and tail fin, a white nose, a stripe and two exhaust sparks.
export const JET_SPRITE = [
  '.......................CCCC',
  '......................C..C.',
  '.....................C...C.',
  '....................C....C.',
  '........WWWW.......C.....C.',
  '.....WWWWWWWCCCCCCC......C.',
  '...WWWWWWW...............CP',
  '..CWWW.......PPPPPPP.....C.',
  '..C.....................C.P',
  '...CCCCCCCCCCCCCCCCCCCCC...',
];

export const JET_COLORS: Record<string, string> = {
  C: Canvas.BLUE,
  W: Canvas.WHITE,
  P: Canvas.PINK,
};

// Jets fly high and fast, and drop a bomb aimed at the turret.
export default class Jet {

  static readonly SPEED = 8;
  static readonly ALTITUDE = 45;
  // Size of one sprite pixel on the canvas.
  static readonly PIXEL_SIZE = 5;
  static readonly LENGTH = JET_SPRITE[0].length * Jet.PIXEL_SIZE;
  static readonly HEIGHT = JET_SPRITE.length * Jet.PIXEL_SIZE;
  static readonly START_CANVAS_OFFSET = 150;
  // Horizontal distance from the turret in which the bomb is released.
  static readonly DROP_MAX_DISTANCE = 650;
  static readonly DROP_MIN_DISTANCE = 280;
  static readonly HIT_RADIUS = 20;
  // In the 3D view, distance from the turret seen from above.
  static readonly DROP_MAX_RADIUS = 900;
  static readonly DROP_MIN_RADIUS = 450;

  // 1: flies from right to left. -1: flies from left to right (mirrored).
  direction = 1;
  x = 0;
  y = Jet.ALTITUDE;
  z = 0;
  // Only in the 3D view: flies anywhere, in any direction.
  flight: Flight | null = null;
  hasDropped = false;
  isGone = false;

  constructor(readonly canvas: Canvas, readonly flightController: FlightController, readonly state: GameState, readonly renderer: GameRenderer, readonly view: ViewMode) { }

  launch = (direction: number, index = 0): void => {
    this.z = jetLane(index);
    this.direction = direction;
    this.x = (direction === -1) ? -Jet.START_CANVAS_OFFSET : this.canvas.width + Jet.START_CANVAS_OFFSET;
  }

  enter = (flight: Flight): void => {
    this.flight = flight;
    this.followFlight();
  }

  // From the 2D view into free flight. It keeps its course at first.
  takeOff = (): void => {
    this.flight ??= new Flight(this.x + this.direction * Jet.LENGTH / 2, this.y, this.z, this.direction === 1 ? 0 : Math.PI, Jet.SPEED, this.y);
  }

  private followFlight(): void {
    if (!this.flight) return;
    const { x, y, z, forward } = this.flight;
    this.direction = forward.x <= 0 ? 1 : -1;
    this.x = x + forward.x * Jet.LENGTH / 2;
    this.y = y;
    this.z = z;
  }

  get centerX(): number {
    return this.flight ? this.flight.x : this.x + this.direction * Jet.LENGTH / 2;
  }

  get hitShape(): Capsule {
    const { x, z } = this.flight?.forward ?? { x: -this.direction, z: 0 };
    const at = (offset: number): Point3 => ({ x: this.centerX + x * offset, y: this.y, z: this.z + z * offset });
    return { a: at(50), b: at(-50), radius: Jet.HIT_RADIUS };
  }

  bounds = (): Bounds => {
    if (this.flight) {
      const half = Math.max(20, Math.abs(this.flight.forward.x) * Jet.LENGTH / 2);
      return { left: this.centerX - half, right: this.centerX + half, top: this.y - Jet.HEIGHT / 2, bottom: this.y + Jet.HEIGHT / 2 };
    }
    const left = this.direction === 1 ? this.x : this.x - Jet.LENGTH;
    return { left, right: left + Jet.LENGTH, top: this.y - Jet.HEIGHT / 2, bottom: this.y + Jet.HEIGHT / 2 };
  }

  run = (): void => {
    if (this.flight) this.fly(this.flight);
    else this.x -= this.direction * Jet.SPEED;
    this.maybeDropBomb();
    this.renderer.jet(this);

    const hasLeft = this.flight ? this.flight.hasLeft : this.x > this.canvas.width + Jet.START_CANVAS_OFFSET || this.x < -Jet.START_CANVAS_OFFSET;
    if (hasLeft) {
      this.isGone = true;
    }
  }

  private fly(flight: Flight): void {
    if (this.view.target === 'gunner') {
      flight.step();
      this.followFlight();
      return;
    }
    const isLevel = flight.level(Jet.ALTITUDE);
    this.followFlight();
    if (isLevel) this.flight = null;
  }

  maybeDropBomb = (): void => {
    if (this.hasDropped || !this.state.isPlaying) return;

    if (this.flight) {
      const { radius, isLeaving } = this.flight;
      if (isLeaving || radius > Jet.DROP_MAX_RADIUS) return;
      if (getRndInteger(0, 30) === 0 || radius - this.flight.speed < Jet.DROP_MIN_RADIUS) {
        this.flightController.dropBomb(this.flight.x, this.y + 15, this.z);
        this.hasDropped = true;
      }
      return;
    }

    // Positive while approaching the turret.
    const distance = (this.x - this.canvas.centerX) * this.direction;
    if (distance > Jet.DROP_MAX_DISTANCE || distance < Jet.DROP_MIN_DISTANCE) return;

    // Drop at a random moment, but always before passing the minimum distance.
    if (getRndInteger(0, 25) === 0 || distance - Jet.SPEED < Jet.DROP_MIN_DISTANCE) {
      this.flightController.dropBomb(this.x + this.direction * 60, this.y + 15, this.z);
      this.hasDropped = true;
    }
  }

}
