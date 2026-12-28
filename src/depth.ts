import { Bounds } from "./utils";

// The third axis of the game. The 2D view is an orthographic front view, so it
// can't show any of this, and none of the 2D rules read it. z = 0 is the plane
// of the turret, negative z lies in front of the gunner.
//
// Everything here is a pure function of state the 2D game already has.
// Nothing uses Math.random, so the 2D game keeps its course.

// Depths for aircraft, by direction (-1: from the left). Taken in turn.
const HELI_LANES: Record<number, number[]> = {
  [-1]: [-850, -925, -1000],
  [1]: [-700, -775, -850],
};
const JET_LANES = [-700, -800];

export const heliLane = (direction: number, index: number): number => HELI_LANES[direction][index % 3];
export const jetLane = (index: number): number => JET_LANES[index % 2];

const CENTER_X = 800;
// Below this height, a trooper is above the place where he will land.
const GLIDE_END_Y = 805;

// Where someone who lands at x stands. A valley: close to the turret at the
// middle, far away at the sides. The storm tower (114 from the middle) stands
// against the side of the base.
export const groundDepth = (x: number): number => -Math.min(650, 60 + 2.2 * Math.max(0, Math.abs(x - CENTER_X) - 114));

// From the depth of the aircraft to the place on the ground.
export const glideDepth = (x: number, y: number, fromY: number, fromZ: number): number => {
  const progress = Math.min(1, Math.max(0, (y - fromY) / (GLIDE_END_Y - fromY)));
  return fromZ + (groundDepth(x) - fromZ) * progress;
};

// A straight line, from fromZ at fromY to the plane of the turret at toY.
export const lineDepth = (y: number, fromY: number, fromZ: number, toY: number): number => fromZ * (1 - (y - fromY) / (toY - fromY));

// A point in the game: canvas x and y, and depth.
export interface Point3 {
  x: number;
  y: number;
  z: number;
}

// Does the line from a to b touch a box? The box: bounds in the plane, z plus
// or minus halfDepth, and a margin on every side.
export const segmentHits = (a: Point3, b: Point3, bounds: Bounds, z: number, halfDepth: number, margin: number): boolean => {
  let enter = 0;
  let leave = 1;
  const slab = (from: number, to: number, min: number, max: number): void => {
    const delta = to - from;
    if (delta === 0) {
      if (from < min || from > max) leave = -1;
      return;
    }
    const t0 = (min - from) / delta;
    const t1 = (max - from) / delta;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  };
  slab(a.x, b.x, bounds.left - margin, bounds.right + margin);
  slab(a.y, b.y, bounds.top - margin, bounds.bottom + margin);
  slab(a.z, b.z, z - halfDepth - margin, z + halfDepth + margin);
  return enter <= leave;
};

// Random numbers for things nobody can see in 2D, apart from Math.random.
let seed = 1;
export const depthRandom = (): number => {
  seed = Math.imul(seed, 48271) & 0x7fffffff || 1;
  return seed / 0x80000000;
};
