import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import { Capsule, Point3, segmentDistance } from "./arena";
import type ViewMode from "./view-mode";
import { Direction, flatDirection } from "./direction";
import Turret from "./turret";
import FlightController from "./flight-controller";
import TrooperController from "./trooper-controller";
import Score from "./score";
import Effects from "./effects";
import Sound from "./sound";
import { Bounds, contains } from "./utils";

// flat: fired in the 2D view, moves in the plane and hits at every depth.
// spatial: fired by the gunner, one straight line in space.
// A shot in the air takes over the rule of the other view when the game goes on there.
export type ShotRule = 'flat' | 'spatial';

export default class Bullet {

  static readonly SIZE = 10;
  static readonly SPEED = 10;
  static readonly SPATIAL_SPEED = 30;
  // Aiming in space is harder, so the shot is thicker than it looks.
  static readonly SPATIAL_MARGIN = 10;
  static readonly SPATIAL_RANGE = 1700;

  static readonly POINTS_HELI = 10;
  static readonly POINTS_JET = 10;
  static readonly POINTS_BOMB = 30;

  // The center of the bullet.
  x: number;
  y: number;
  // Angle in radians, 0 is straight up.
  angle = 0;
  z = 0;
  rule: ShotRule = 'flat';
  // Of a spatial shot.
  direction: Direction = flatDirection(0);
  isGone = false;
  // Depth per pixel travelled, for a flat shot seen in 3D.
  private slope: number | null = null;
  // Where a spatial shot was in the previous frame.
  private previous: Point3 = { x: 0, y: 0, z: 0 };

  constructor(
    readonly canvas: Canvas,
    readonly turret: Turret,
    readonly flightController: FlightController,
    readonly trooperController: TrooperController,
    readonly score: Score,
    readonly effects: Effects,
    readonly sound: Sound,
    readonly renderer: GameRenderer,
    readonly view: ViewMode,
  ) {
    this.x = turret.pivotX;
    this.y = turret.pivotY;
    // Every time we shoot, the score is subtracted by one.
    this.score.subtract(1);
  }

  // Position as used by the barrel: in half turns, 0 is straight up.
  aim = (position: number): void => {
    this.angle = position * Math.PI;
  }

  aimSpatial = (direction: Direction): void => {
    this.rule = 'spatial';
    this.direction = direction;
  }

  // A flat shot that never appeared in 3D before.
  get needsCourse(): boolean {
    return this.rule === 'flat' && this.slope === null;
  }

  // Only for the eye: a flat shot goes to the depth of this point.
  setCourse = (point: Point3): void => {
    this.slope = point.z / Math.hypot(point.x - this.turret.pivotX, point.y - this.turret.pivotY);
    this.updateDepth();
  }

  // Its depth when it is at x, y. Null: it has no course.
  courseDepth = (x: number, y: number): number | null =>
    (this.slope === null ? null : this.slope * Math.hypot(x - this.turret.pivotX, y - this.turret.pivotY));

  private updateDepth(): void {
    this.z = this.courseDepth(this.x, this.y) ?? this.z;
  }

  // Continue with the rule of the view it is now seen in.
  private adoptRule(): void {
    if (this.rule === 'flat' && this.view.isGunner) {
      const flat = flatDirection(this.angle);
      const slope = this.slope ?? 0;
      const length = Math.hypot(1, slope);
      this.slope = null;
      this.aimSpatial({ x: flat.x / length, y: flat.y / length, z: slope / length });
    }
    else if (this.rule === 'spatial' && this.view.isFlat) {
      this.rule = 'flat';
      this.angle = Math.atan2(this.direction.x, this.direction.y);
      this.slope = null;
    }
  }

