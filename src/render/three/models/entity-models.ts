import { BufferGeometry, Mesh } from "three";
import Canvas from "../../../canvas";
import Barrel from "../../../barrel";
import Bomb from "../../../bomb";
import Bullet from "../../../bullet";
import Jet, { JET_COLORS, JET_SPRITE } from "../../../jet";
import Paratrooper from "../../../paratrooper";
import { box, disc, dome, merge, plate, sculpt, sphere, stroke, tube } from "../geometry";
import { toWorldX, toWorldY } from "../world";
import { Model, ModelContext } from "./model";

// Geometries are made once, when the first model needs them.
const lazy = <A extends unknown[], T>(create: (...args: A) => T): ((...args: A) => T) => {
  let value: T | undefined;
  return (...args) => (value ??= create(...args));
};

const bulletGeometry = lazy(() => box(Canvas.WHITE, -Bullet.SIZE / 2, -Bullet.SIZE / 2, Bullet.SIZE, Bullet.SIZE, Bullet.SIZE));

export class BulletModel extends Model<Bullet> {

  private drawn = { x: 0, y: 0 };

  constructor(context: ModelContext) {
    super(context);
    this.add(bulletGeometry());
  }

  sync(bullet: Bullet): void {
    this.root.position.set(toWorldX(bullet.x), toWorldY(bullet.y), 0);
    this.drawn = { x: bullet.x, y: bullet.y };
  }

  // Gets its course at the start of the camera move.
  look(bullet: Bullet): void {
    const depth = bullet.courseDepth(this.drawn.x, this.drawn.y);
    if (depth !== null) this.root.position.z = depth;
  }

}

const barrelGeometry = lazy((twh: number) => {
  const width = Math.round(twh / 3);
  return tube(Canvas.BLUE, -width / 2, -twh, width, twh);
});

// Turns around the origin, the pivot of the turret.
export class BarrelModel extends Model<Barrel> {

  sync(barrel: Barrel): void {
    const { turret } = barrel;
    if (this.meshes.length === 0) this.add(barrelGeometry(turret.twh));
    this.root.position.set(toWorldX(turret.pivotX), toWorldY(turret.pivotY), 0);
  }

  look(barrel: Barrel): void {
    const { view, direction } = barrel;
    if (view.isFlat) {
      this.root.rotation.set(0, 0, -barrel.position * Math.PI);
      this.root.scale.y = 1;
      return;
    }
    // First tilt away from the 2D plane, then turn in it.
    this.root.rotation.set(-Math.asin(Math.min(1, Math.max(-1, -direction.z))), 0, -Math.atan2(direction.x, direction.y), 'ZXY');
    // Longer in the gunner view, so you can see where it points.
    this.root.scale.y = 1 + view.s;
  }

}

const PIXEL = Jet.PIXEL_SIZE;
// Rows of the sprite.
const FUSELAGE_TOP = 4;
const WING_ROW = 7;
const TAIL_ROW = 9;
const pixels = (count: number): number => count * PIXEL;
const rowY = (row: number): number => row * PIXEL - Jet.HEIGHT / 2;

// Half of the width of the fuselage around a sprite pixel: round in cross
// section, with a sharp nose and a narrower tail.
const fuselageWidth = (row: number, col: number): number => {
  const height = (row - (WING_ROW - 0.4)) / 3.2;
  const round = Math.sqrt(Math.max(0.12, 1 - height * height));
  const taper = Math.min(1, 0.3 + (col - 1) * 0.09, 1 - (col - 17) * 0.05);
  return 15 * round * taper;
};

// The sprite again, but every pixel is as deep as the aircraft is wide there.
// Its silhouette is the sprite; the wings are the stripe, seen from the side.
const jetGeometry = lazy(() => {
  const boxes: BufferGeometry[] = [];
  JET_SPRITE.forEach((row, rowIndex) => {
    for (let col = 0; col < row.length; col++) {
      const color = JET_COLORS[row[col]];
      if (!color) continue;
      const isFuselage = rowIndex >= FUSELAGE_TOP && col < 25;
      const isFlame = color === Canvas.PINK && col > 24;
      const depth = isFuselage ? 2 * fuselageWidth(rowIndex, col) : isFlame ? 10 : 6;
      boxes.push(box(color, pixels(col), rowY(rowIndex), PIXEL, PIXEL, depth));
    }
  });
  const wingY = rowY(WING_ROW) + PIXEL / 2;
  const tailY = rowY(TAIL_ROW) + PIXEL / 2;
  [-1, 1].forEach((side) => {
    boxes.push(plate(Canvas.PINK, [[pixels(13), 0], [pixels(20), 0], [pixels(20), side * 66], [pixels(17.5), side * 66]], wingY, PIXEL));
    boxes.push(plate(Canvas.BLUE, [[pixels(19), 0], [pixels(24), 0], [pixels(24), side * 34], [pixels(22), side * 34]], tailY, PIXEL));
  });
  return merge(...boxes);
});

