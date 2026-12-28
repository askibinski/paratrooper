import { BufferGeometry, Mesh, Object3D } from "three";
import Canvas from "../../../canvas";
import Heli, { HELI_PARTS, HELI_PART_CENTERS, HeliPart } from "../../../heli";
import { box, merge, Point, prism, stroke } from "../geometry";
import { Painted } from "../paint-order";
import { toWorldX, toWorldY } from "../world";
import { Model, ModelContext } from "./model";

const S = Heli.SCALE;
// The 2D blades grow to 140: it takes one step too many before turning back.
const BLADE_LENGTH = S * (Heli.ROTOR_BLADE_MAX_LENGTH + 10);
const BLADE_HALF_CHORD = S * 20;
const BODY_DEPTH = 26;

const BODY: Point[] = [[0, 0], [50, -50], [150, -50], [200, 0], [150, 50], [50, 50]];
const WINDOW: Point[] = [[0, 0], [50, -50], [125, -50], [75, 0]];
const SKID: Point[] = [[-20, 65], [0, 85], [210, 85]];

const scaled = (points: Point[]): Point[] => points.map(([x, y]) => [x * S, y * S]);
const bar = (color: string, width: number, from: Point, to: Point, depth: number, z = 0): BufferGeometry =>
  stroke(color, width * S, scaled([from, to]), depth, z);

// Seen from above, a blade starts at a point in the rotor hub and gets wider
// towards the tip. Lying in the XZ plane, with its real length.
const blade = (): BufferGeometry => {
  const height = 15 * S;
  const geometry = prism(Canvas.PINK, [[0, 0], [BLADE_LENGTH, -BLADE_HALF_CHORD], [BLADE_LENGTH, BLADE_HALF_CHORD]], height, 0, undefined, false);
  // The sides will be visible from the front, so they can't be shaded. The outline was drawn upright; lay it down.
  geometry.rotateX(Math.PI / 2);
  return geometry;
};

// The skids and their struts are doubled (left and right); from the front the
// one hides the other.
const doubled = (create: (z: number) => BufferGeometry): BufferGeometry => merge(create(-BODY_DEPTH / 2), create(BODY_DEPTH / 2));

// Relative to the heli, before scaling and with y down (see HELI_PARTS).
const createGeometries = (): Record<HeliPart, BufferGeometry> => ({
  'tail-long': bar(Canvas.WHITE, 15, [150, -15], [150 + Heli.TAIL_LENGTH, -15], 6),
  'tail-short': bar(Canvas.WHITE, 20, [150, 0], [270, 0], 10),
  'heli-body': prism(Canvas.BLACK, scaled(BODY), BODY_DEPTH),
  'heli-body-stroke': stroke(Canvas.WHITE, 10 * S, scaled(BODY), BODY_DEPTH + 1, 0, true),
  'heli-body-window': prism(Canvas.WHITE, scaled(WINDOW), BODY_DEPTH + 2),
  'rotor-connection': bar(Canvas.WHITE, 15, [100, -50], [100, -80], 15 * S),
  'top-rotor-left': blade(),
  'top-rotor-right': blade(),
  'landing-gear-left': doubled((z) => bar(Canvas.WHITE, 15, [50, 50], [50, 85], 4, z)),
  'landing-gear-right': doubled((z) => bar(Canvas.WHITE, 15, [150, 50], [150, 85], 4, z)),
  'landing-gear-bar': doubled((z) => stroke(Canvas.BLUE, 10 * S, scaled(SKID), 5, z)),
  'tail-rotor': box(Canvas.PINK, (330 - 7.5) * S, -40 * S, 15 * S, 50 * S, 4, 6),
});

let geometries: Record<HeliPart, BufferGeometry> | null = null;

const getGeometries = (): Record<HeliPart, BufferGeometry> => {
  if (!geometries) {
    geometries = createGeometries();
    // Every part turns around its own center.
    HELI_PARTS.forEach((name) => {
      if (name === 'top-rotor-left' || name === 'top-rotor-right') return;
      const [x, y] = HELI_PART_CENTERS[name];
      geometries?.[name].translate(-x * S, y * S, 0);
    });
  }
  return geometries;
};

export default class HeliModel extends Model<Heli> {

  private readonly parts: { name: HeliPart, pivot: Object3D, mesh: Mesh & Painted }[];

  constructor(context: ModelContext) {
    super(context);
    this.parts = HELI_PARTS.map((name) => {
      // The pivot turns in the plane of the 2D view, the mesh itself is free
      // to turn around another axis.
      const pivot = new Object3D();
      this.root.add(pivot);
      return { name, pivot, mesh: this.add(getGeometries()[name], pivot) };
    });
  }

  sync(heli: Heli): void {
    this.root.position.set(toWorldX(heli.startX), toWorldY(heli.startY), 0);
    // Helis from the left are mirrored.
    this.root.scale.x = heli.direction;

    this.parts.forEach(({ name, pivot, mesh }, i) => {
      const [centerX, centerY] = HELI_PART_CENTERS[name];
      const multiplier = heli.multipliers[i];
      const driftX = heli.isExploding ? heli.direction * heli.speed * multiplier : 0;
      const driftY = heli.isExploding ? heli.frameSinceExplosion * heli.frameSinceExplosion * multiplier : 0;
      pivot.position.set(centerX * S + driftX, -(centerY * S + driftY), 0);

      // Clockwise on the canvas is negative here.
      if (heli.isExploding) {
        pivot.rotation.z = -heli.explodeRotateDirections[i] * heli.tailRotation / 2 * Math.PI;
      }
      else {
        pivot.rotation.z = name === 'tail-rotor' ? heli.tailRotation * Math.PI : 0;
      }

      if (name === 'top-rotor-left' || name === 'top-rotor-right') {
        this.turnBlade(mesh, heli, name === 'top-rotor-left');
      }
    });
  }

  // The 2D game suggests a turning rotor with blades getting shorter and
  // longer. Here it really turns around the mast, to exactly the angle at
  // which the blade looks as long as the 2D one.
  private turnBlade(mesh: Mesh, heli: Heli, isLeft: boolean): void {
    const length = Math.abs(heli.rotorBladeLength) * S;
    mesh.visible = length > 0;
    if (!mesh.visible) return;

    // Almost edge-on, the blade has to be narrower than usual: it would stick
    // out at the other side of the mast.
    const halfChord = Math.min(BLADE_HALF_CHORD, length / 2);
    mesh.scale.z = halfChord / BLADE_HALF_CHORD;

    // Solve: BLADE_LENGTH * cos(angle) + halfChord * sin(angle) = length.
    const angle = Math.atan2(halfChord, BLADE_LENGTH) + Math.acos(length / Math.hypot(BLADE_LENGTH, halfChord));
    const pointsLeft = isLeft !== heli.rotorBladeLength < 0;
    mesh.rotation.y = angle * heli.rotorBladeDirection + (pointsLeft ? Math.PI : 0);
  }

}