  run = (): void => {
    this.adoptRule();
    this.renderer.bullet(this);

    if (this.rule === 'spatial') {
      const { direction: d } = this;
      this.previous = { x: this.x, y: this.y, z: this.z };
      this.x += Bullet.SPATIAL_SPEED * d.x;
      this.y -= Bullet.SPATIAL_SPEED * d.y;
      this.z += Bullet.SPATIAL_SPEED * d.z;
      this.isGone = this.leftTheSky();
      // The last part of the way counts as well.
      if (!this.isGone) this.checkHits();
      return;
    }

    // Yay for maths!
    this.x += Bullet.SPEED * Math.sin(this.angle);
    this.y -= Bullet.SPEED * Math.cos(this.angle);
    this.updateDepth();

    if (this.wentOffCanvas()) {
      this.isGone = true;
      return;
    }

    this.checkHits();
  }

  // The only place where both rules differ.
  private touches(bounds: Bounds, { a, b, radius }: Capsule): boolean {
    return this.rule === 'flat'
      ? contains(bounds, this.x, this.y, Bullet.SIZE / 2)
      : segmentDistance(this.previous, this, a, b) <= radius + Bullet.SPATIAL_MARGIN;
  }

  // A bullet can only hit one thing.
  checkHits = (): void => {
    this.isGone = this.hitBomb() || this.hitJet() || this.hitHeli() || this.hitTrooper();
  }

  hitBomb = (): boolean => {
    const bomb = this.flightController.bombs.find((b) => !b.isGone && this.touches(b.bounds(), b.hitShape));
    if (!bomb) return false;

    bomb.isGone = true;
    this.effects.explode(bomb.x, bomb.y, { count: 20, speed: 5, size: 6, life: 40, z: bomb.z });
    this.effects.popup(bomb.x, bomb.y, `+${Bullet.POINTS_BOMB}`, bomb.z);
    this.sound.explosion();
    this.score.add(Bullet.POINTS_BOMB);
    return true;
  }

  hitJet = (): boolean => {
    const jet = this.flightController.jets.find((j) => !j.isGone && this.touches(j.bounds(), j.hitShape));
    if (!jet) return false;

    jet.isGone = true;
    const b = jet.bounds();
    const centerX = (b.left + b.right) / 2;
    const centerY = (b.top + b.bottom) / 2;
    this.effects.explode(centerX, centerY, { count: 40, speed: 8, size: 10, life: 70, z: jet.z });
    this.effects.popup(centerX, centerY + 40, `+${Bullet.POINTS_JET}`, jet.z);
    this.sound.explosion();
    this.score.add(Bullet.POINTS_JET);
    return true;
  }

  hitHeli = (): boolean => {
    const heli = this.flightController.helis.find((h) => !h.isExploding && this.touches(h.bounds(), h.hitShape));
    if (!heli) return false;

    heli.isExploding = true;
    heli.isSpatialKill = this.rule === 'spatial';
    this.effects.explode(heli.centerX, heli.startY, { count: 15, speed: 5, size: 6, life: 40, z: heli.z });
    this.effects.popup(heli.centerX, heli.startY + 50, `+${Bullet.POINTS_HELI}`, heli.z);
    this.sound.explosion();
    this.score.add(Bullet.POINTS_HELI);
    return true;
  }

  hitTrooper = (): boolean => {
    for (const trooper of this.trooperController.troopers) {
      // Once they storm the turret, it's too late.
      if (trooper.isGone || trooper.state === 'assault') continue;

      if (this.touches(trooper.bodyBounds(), trooper.bodyShape)) {
        this.trooperController.kill(trooper);
        return true;
      }

      // A chute hit doesn't actually give you points. But the inevitable
      // death of the trooper will.
      if (trooper.hasOpenChute && this.touches(trooper.chuteBounds(), trooper.chuteShape)) {
        trooper.chute = 'shot';
        this.sound.chuteHit();
        return true;
      }
    }
    return false;
  }

  private leftTheSky(): boolean {
    return this.y > this.canvas.groundY || Math.hypot(this.x - this.turret.pivotX, this.y - this.turret.pivotY, this.z) > Bullet.SPATIAL_RANGE;
  }

  // Check if the bullet went off canvas.
  wentOffCanvas = (): boolean => {
    return this.y < 0 || this.y > this.canvas.height || this.x < 0 || this.x > this.canvas.width;
  }

}
