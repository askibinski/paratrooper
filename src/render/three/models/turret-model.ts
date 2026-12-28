import { BufferAttribute, BufferGeometry, Color, Mesh, Object3D } from "three";
import Canvas from "../../../canvas";
import Turret from "../../../turret";
import { HALF_SIZE } from "../../../arena";
import { box, disc, dome, merge, Point, prism, setTint } from "../geometry";
import { GROUND_BACK, GROUND_FRONT, GROUND_SIDE, GROUND_Y, toWorldX } from "../world";
import { Model, ModelContext } from "./model";

const LINE_WIDTH = 3;
const GRID_SIZE = 200;
const GRID_LINE = 2;

// The turret or what is left of it. The origin is the middle of the base, on
// the ground.
export class TurretModel extends Model<Turret> {

  private intact: Mesh[] = [];
  private rubble: Mesh | null = null;
  // Turns with the gun.
  private readonly head = new Object3D();

  sync(turret: Turret): void {
    if (!this.rubble) this.build(turret);
    this.root.position.set(toWorldX(turret.pivotX), 0, 0);
    this.intact.forEach((mesh) => (mesh.visible = !turret.isDestroyed));
    if (this.rubble) this.rubble.visible = turret.isDestroyed;
  }

  look(): void {
    this.head.rotation.y = -this.context.view.s * this.context.view.heading;
  }

  private build(turret: Turret): void {
    const size = Turret.BASE_SIZE;
    const { twh } = turret;
    const pivotY = turret.pivotY - GROUND_Y;

    const pivot = disc(Canvas.BLUE, twh / 8, twh + 6);
    pivot.translate(0, -pivotY, 0);
    this.root.add(this.head);
    this.intact = [
      this.add(box(Canvas.WHITE, -size / 2, -size, size, size, size)),
      this.add(merge(dome(Canvas.PINK, 0, pivotY, twh / 2), box(Canvas.PINK, -twh / 2, pivotY, twh, twh, twh)), this.head),
      this.add(pivot, this.head),
    ];

    const half = size / 2;
    const outline: Point[] = [[-half, 0], [-half + 30, -60], [-half + 70, -40], [0, -90], [half - 60, -30], [half - 25, -70], [half, 0]];
    this.rubble = this.add(prism(Canvas.WHITE, outline, size));
  }

}

// The ground: a black slab with the floor line on top. The front camera only
// sees the front: the line, and the black strip behind the score.
export class GroundModel extends Model<Turret> {

  constructor(context: ModelContext) {
    super(context, context.ground);
  }

  sync(): void {
    if (this.meshes.length > 0) return;
    const depth = GROUND_BACK + GROUND_FRONT;
    const z = (GROUND_FRONT - GROUND_BACK) / 2;
    // A bit behind the front of the line, or they would be equally deep.
    this.add(box(Canvas.BLACK, -GROUND_SIDE, 0, 2 * GROUND_SIDE, 2 * Canvas.HUD_HEIGHT, depth, z - 2));

    const line = box(Canvas.BLUE, -GROUND_SIDE, -LINE_WIDTH / 2, 2 * GROUND_SIDE, LINE_WIDTH, depth, z);
    this.blackenTop(line);
    this.add(line);
    this.add(this.grid(), this.root, this.context.grid);
  }

  // Edge-on in the 2D view, so its color doesn't matter there. All blue would
  // be a bit much in 3D.
  private blackenTop(geometry: BufferGeometry): void {
    const { position, color } = geometry.attributes;
    for (let i = 0; i < position.count; i += 3) {
      const isTop = [0, 1, 2].every((j) => position.getY(i + j) > 0);
      if (isTop) [0, 1, 2].forEach((j) => color.setXYZ(i + j, 0, 0, 0));
    }
  }

  // Flat lines on top of the ground, invisible from the front.
  private grid(): BufferGeometry {
    const quads: number[] = [];
    const quad = (x0: number, z0: number, x1: number, z1: number): void => {
      // The marked lines lie on top of the others.
      const y = LINE_WIDTH / 2 + (quads.length < 90 ? 0.6 : 0.2);
      quads.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0);
    };
    // Colored later: the first quads are the lines of the arena.
    const border = 4;
    quad(-border / 2, -HALF_SIZE, border / 2, HALF_SIZE);
    [-HALF_SIZE, HALF_SIZE].forEach((edge) => {
      quad(edge - border, -HALF_SIZE, edge + border, HALF_SIZE);
      quad(-HALF_SIZE, edge - border, HALF_SIZE, edge + border);
    });
    const marked = quads.length;
    for (let x = -GROUND_SIDE; x <= GROUND_SIDE; x += GRID_SIZE) quad(x - GRID_LINE / 2, -GROUND_BACK, x + GRID_LINE / 2, GROUND_FRONT);
    for (let z = -GROUND_BACK; z <= GROUND_FRONT; z += GRID_SIZE) quad(-GROUND_SIDE, z - GRID_LINE / 2, GROUND_SIDE, z + GRID_LINE / 2);

    const { r, g, b } = setTint(new Color(), Canvas.BLUE).multiplyScalar(0.55);
    const colors = new Float32Array(quads.length);
    const mark = setTint(new Color(), Canvas.PINK).multiplyScalar(0.8);
    for (let i = 0; i < colors.length; i += 3) colors.set(i < marked ? [mark.r, mark.g, mark.b] : [r, g, b], i);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(quads), 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

}
