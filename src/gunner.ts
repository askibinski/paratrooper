import Canvas from "./canvas";
import ViewMode, { View } from "./view-mode";
import GameState from "./game-state";
import Barrel from "./barrel";
import Bullet from "./bullet";
import FlightController from "./flight-controller";
import TrooperController from "./trooper-controller";
import type Sight from "./sight";
import type Radar from "./radar";
import { clamp, Point3 } from "./arena";
import { angleBetween, Direction, directionTo, flatDirection, gunDirection, slerp } from "./direction";
import { listTargets, Target } from "./targets";
import { contains, isTyping } from "./utils";

interface Lead {
  target: Target;
  // Where a shot fired now would meet the target.
  point: Point3;
  direction: Direction;
  // Between the gun and that direction.
  angle: number;
}

type Turn = 'left' | 'right' | 'up' | 'down';

const KEYS: Record<string, Turn> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

const DEGREE = Math.PI / 180;

// The player behind the gun: turns it around with the keys, looks where it
// points and fires into the depth.
export default class Gunner {

  // Radians per frame. A tap turns a little, holding the key goes faster.
  static readonly TURN_SPEED = 2.1 * DEGREE;
  static readonly LIFT_SPEED = 1.1 * DEGREE;
  static readonly START_SPEED = 0.2 * DEGREE;
  static readonly TURN_ACCELERATION = 0.075 * DEGREE;
  static readonly LIFT_ACCELERATION = 0.05 * DEGREE;
  static readonly MAX_ELEVATION = 86 * DEGREE;
  // When coming from the 2D view.
  static readonly START_ELEVATION = 24 * DEGREE;
  // Targets this close to the aim can be the one the player aims at.
  static readonly MARK_ANGLE = 16 * DEGREE;
  // That stays the same one, unless another is this much closer.
  static readonly MARK_ADVANTAGE = 2 * DEGREE;
  // Keys are less precise than a mouse: this close to the right direction is a hit.
  static readonly ASSIST_ANGLE = 2.4 * DEGREE;
  static readonly DEFAULT_DISTANCE = 800;

  lead: Lead | null = null;
  // Fire is held down.
  isFiring = false;
  private turnSpeed = 0;
  private liftSpeed = 0;
  // Without turning the gun, the 2D view gets its gun back as it was.
  private hasAimed = false;
  private readonly held = new Set<Turn>();

