import type { Point3 } from "./arena";

// Direction of the gun: a unit vector. x to the right, y UP (unlike the
// canvas) and z towards the player of the 2D view.
export interface Direction {
  x: number;
  y: number;
  z: number;
}

// In the plane of the 2D game; angle in radians, 0 is straight up.
export const flatDirection = (angle: number): Direction => ({ x: Math.sin(angle), y: Math.cos(angle), z: 0 });

// Heading and elevation as in ViewState.
export const gunDirection = (heading: number, elevation: number): Direction => ({
  x: Math.sin(heading) * Math.cos(elevation),
  y: Math.sin(elevation),
  z: -Math.cos(heading) * Math.cos(elevation),
});

export const angleBetween = (a: Direction, b: Direction): number => Math.acos(Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y + a.z * b.z)));

// From one point in the game to another. The gun can't point below the horizon.
export const directionTo = (from: Point3, to: Point3): Direction => {
  const x = to.x - from.x;
  const y = Math.max(0, from.y - to.y);
  const z = to.z - from.z;
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
};

// The great circle from a to b.
export const slerp = (a: Direction, b: Direction, t: number): Direction => {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const angle = angleBetween(a, b);
  if (angle < 1e-6) return b;
  const from = Math.sin((1 - t) * angle) / Math.sin(angle);
  const to = Math.sin(t * angle) / Math.sin(angle);
  return { x: a.x * from + b.x * to, y: a.y * from + b.y * to, z: a.z * from + b.z * to };
};
