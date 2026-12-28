import type { Point3 } from "../depth";

// The camera of the game, as plain maths. One number s moves it:
//
//   s = 0: orthographic, from the front: the 2D view.
//   s = 1: an ordinary perspective camera behind the gun.
//
// Everything in between is also a real camera. In the matrix, s / DISTANCE is
// the amount of perspective: the eye comes from infinitely far away, like a
// dolly zoom that starts at infinity.

const HALF_WIDTH = 800;
const HALF_HEIGHT = 600;
const GROUND_Y = 1120;
const PITCH = 5 * Math.PI / 180;
const FIELD_OF_VIEW = 64 * Math.PI / 180;
const EYE_HEIGHT = 480;
const EYE_Z = 560;
// Distance at which the perspective camera sees one unit as one pixel.
const DISTANCE = HALF_HEIGHT / Math.tan(FIELD_OF_VIEW / 2);
// The plane which keeps its size in the middle of the screen.
const START = { height: 520, z: -500 };
const END = { height: EYE_HEIGHT - Math.sin(PITCH) * DISTANCE, z: EYE_Z - Math.cos(PITCH) * DISTANCE };

export interface Pose {
  height: number;
  z: number;
  // Radians, downwards.
  pitch: number;
  // 1 / distance to the eye. 0: orthographic.
  perspective: number;
}

export const poseAt = (s: number): Pose => ({
  height: START.height + (END.height - START.height) * s,
  z: START.z + (END.z - START.z) * s,
  pitch: s * PITCH,
  perspective: s / DISTANCE,
});

// Where a point in the game appears, in canvas pixels.
export const project = (s: number, point: Point3): { x: number, y: number } => {
  const { height, z, pitch, perspective } = poseAt(s);
  const dy = GROUND_Y - point.y - height;
  const dz = point.z - z;
  const w = 1 - perspective * (dy * Math.sin(pitch) + dz * Math.cos(pitch));
  return {
    x: HALF_WIDTH + (point.x - HALF_WIDTH) / w,
    y: HALF_HEIGHT - (dy * Math.cos(pitch) - dz * Math.sin(pitch)) / w,
  };
};

// The other way around: the point at a certain depth behind a canvas pixel.
export const pointAtDepth = (s: number, pixelX: number, pixelY: number, depth: number): Point3 => {
  const { height, z, pitch, perspective } = poseAt(s);
  const sin = Math.sin(pitch);
  const cos = Math.cos(pitch);
  const up = HALF_HEIGHT - pixelY;
  const dz = depth - z;
  const dy = (up * (1 - perspective * dz * cos) + dz * sin) / (cos + up * perspective * sin);
  const w = 1 - perspective * (dy * sin + dz * cos);
  return { x: HALF_WIDTH + (pixelX - HALF_WIDTH) * w, y: GROUND_Y - height - dy, z: depth };
};
