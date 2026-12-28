import { BufferGeometry, Mesh } from "three";
import Canvas from "../../../canvas";
import Barrel from "../../../barrel";
import Bomb from "../../../bomb";
import Bullet from "../../../bullet";
import Jet, { JET_COLORS, JET_SPRITE } from "../../../jet";
import Paratrooper from "../../../paratrooper";
import { box, disc, dome, merge, sphere, stroke, tube } from "../geometry";
import { toWorldX, toWorldY } from "../world";
import { Model, ModelContext } from "./model";

// Geometries are made once, when the first model needs them.
const lazy = <A extends unknown[], T>(create: (...args: A) => T): ((...args: A) => T) => {
  let value: T | undefined;
  return (...args) => (value ??= create(...args));
};

const bulletGeometry = lazy(() => box(Canvas.WHITE, -Bullet.SIZE / 2, -Bullet.SIZE / 2, Bullet.SIZE, Bullet.SIZE, Bullet.SIZE));

export class BulletModel extends Model<Bullet> {

  constructor(context: ModelContext) {
    super(context);
    this.add(bulletGeometry());
  }

  sync(bullet: Bullet): void {
    this.root.position.set(toWorldX(bullet.x), toWorldY(bullet.y), 0);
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

// The sprite, with a cube for every pixel (merged per run of one color).
const jetGeometry = lazy(() => {
  const size = Jet.PIXEL_SIZE;
  const boxes: BufferGeometry[] = [];
  JET_SPRITE.forEach((row, rowIndex) => {
    for (let col = 0; col < row.length; col++) {
      const color = JET_COLORS[row[col]];
      if (!color) continue;
      const start = col;
      while (row[col + 1] === row[start]) col++;
      boxes.push(box(color, start * size, rowIndex * size - Jet.HEIGHT / 2, (col - start + 1) * size, size, 20));
    }
  });
  return merge(...boxes);
});

export class JetModel extends Model<Jet> {

  constructor(context: ModelContext) {
    super(context);
    this.add(jetGeometry());
  }

  sync(jet: Jet): void {
    this.root.position.set(toWorldX(jet.x), toWorldY(jet.y), 0);
    // Jets from the left are mirrored.
    this.root.scale.x = jet.direction;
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
  return stroke(Canvas.PINK, Paratrooper.CHUTE_LINE_WIDTH, [[-offset, canopy], [0, 2], [offset, canopy]], Paratrooper.CHUTE_LINE_WIDTH);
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

}
