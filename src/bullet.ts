import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import Bomb from "./bomb";
import Heli from "./heli";
import Jet from "./jet";
import Paratrooper from "./paratrooper";
import { Point3, segmentHits } from "./depth";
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
// A shot keeps the rule it was fired with, also when the view changes.
export type ShotRule = 'flat' | 'spatial';

export default class Bullet {

  static readonly SIZE = 10;
  static readonly SPEED = 10;
  static readonly SPATIAL_SPEED = 30;
  // Aiming in space is harder, so the shot is thicker than it looks.
  static readonly SPATIAL_MARGIN = 14;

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

  private updateDepth(): void {
    if (this.slope === null) return;
    this.z = this.slope * Math.hypot(this.x - this.turret.pivotX, this.y - this.turret.pivotY);
  }

  run = (): void => {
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
  private touches(bounds: Bounds, z: number, halfDepth: number): boolean {
    return this.rule === 'flat'
      ? contains(bounds, this.x, this.y, Bullet.SIZE / 2)
      : segmentHits(this.previous, this, bounds, z, halfDepth, Bullet.SPATIAL_MARGIN);
  }

  // A bullet can only hit one thing.
  checkHits = (): void => {
    this.isGone = this.hitBomb() || this.hitJet() || this.hitHeli() || this.hitTrooper();
  }

  hitBomb = (): boolean => {
    const bomb = this.flightController.bombs.find((b) => !b.isGone && this.touches(b.bounds(), b.z, Bomb.HALF_DEPTH));
    if (!bomb) return false;

    bomb.isGone = true;
    this.effects.explode(bomb.x, bomb.y, { count: 20, speed: 5, size: 6, life: 40, z: bomb.z });
    this.effects.popup(bomb.x, bomb.y, `+${Bullet.POINTS_BOMB}`, bomb.z);
    this.sound.explosion();
    this.score.add(Bullet.POINTS_BOMB);
    return true;
  }

  hitJet = (): boolean => {
    const jet = this.flightController.jets.find((j) => !j.isGone && this.touches(j.bounds(), j.z, Jet.HALF_DEPTH));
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
    const heli = this.flightController.helis.find((h) => !h.isExploding && this.touches(h.bounds(), h.z, Heli.HALF_DEPTH));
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

      if (this.touches(trooper.bodyBounds(), trooper.z, Paratrooper.HALF_DEPTH)) {
        this.trooperController.kill(trooper);
        return true;
      }

      // A chute hit doesn't actually give you points. But the inevitable
      // death of the trooper will.
      if (trooper.hasOpenChute && this.touches(trooper.chuteBounds(), trooper.z, Paratrooper.CHUTE_HALF_DEPTH)) {
        trooper.chute = 'shot';
        this.sound.chuteHit();
        return true;
      }
    }
    return false;
  }

  private leftTheSky(): boolean {
    return Math.abs(this.x - this.canvas.centerX) > 900 || this.y > this.canvas.groundY || this.y < this.canvas.groundY - 1300 || this.z < -1400;
  }

  // Check if the bullet went off canvas.
  wentOffCanvas = (): boolean => {
    return this.y < 0 || this.y > this.canvas.height || this.x < 0 || this.x > this.canvas.width;
  }

}
