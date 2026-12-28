import { BufferGeometry, Mesh, Object3D } from "three";
import Canvas from "../../../canvas";
import Heli, { HELI_PARTS, HELI_PART_CENTERS, HeliPart } from "../../../heli";
import { box, merge, plate, Point, prism, sculpt, stroke } from "../geometry";
import { Painted } from "../paint-order";
import { toWorldX, toWorldY } from "../world";
import { Model, ModelContext } from "./model";

const S = Heli.SCALE;
// The 2D blades grow to 140: it takes one step too many before turning back.
const BLADE_LENGTH = S * (Heli.ROTOR_BLADE_MAX_LENGTH + 10);
const BLADE_HALF_CHORD = S * 20;
const BODY_DEPTH = 26;
const CABIN_HALF_WIDTH = 19;
const SKID_Z = 20;

const BODY: Point[] = [[0, 0], [50, -50], [150, -50], [200, 0], [150, 50], [50, 50]];
// Just inside the outline, or its edge would coincide with that of the window.
const SKIN: Point[] = BODY.map(([x, y]) => [100 + (x - 100) * 0.99, y * 0.99]);
const WINDOW: Point[] = [[0, 0], [50, -50], [125, -50], [75, 0]];
const SKID: Point[] = [[-20, 65], [0, 85], [210, 85]];

const scaled = (points: Point[]): Point[] => points.map(([x, y]) => [x * S, y * S]);
const bar = (color: string, width: number, from: Point, to: Point, depth: number, z = 0): BufferGeometry =>
  stroke(color, width * S, scaled([from, to]), depth, z);

// Seen from above, a blade starts at a point in the rotor hub and gets wider
// towards the tip. Lying in the XZ plane, with its real length.
const blade = (): BufferGeometry =>
  plate(Canvas.PINK, [[0, 0], [BLADE_LENGTH, -BLADE_HALF_CHORD], [BLADE_LENGTH, BLADE_HALF_CHORD]], 0, 15 * S);

// Half of the width of the cabin: narrow at the nose and the tail, bulging in
// the middle. x and y as in BODY, but scaled.
const cabinWidth = (x: number, y: number): number => {
  const along = x / S;
  const taper = Math.min(1, 0.42 + along / 85, 0.3 + (200 - along) / 75);
  const bulge = Math.sqrt(1 - 0.72 * Math.min(1, (y / (50 * S)) ** 2));
  return CABIN_HALF_WIDTH * taper * bulge;
};

// Bends both sides of a shape around the cabin.
const aroundCabin = (geometry: BufferGeometry, margin: number, maxEdge = 5): BufferGeometry =>
  sculpt(geometry, maxEdge, (x, y, z) => Math.sign(z) * (cabinWidth(x, y) + margin));

// Only outlines: two hoops, not a wall between them.
const hoops = (color: string, width: number, points: Point[], margin: number): BufferGeometry => merge(...[-1, 1].map((side) =>
  sculpt(stroke(color, width, points, 2.5, 0, true), 5, (x, y, z) => side * (cabinWidth(x, y) + margin) + z)));

// The skids and their struts are doubled (left and right); from the front the
// one hides the other.
const doubled = (create: (z: number) => BufferGeometry): BufferGeometry => merge(create(-SKID_Z), create(SKID_Z));

// Struts lean outwards, from the cabin to the skids.
const strut = (x: number): BufferGeometry => doubled((side) =>
  sculpt(bar(Canvas.WHITE, 15, [x, 50], [x, 85], 4), 1000, (_x, y, z) => z + side * (0.5 + 0.5 * Math.min(1, Math.max(0, (y / S - 50) / 35)))));

// Relative to the heli, before scaling and with y down (see HELI_PARTS).
const createGeometries = (): Record<HeliPart, BufferGeometry> => ({
  'tail-long': merge(
    bar(Canvas.WHITE, 15, [150, -15], [150 + Heli.TAIL_LENGTH, -15], 6),
    // Tailplane, edge-on in the 2D view.
    plate(Canvas.WHITE, scaled([[280, -62], [308, -62], [318, 0], [308, 62], [280, 62], [268, 0]]), -15 * S, 9 * S),
  ),
  'tail-short': bar(Canvas.WHITE, 20, [150, 0], [270, 0], 10),
  'heli-body': aroundCabin(prism(Canvas.BLACK, scaled(SKIN), BODY_DEPTH), 0),
  'heli-body-stroke': hoops(Canvas.WHITE, 10 * S, scaled(BODY), 0.5),
  'heli-body-window': aroundCabin(prism(Canvas.WHITE, scaled(WINDOW), BODY_DEPTH), 1),
  'rotor-connection': bar(Canvas.WHITE, 15, [100, -50], [100, -80], 15 * S),
  'top-rotor-left': blade(),
  'top-rotor-right': blade(),
  'landing-gear-left': strut(50),
  'landing-gear-right': strut(150),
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
  private readonly tumbles: { angle: number, drift: number }[] = [];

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
    const { flight } = heli;
    this.root.position.set(toWorldX(heli.startX), toWorldY(heli.startY), flight ? flight.forward.z * Heli.MAST : 0);
    // Leans into its turns, with the nose a bit down. From the left in the 2D
    // view: turned around, which looks like the mirrored 2D drawing.
    const heading = flight?.heading ?? (heli.direction === 1 ? 0 : Math.PI);
    this.root.rotation.set(flight?.bank ?? 0, heading, (flight?.freedom ?? 0) * 0.09, 'YXZ');

    this.parts.forEach(({ name, pivot, mesh }, i) => {
      const [centerX, centerY] = HELI_PART_CENTERS[name];
      const multiplier = heli.multipliers[i];
      const driftX = heli.isExploding ? (flight ? 1 : heli.direction) * heli.speed * multiplier : 0;
      const driftY = heli.isExploding ? heli.frameSinceExplosion * heli.frameSinceExplosion * multiplier : 0;
      pivot.position.set(centerX * S + driftX, -(centerY * S + driftY), 0);
      const side = heli.isExploding ? heli.explodeRotateDirections[i] * multiplier : 0;
      this.tumbles[i] = { angle: side * heli.tailRotation, drift: side * heli.frameSinceExplosion };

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

  // Outside the 2D view, the debris tumbles and spreads in depth too.
  look(): void {
    const { s } = this.context.view;
    this.parts.forEach(({ pivot }, i) => {
      const { angle, drift } = this.tumbles[i];
      pivot.rotation.x = s * angle * 2;
      pivot.rotation.y = s * angle * 1.3;
      pivot.position.z = s * drift;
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
