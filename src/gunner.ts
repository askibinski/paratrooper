import Barrel from "./barrel";
import Bullet from "./bullet";
import Canvas from "./canvas";
import type { Point3 } from "./depth";
import { Direction, directionTo, flatDirection, slerp } from "./direction";
import FlightController from "./flight-controller";
import GameState from "./game-state";
import { pointAtDepth, project } from "./render/view-projection";
import Sight from "./sight";
import { listTargets, Target } from "./targets";
import TrooperController from "./trooper-controller";
import { contains, isTyping } from "./utils";
import ViewMode, { View } from "./view-mode";

interface Lead {
  target: Target;
  // Where a shot fired now would meet the target.
  point: Point3;
  // The same, on the screen.
  x: number;
  y: number;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

// The player behind the gun: aims with a crosshair and fires into the depth.
export default class Gunner {

  // Movement of the crosshair with the arrow keys, in pixels per frame.
  static readonly KEY_SPEED = 12;
  // Depth of the aim when there is no target nearby.
  static readonly DEFAULT_DEPTH = -850;
  // How close to the crosshair (in pixels) a target must be to set the depth,
  // and how much closer another one must be to take over.
  static readonly LOCK_RADIUS = 250;
  static readonly LOCK_ADVANTAGE = 40;
  // The lead marker is what you aim at, so it counts more than the target itself.
  static readonly MARKER_ADVANTAGE = 60;
  // The barrel follows the crosshair by this part of the difference per frame.
  static readonly FOLLOW = 0.45;

  crosshair = { x: 800, y: 400 };
  lead: Lead | null = null;
  // Fire is held down.
  isFiring = false;
  // The crosshair points lower than the barrel can go.
  isTooLow = false;
  private direction: Direction = flatDirection(0);
  // Without moving the crosshair, the 2D view gets its gun back as it was.
  private hasAimed = false;
  private readonly keys = new Set<string>();

  constructor(
    readonly canvas: Canvas,
    readonly view: ViewMode,
    readonly state: GameState,
    readonly barrel: Barrel,
    readonly flightController: FlightController,
    readonly trooperController: TrooperController,
    readonly sight: Sight,
  ) {
    view.onSwitch = this.switchView;
    window.addEventListener('keydown', this.handleKey);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.release);
    this.canvas.element.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', () => (this.isFiring = false));
    window.addEventListener('pointercancel', () => (this.isFiring = false));
  }

  private get pivot(): Point3 {
    const { pivotX, pivotY } = this.barrel.turret;
    return { x: pivotX, y: pivotY, z: 0 };
  }

  private release = (): void => {
    this.keys.clear();
    this.isFiring = false;
  }

  handleKey = (e: KeyboardEvent): void => {
    if (isTyping() || !this.view.isGunner || this.state.paused) return;
    if (e.code in ARROWS) {
      e.preventDefault();
      this.keys.add(e.code);
    }
    else if (e.code === 'Space') {
      e.preventDefault();
      // The key that starts the game shouldn't fire.
      if (!e.repeat && this.state.phase !== 'title') this.isFiring = true;
    }
  }

  handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'Space') this.isFiring = false;
  }

  handlePointerDown = (e: PointerEvent): void => {
    if (!this.view.isGunner || this.state.paused || this.state.phase === 'title') return;
    e.preventDefault();
    this.pointAt(e);
    this.isFiring = true;
  }

  handlePointerMove = (e: PointerEvent): void => {
    if (!this.view.isGunner || this.state.paused) return;
    this.pointAt(e);
  }

  private pointAt(e: PointerEvent): void {
    const rect = this.canvas.element.getBoundingClientRect();
    this.moveCrosshair((e.clientX - rect.left) / rect.width * this.canvas.width, (e.clientY - rect.top) / rect.height * this.canvas.height);
  }

  moveCrosshair = (x: number, y: number): void => {
    this.crosshair.x = Math.min(this.canvas.width, Math.max(0, x));
    this.crosshair.y = Math.min(this.canvas.groundY, Math.max(0, y));
    this.hasAimed = true;
  }

  switchView = (target: View): void => {
    this.release();
    if (target === 'flat' || this.view.t > 0) return;

    // Keep aiming at the same part of the sky: the point where the 2D shot
    // would leave the playfield, but as far away as the aircraft.
    const angle = this.barrel.position * Math.PI;
    const { x, y, z } = flatDirection(angle);
    const length = Math.min(653 / Math.max(1e-9, y), 700 / Math.max(1e-9, Math.abs(x)));
    const point = { x: this.pivot.x + x * length, y: this.pivot.y - y * length, z: z + Gunner.DEFAULT_DEPTH };
    this.direction = directionTo(this.pivot, point);
    this.crosshair = project(1, point);
    this.hasAimed = false;
    this.lead = null;
    this.sight.announce();
    this.predictFlatShots();
  }

  // Shots fired in the 2D view have no depth of their own: they hit at every
  // depth. In 3D that would look like a miss, so each of them gets a course
  // towards what it is going to hit. The 2D rule still decides.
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
      const distance = 653 / Math.max(0.2, dy);
      bullet.setCourse({ x: this.pivot.x + dx * distance, y: this.pivot.y - dy * distance, z: Gunner.DEFAULT_DEPTH });
    });
  }

  // Every frame of the game, before the barrel.
  run = (): void => {
    if (this.view.isGunner) {
      this.keys.forEach((key) => {
        const [x, y] = ARROWS[key];
        this.moveCrosshair(this.crosshair.x + x * Gunner.KEY_SPEED, this.crosshair.y + y * Gunner.KEY_SPEED);
      });
      this.aim();
      // The 2D view gets the same direction, projected on its plane.
      if (this.hasAimed) this.barrel.position = Math.atan2(this.direction.x, this.direction.y) / Math.PI;
      this.barrel.rotateDirection = 0;
    }
    this.turnBarrel();
    if (this.view.isGunner && this.isFiring) this.barrel.fire();
  }

  // The gun has one direction for the 2D view and one for the gunner view, and
  // turns from one to the other along with the camera.
  turnBarrel = (): void => {
    if (this.view.isFlat) return;
    this.barrel.direction = slerp(flatDirection(this.barrel.position * Math.PI), this.direction, this.view.s);
  }

  drawSight = (): void => this.sight.draw(this);

  private aim(): void {
    this.lead = this.findLead();
    const depth = this.lead?.point.z ?? Gunner.DEFAULT_DEPTH;
    const point = pointAtDepth(1, this.crosshair.x, this.crosshair.y, depth);
    this.isTooLow = point.y > this.pivot.y;
    this.direction = slerp(this.direction, directionTo(this.pivot, point), Gunner.FOLLOW);
  }

  // Where to shoot to hit a moving target.
  leadFor = (target: Target): Lead => {
    let frames = 0;
    for (let i = 0; i < 8; i++) {
      // A shot moves before its target does, hence one frame less.
      const { x, y, z } = target.at(Math.max(0, frames - 1));
      frames = Math.hypot(x - this.pivot.x, y - this.pivot.y, z) / Bullet.SPATIAL_SPEED;
    }
    const point = target.at(Math.max(0, frames - 1));
    return { target, point, ...project(1, point) };
  }

  // A crosshair is only a line of sight. The depth on that line comes from the
  // target the player is most likely aiming at.
  private findLead(): Lead | null {
    const { x, y } = this.crosshair;
    let best: Lead | null = null;
    let bestDistance = Gunner.LOCK_RADIUS;
    listTargets(this.flightController, this.trooperController).forEach((target) => {
      const lead = this.leadFor(target);
      if (lead.point.y > this.pivot.y) return;
      const now = project(1, target.at(0));
      const current = this.lead?.target;
      const isCurrent = current?.key === target.key && current.part === target.part;
      const distance = Math.min(Math.hypot(lead.x - x, lead.y - y), Math.hypot(now.x - x, now.y - y) + Gunner.MARKER_ADVANTAGE)
        - (isCurrent ? Gunner.LOCK_ADVANTAGE : 0);
      if (distance < bestDistance) {
        best = lead;
        bestDistance = distance;
      }
    });
    return best;
  }

}
