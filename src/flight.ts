import { CENTER_X, clamp, Point3, SKY_RADIUS, wrapAngle } from "./arena";

const random = (min: number, max: number): number => min + Math.random() * (max - min);

// Free flight through the arena, in any direction. An aircraft only has one in
// the 3D view; in the 2D view it follows the rules of the original game.
export default class Flight {

  // Radians per frame.
  static readonly MAX_TURN = 0.005;
  static readonly TURN_CHANGE = 0.00012;
  // On the way back to the 2D view.
  static readonly LEVEL_TURN = 0.04;
  static readonly CLIMB = 1;
  static readonly LEVEL_CLIMB = 4;
  // Coming from the 2D view, first straight on.
  static readonly STRAIGHT_FRAMES = 45;

  turn = 0;
  // From 0 to 1: how much it leans and pitches like a real aircraft.
  freedom = 0;
  private wantedTurn = 0;
  private wanderFrames = Flight.STRAIGHT_FRAMES;

  // Heading 0 flies to the left (-x), PI to the right: the two directions of
  // the 2D game. It is also the rotation of the model around the vertical axis.
  constructor(public x: number, public y: number, public z: number, public heading: number, public speed: number, public wantedY: number) { }

  // Enters the arena from any side, on a course that passes the turret.
  static enter(speed: number, y: number, minPass: number, maxPass: number): Flight {
    const from = random(0, 2 * Math.PI);
    const x = Math.cos(from) * SKY_RADIUS;
    const z = Math.sin(from) * SKY_RADIUS;
    const pass = random(minPass, maxPass) * (Math.random() < 0.5 ? -1 : 1);
    // From here to the point beside the turret.
    const dx = -Math.sin(from) * pass - x;
    const dz = Math.cos(from) * pass - z;
    const flight = new Flight(CENTER_X + x, y, z, Math.atan2(dz, -dx), speed, y);
    flight.freedom = 1;
    return flight;
  }

  get forward(): { x: number, z: number } {
    return { x: -Math.cos(this.heading), z: Math.sin(this.heading) };
  }

  // Distance to the turret, seen from above.
  get radius(): number {
    return Math.hypot(this.x - CENTER_X, this.z);
  }

  get isLeaving(): boolean {
    const { x, z } = this.forward;
    return (this.x - CENTER_X) * x + this.z * z > 0;
  }

  get hasLeft(): boolean {
    return this.radius > SKY_RADIUS && this.isLeaving;
  }

  get bank(): number {
    return this.freedom * clamp(this.turn / Flight.MAX_TURN, -1.6, 1.6) * 0.4;
  }

  step = (): void => {
    if (--this.wanderFrames <= 0) {
      this.wanderFrames = random(50, 130);
      this.wantedTurn = random(-Flight.MAX_TURN, Flight.MAX_TURN);
    }
    this.turn += clamp(this.wantedTurn - this.turn, -Flight.TURN_CHANGE, Flight.TURN_CHANGE);
    this.freedom = Math.min(1, this.freedom + 0.02);
    this.move(Flight.CLIMB);
  }

  // Turns to the nearest direction of the 2D game. Returns true when there.
  level = (y: number): boolean => {
    this.wantedY = y;
    // Outside the picture there is only one sensible way to go: inside.
    const isOutside = Math.abs(this.x - CENTER_X) > CENTER_X;
    const toLeft = isOutside ? this.x > CENTER_X : Math.cos(this.heading) >= 0;
    const rest = wrapAngle((toLeft ? 0 : Math.PI) - this.heading);
    this.turn = clamp(rest, -Flight.LEVEL_TURN, Flight.LEVEL_TURN);
    this.freedom = Math.max(0, this.freedom - 0.04);
    const isLevel = Math.abs(this.x - CENTER_X) < CENTER_X + 60 && Math.abs(rest) <= Flight.LEVEL_TURN && Math.abs(this.y - y) <= Flight.LEVEL_CLIMB && this.freedom === 0;
    this.move(Flight.LEVEL_CLIMB);
    if (isLevel) {
      this.heading = toLeft ? 0 : Math.PI;
      this.y = y;
    }
    return isLevel;
  }

  private move(climb: number): void {
    this.heading = wrapAngle(this.heading + this.turn);
    const { x, z } = this.forward;
    this.x += x * this.speed;
    this.z += z * this.speed;
    this.y += clamp(this.wantedY - this.y, -climb, climb);
  }

  // Where it will be after some frames, if it keeps turning like this.
  at = (frames: number, offset = 0): Point3 => {
    const heading = this.heading + this.turn * frames;
    const middle = this.heading + this.turn * frames / 2;
    const distance = this.speed * frames;
    return {
      x: this.x - Math.cos(middle) * distance - Math.cos(heading) * offset,
      y: this.y,
      z: this.z + Math.sin(middle) * distance + Math.sin(heading) * offset,
    };
  }

}