  constructor(
    readonly canvas: Canvas,
    readonly view: ViewMode,
    readonly state: GameState,
    readonly barrel: Barrel,
    readonly flightController: FlightController,
    readonly trooperController: TrooperController,
    readonly sight: Sight,
    readonly radar: Radar,
  ) {
    view.onSwitch = this.switchView;
    window.addEventListener('keydown', this.handleKey);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.release);
    this.canvas.element.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.release);
    window.addEventListener('pointercancel', this.release);
  }

  get pivot(): Point3 {
    const { pivotX, pivotY } = this.barrel.turret;
    return { x: pivotX, y: pivotY, z: 0 };
  }

  get direction(): Direction {
    return gunDirection(this.view.heading, this.view.elevation);
  }

  // What the gun points at, at the distance of the target.
  get aimPoint(): Point3 {
    const { pivot, direction: d } = this;
    const { x, y, z } = this.lead?.point ?? { ...pivot, z: Gunner.DEFAULT_DISTANCE };
    const distance = Math.hypot(x - pivot.x, y - pivot.y, z);
    return { x: pivot.x + d.x * distance, y: pivot.y - d.y * distance, z: d.z * distance };
  }

  get isOnTarget(): boolean {
    return !!this.lead && this.lead.angle < Gunner.ASSIST_ANGLE;
  }

  private release = (): void => {
    this.held.clear();
    this.isFiring = false;
  }

  handleKey = (e: KeyboardEvent): void => {
    if (isTyping() || !this.view.isGunner || this.state.paused) return;
    if (e.code in KEYS) {
      e.preventDefault();
      this.held.add(KEYS[e.code]);
    }
    else if (e.code === 'Space') {
      e.preventDefault();
      // The key that starts the game shouldn't fire.
      if (!e.repeat && this.state.phase !== 'title') this.isFiring = true;
    }
  }

  handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code in KEYS) this.held.delete(KEYS[e.code]);
    if (e.code === 'Space') this.isFiring = false;
  }

  // Touch: hold the sides to turn, the top or bottom to aim higher or lower,
  // the middle to shoot.
  handlePointerDown = (e: PointerEvent): void => {
    if (!this.view.isGunner || this.state.paused || this.state.phase === 'title') return;
    e.preventDefault();
    const rect = this.canvas.element.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    if (x < 1 / 3) this.held.add('left');
    else if (x > 2 / 3) this.held.add('right');
    else if (y < 1 / 3) this.held.add('up');
    else if (y > 2 / 3) this.held.add('down');
    else this.isFiring = true;
  }

  switchView = (target: View): void => {
    this.release();
    this.turnSpeed = this.liftSpeed = 0;
    if (target === 'flat' || this.view.t > 0) return;

    this.view.heading = 0;
    this.view.elevation = Gunner.START_ELEVATION;
    this.hasAimed = false;
    this.lead = null;
    this.sight.announce();
    this.predictFlatShots();
  }

  // Shots fired in the 2D view have no depth of their own: they hit at every
  // depth. In 3D that would look like a miss, so each of them gets a course
  // towards what it is going to hit.
  private predictFlatShots(): void {
    const targets = listTargets(this.flightController, this.trooperController);
    this.barrel.bullets.filter((bullet) => bullet.needsCourse).forEach((bullet) => {
      const { x: dx, y: dy } = flatDirection(bullet.angle);
      for (let n = 1; n < 150; n++) {
        const x = bullet.x + dx * Bullet.SPEED * n;
        const y = bullet.y - dy * Bullet.SPEED * n;
        const hit = targets.find((target) => {
          const now = target.at(0);
          const then = target.at(n - 1);
          return contains(target.bounds, x - (then.x - now.x), y - (then.y - now.y), Bullet.SIZE / 2);
        });
        if (hit) {
          bullet.setCourse({ x, y, z: hit.at(n - 1).z });
          return;
        }
      }
      bullet.setCourse({ x: this.pivot.x + dx, y: this.pivot.y - dy, z: 0 });
    });
  }

  // Every frame of the game, before the barrel.
  run = (): void => {
    this.view.follow();
    if (this.view.isGunner && this.view.overview === 0) {
      this.steer();
      this.lead = this.findLead();
      // The 2D view gets the same direction, projected on its plane.
      if (this.hasAimed) this.barrel.position = Math.atan2(this.direction.x, this.direction.y) / Math.PI;
      this.barrel.rotateDirection = 0;
    }
    else this.lead = null;
    this.turnBarrel();
    if (this.view.isGunner && this.isFiring) {
      this.barrel.fire(this.isOnTarget && this.lead ? this.lead.direction : this.direction);
    }
  }

  private steer(): void {
    const axis = (minus: Turn, plus: Turn): number => Number(this.held.has(plus)) - Number(this.held.has(minus));
    const faster = (speed: number, direction: number, acceleration: number, max: number): number => {
      // Stops at once, so you can aim.
      if (direction === 0) return 0;
      const from = speed * direction > 0 ? Math.abs(speed) : Gunner.START_SPEED;
      return direction * Math.min(max, from + acceleration);
    };
    this.turnSpeed = faster(this.turnSpeed, axis('left', 'right'), Gunner.TURN_ACCELERATION, Gunner.TURN_SPEED);
    this.liftSpeed = faster(this.liftSpeed, axis('down', 'up'), Gunner.LIFT_ACCELERATION, Gunner.LIFT_SPEED);
    if (this.turnSpeed === 0 && this.liftSpeed === 0) return;
    this.hasAimed = true;
    this.view.heading += this.turnSpeed;
    // Like in the 2D view, the gun can't point below the horizon.
    this.view.elevation = clamp(this.view.elevation + this.liftSpeed, 0, Gunner.MAX_ELEVATION);
  }

  // The gun has one direction for the 2D view and one for the gunner view, and
  // turns from one to the other along with the camera.
  turnBarrel = (): void => {
    if (this.view.isFlat) return;
    this.barrel.direction = slerp(flatDirection(this.barrel.position * Math.PI), this.direction, this.view.s);
  }

  drawInstruments = (): void => {
    this.sight.draw(this);
    this.radar.draw(this.barrel.turret);
  }

  // Where to shoot to hit a moving target.
  leadFor = (target: Target): Lead => {
    const { pivot } = this;
    let frames = 0;
    for (let i = 0; i < 8; i++) {
      // A shot moves before its target does, hence one frame less.
      const { x, y, z } = target.at(Math.max(0, frames - 1));
      frames = Math.hypot(x - pivot.x, y - pivot.y, z) / Bullet.SPATIAL_SPEED;
    }
    const point = target.at(Math.max(0, frames - 1));
    const direction = directionTo(pivot, point);
    return { target, point, direction, angle: angleBetween(this.direction, direction) };
  }

  // The target the player is most likely aiming at.
  private findLead(): Lead | null {
    let best: Lead | null = null;
    let bestAngle = Gunner.MARK_ANGLE;
    const current = this.lead?.target;
    listTargets(this.flightController, this.trooperController).forEach((target) => {
      const lead = this.leadFor(target);
      // The gun can't point that low.
      if (lead.point.y > this.pivot.y) return;
      const isCurrent = current?.key === target.key && current.part === target.part;
      const angle = lead.angle - (isCurrent ? Gunner.MARK_ADVANTAGE : 0);
      if (angle < bestAngle) {
        best = lead;
        bestAngle = angle;
      }
    });
    return best;
  }

}
