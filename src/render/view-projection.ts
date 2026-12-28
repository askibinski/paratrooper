import { CENTER_X, clamp, Point3 } from "../arena";

// The camera of the game, as plain maths. One number s moves it:
//
//   s = 0: orthographic, from the front: the 2D view.
//   s = 1: an ordinary perspective camera behind the gun, turning with it.
//
// Everything in between is also a real camera. In the matrix, s / DISTANCE is
// the amount of perspective: the eye comes from infinitely far away, like a
// dolly zoom that starts at infinity.

export interface ViewState {
  s: number;
  // Where the gun points, radians. 0 is away from the viewer of the 2D game,
  // positive is to the right.
  heading: number;
  // 0 is horizontal, positive is up.
  elevation: number;
  // From 0 (behind the gun) to 1: further back, to see the turret itself.
  overview: number;
  // Where the camera looks from there.
  overviewHeading: number;
}

export const FLAT_VIEW: ViewState = { s: 0, heading: 0, elevation: 0, overview: 0, overviewHeading: 0 };

const HALF_HEIGHT = 600;
const GROUND_Y = 1120;
const FIELD_OF_VIEW = 54 * Math.PI / 180;
// Distance at which the perspective camera sees one unit as one pixel.
const DISTANCE = HALF_HEIGHT / Math.tan(FIELD_OF_VIEW / 2);
// Half of the horizontal field of view.
export const HALF_FIELD = Math.atan(CENTER_X / DISTANCE);
// The plane which keeps its size in the middle of the screen, in the 2D view.
const START = { height: 520, z: -500 };

const PIVOT_HEIGHT = 267;
// The eye, relative to the pivot of the gun.
const EYE_BACK = 270;
const EYE_UP = 125;
const BASE_PITCH = -0.05;
// The camera looks up with the gun, but less, and sinks a little behind it.
const PITCH_FOLLOW = 0.72;
const ORBIT = 0.4;
const OVERVIEW = { back: 950, height: 560, pitch: -0.2 };

export interface Pose {
  // The middle of the plane that keeps its size; X = 0 is the turret, Y = 0 the ground.
  x: number;
  height: number;
  z: number;
  heading: number;
  pitch: number;
  // 1 / distance to the eye. 0: orthographic.
  perspective: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// Where the camera looks at the end of the move.
export const lookHeading = ({ heading, overview, overviewHeading }: ViewState): number => mix(heading, overviewHeading, overview);

export const poseAt = (view: ViewState): Pose => {
  const { s, elevation, overview } = view;
  const look = s * lookHeading(view);
  const pitch = mix(BASE_PITCH + PITCH_FOLLOW * elevation, OVERVIEW.pitch, overview);
  const orbit = ORBIT * pitch * (1 - overview);
  const back = mix(EYE_BACK * Math.cos(orbit) + EYE_UP * Math.sin(orbit), OVERVIEW.back, overview);
  const eyeAt = mix(PIVOT_HEIGHT - EYE_BACK * Math.sin(orbit) + EYE_UP * Math.cos(orbit), OVERVIEW.height, overview);
  // From above: how far the plane is in front of the turret.
  const ahead = Math.cos(pitch) * DISTANCE - back;
  return {
    x: s * Math.sin(look) * ahead,
    height: mix(START.height, eyeAt + Math.sin(pitch) * DISTANCE, s),
    z: mix(START.z, -Math.cos(look) * ahead, s),
    heading: look,
    // Squared, because the eye is at a distance of DISTANCE / s. Otherwise
    // looking up would put it below the ground.
    pitch: s * s * pitch,
    perspective: s / DISTANCE,
  };
};

// Height of the eye above the ground. Endless in the 2D view.
export const eyeHeight = (view: ViewState): number => {
  const { height, pitch, perspective } = poseAt(view);
  return perspective === 0 ? Infinity : height - Math.sin(pitch) / perspective;
};

export interface Projected {
  // Canvas pixels.
  x: number;
  y: number;
  // Not behind the eye.
  isInFront: boolean;
}

// Where a point in the game appears.
export const project = (view: ViewState, point: Point3): Projected => {
  const { x, height, z, heading, pitch, perspective } = poseAt(view);
  const dx = point.x - CENTER_X - x;
  const dy = GROUND_Y - point.y - height;
  const dz = point.z - z;
  const right = dx * Math.cos(heading) + dz * Math.sin(heading);
  const ahead = dx * Math.sin(heading) - dz * Math.cos(heading);
  const depth = ahead * Math.cos(pitch) + dy * Math.sin(pitch);
  const up = dy * Math.cos(pitch) - ahead * Math.sin(pitch);
  const w = 1 + perspective * depth;
  const divisor = Math.max(w, 1e-3);
  return { x: CENTER_X + right / divisor, y: HALF_HEIGHT - up / divisor, isInFront: w > 0.03 };
};

export const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
