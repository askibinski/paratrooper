import Canvas from "../../canvas";

// World space, shared by every camera. One world unit is one canvas pixel.
//
//   X: canvas x, but 0 is the middle of the turret.
//   Y: up, 0 is the ground (canvas y points down).
//   Z: towards the player of the 2D view. The 2D game lives around z = 0; the
//      front camera is orthographic, so it can't see any z at all.

export const WIDTH = 1600;
export const HEIGHT = 1200;
export const CENTER_X = WIDTH / 2;
export const GROUND_Y = HEIGHT - Canvas.HUD_HEIGHT;

// How far the ground reaches to the sides, away from and towards the front
// camera. The front of the ground is what the 2D view shows below the floor
// line, so the camera must stay in front of it.
export const GROUND_SIDE = 6000;
export const GROUND_BACK = 6000;
export const GROUND_FRONT = 6000;

export const toWorldX = (x: number): number => x - CENTER_X;
export const toWorldY = (y: number): number => GROUND_Y - y;