// The dark skin between the outlines. In the 2D view the jet is transparent
// there, so then it isn't shown (against the black sky, nobody can tell).
const jetSkinGeometry = lazy(() => {
  const boxes: BufferGeometry[] = [];
  JET_SPRITE.forEach((row, rowIndex) => {
    const first = row.search(/[^.]/);
    const last = Math.max(...['C', 'W'].map((color) => row.lastIndexOf(color)));
    for (let col = first + 1; col < last; col++) {
      if (row[col] !== '.') continue;
      const depth = rowIndex >= FUSELAGE_TOP ? 2 * fuselageWidth(rowIndex, col) - 1 : 5;
      boxes.push(box(Canvas.BLACK, pixels(col), rowY(rowIndex), PIXEL, PIXEL, depth));
    }
  });
  return merge(...boxes);
});

export class JetModel extends Model<Jet> {

  private readonly skin: Mesh;

  constructor(context: ModelContext) {
    super(context);
    this.skin = this.add(jetSkinGeometry());
    this.add(jetGeometry());
  }

  sync(jet: Jet): void {
    const heading = jet.flight?.heading ?? (jet.direction === 1 ? 0 : Math.PI);
    this.root.position.set(toWorldX(jet.x), toWorldY(jet.y), jet.flight ? jet.flight.forward.z * Jet.LENGTH / 2 : 0);
    this.root.rotation.set((jet.flight?.bank ?? 0) * 1.5, heading, 0, 'YXZ');
  }

  look(): void {
    this.skin.visible = this.context.view.s > 0;
  }

}

const bombGeometry = lazy(() => sphere(Canvas.WHITE, Bomb.RADIUS));
// The fuse sticks out a little at the front and the back.
const fuseGeometry = (color: string) => lazy(() => disc(color, Bomb.RADIUS / 2, 2 * Bomb.RADIUS + 2));
const fuseOn = fuseGeometry(Canvas.PINK);
const fuseOff = fuseGeometry(Canvas.BLUE);

export class BombModel extends Model<Bomb> {

  private readonly fuse: Mesh;

  constructor(context: ModelContext) {
    super(context);
    this.add(bombGeometry());
    this.fuse = this.add(fuseOn());
  }

  sync(bomb: Bomb): void {
    this.root.position.set(toWorldX(bomb.x), toWorldY(bomb.y), 0);
    this.fuse.geometry = bomb.frame % 20 < 10 ? fuseOn() : fuseOff();
  }

}

const trooperGeometry = lazy(() => {
  const h = Paratrooper.HEAD_SIZE;
  return merge(
    box(Canvas.WHITE, -h / 2, 0, h, h, h),
    box(Canvas.BLUE, -h / 2, h, h, 1.5 * h, h),
    // Arms.
    box(Canvas.BLUE, -h, h, h / 2, h / 2, h / 2),
    box(Canvas.BLUE, h / 2, h, h / 2, h / 2, h / 2),
    // Legs.
    box(Canvas.BLUE, -h, 2.5 * h, h / 2, 1.5 * h, h / 2),
    box(Canvas.BLUE, h / 2, 2.5 * h, h / 2, 1.5 * h, h / 2),
  );
});

const linesGeometry = lazy(() => {
  const offset = Paratrooper.CHUTE_RADIUS - Paratrooper.CHUTE_LINE_WIDTH / 2;
  const canopy = -Paratrooper.CHUTE_OFFSET;
  // Four lines, two behind the other two.
  return merge(...[-1, 1].map((side) => sculpt(
    stroke(Canvas.PINK, Paratrooper.CHUTE_LINE_WIDTH, [[-offset, canopy], [0, 2], [offset, canopy]], 3),
    1000,
    (_x, y, z) => z + side * 11 * Math.min(1, Math.max(0, (2 - y) / (2 - canopy))),
  )));
});

const chuteGeometry = lazy(() => dome(Canvas.BLUE, 0, -Paratrooper.CHUTE_OFFSET, Paratrooper.CHUTE_RADIUS));

// The origin is the top of the head.
export class TrooperModel extends Model<Paratrooper> {

  private readonly chute: Mesh[];

  constructor(context: ModelContext) {
    super(context);
    this.add(trooperGeometry());
    this.chute = [this.add(linesGeometry()), this.add(chuteGeometry())];
  }

  sync(trooper: Paratrooper): void {
    this.root.position.set(toWorldX(trooper.x), toWorldY(trooper.y), 0);
    const isOpen = trooper.state === 'falling' && trooper.chute === 'open';
    this.chute.forEach((mesh) => (mesh.visible = isOpen));
  }

  // Outside the 2D view, he faces the turret.
  look(): void {
    const { x, z } = this.root.position;
    this.root.rotation.y = this.context.view.s * Math.atan2(-x, -z);
  }

}
