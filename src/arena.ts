// The third axis of the game. The 2D view is an orthographic front view, so it
// can't show any of this, and none of the 2D rules read it. The turret stands
// in the middle of a square: x = 800, z = 0. Negative z is away from the
// viewer of the 2D game.

export const CENTER_X = 800;
// The square is as wide as the 2D view.
export const HALF_SIZE = 800;
// Aircraft enter and leave (faded out) at this distance from the turret.
export const SKY_RADIUS = 1250;
export const FADE_START = 1050;
// Where troopers can land.
export const LANDING_EDGE = 750;
export const LANDING_MIN_RADIUS = 300;

// A point in the game: canvas x and y (down), and depth.
export interface Point3 {
  x: number;
  y: number;
  z: number;
}

// Depths for aircraft in the 2D view, by direction (-1: from the left). Taken
// in turn, not with Math.random: the 2D game has to keep its course.
const HELI_LANES: Record<number, number[]> = {
  [-1]: [-600, 350, -400, 600],
  [1]: [-350, 550, -650, 400],
};
const JET_LANES = [-250, 300];

export const heliLane = (direction: number, index: number): number => HELI_LANES[direction][index % 4];
export const jetLane = (index: number): number => JET_LANES[index % 2];

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

// To the range -PI to PI.
export const wrapAngle = (angle: number): number => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));

// A straight line, from fromZ at fromY to the turret at toY.
export const lineDepth = (y: number, fromY: number, fromZ: number, toY: number): number => fromZ * (1 - (y - fromY) / (toY - fromY));

// What a shot has to touch in 3D: everything within the radius of a line.
export interface Capsule {
  a: Point3;
  b: Point3;
  radius: number;
}

// Smallest distance between the lines p-q and a-b.
export const segmentDistance = (p: Point3, q: Point3, a: Point3, b: Point3): number => {
  const sub = (m: Point3, n: Point3): Point3 => ({ x: m.x - n.x, y: m.y - n.y, z: m.z - n.z });
  const dot = (m: Point3, n: Point3): number => m.x * n.x + m.y * n.y + m.z * n.z;
  const d1 = sub(q, p);
  const d2 = sub(b, a);
  const r = sub(p, a);
  const l1 = dot(d1, d1);
  const l2 = dot(d2, d2);
  const f = dot(d2, r);
  let s = 0;
  let t = 0;
  if (l1 > 0 && l2 > 0) {
    const c = dot(d1, r);
    const mixed = dot(d1, d2);
    const denominator = l1 * l2 - mixed * mixed;
    s = denominator > 1e-9 ? clamp((mixed * f - c * l2) / denominator, 0, 1) : 0;
    t = (mixed * s + f) / l2;
    if (t < 0 || t > 1) {
      t = clamp(t, 0, 1);
      s = clamp((mixed * t - c) / l1, 0, 1);
    }
  }
  else if (l1 > 0) s = clamp(-dot(d1, r) / l1, 0, 1);
  else if (l2 > 0) t = clamp(f / l2, 0, 1);
  return Math.hypot(r.x + d1.x * s - d2.x * t, r.y + d1.y * s - d2.y * t, r.z + d1.z * s - d2.z * t);
};

// Random numbers for things nobody can see in 2D, apart from Math.random.
let seed = 1;
export const depthRandom = (): number => {
  seed = Math.imul(seed, 48271) & 0x7fffffff || 1;
  return seed / 0x80000000;
};
