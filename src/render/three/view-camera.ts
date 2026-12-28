import { Camera } from "three";
import { poseAt } from "../view-projection";
import { HEIGHT, WIDTH } from "./world";

const NEAR = 1600;
const FAR = 8000;
// Smallest distance to the eye that is still visible.
const EYE_MARGIN = 30;

// The one and only camera, for the 2D view, the gunner view and everything in
// between (see view-projection.ts). three.js has no camera that can go from
// orthographic to perspective, so this one sets its own matrix.
export default class ViewCamera extends Camera {

  constructor() {
    super();
    this.pose(0);
  }

  pose(s: number): void {
    const { height, z, pitch, perspective: k } = poseAt(s);
    this.position.set(0, height, z);
    this.rotation.x = -pitch;

    // Near and far are measured from the position of the camera, which is not
    // the eye but the plane that keeps its size.
    const near = s > 0 ? Math.min(NEAR, 1 / k - EYE_MARGIN) : NEAR;
    const c1 = ((1 + k * FAR) + (1 - k * near)) / (-FAR - near);
    const c0 = -(1 - k * near) - c1 * near;
    this.projectionMatrix.set(
      2 / WIDTH, 0, 0, 0,
      0, 2 / HEIGHT, 0, 0,
      0, 0, c1, c0,
      0, 0, -k, 1,
    );
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }

}
