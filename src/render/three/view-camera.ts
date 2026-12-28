import { Camera } from "three";
import { FLAT_VIEW, poseAt, ViewState } from "../view-projection";
import { GROUND_FRONT, HEIGHT, WIDTH } from "./world";

// In front of everything, also of the edge of the ground.
const NEAR = GROUND_FRONT + 1000;
const FAR = 9000;
// Smallest distance to the eye that is still visible.
const EYE_MARGIN = 25;

// The one and only camera, for the 2D view, the gunner view and everything in
// between (see view-projection.ts). three.js has no camera that can go from
// orthographic to perspective, so this one sets its own matrix.
export default class ViewCamera extends Camera {

  constructor() {
    super();
    this.rotation.order = 'YXZ';
    this.pose(FLAT_VIEW);
  }

  pose(view: ViewState): void {
    const { x, height, z, heading, pitch, perspective: k } = poseAt(view);
    this.position.set(x, height, z);
    this.rotation.set(pitch, -heading, 0);

    // Near and far are measured from the position of the camera, which is not
    // the eye but the plane that keeps its size.
    const near = k > 0 ? Math.min(NEAR, 1 / k - EYE_MARGIN) : NEAR;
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
