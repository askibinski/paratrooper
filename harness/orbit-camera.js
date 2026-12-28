// Loaded by orbit.mjs in the page: looks at the current scene from another place.
import { PerspectiveCamera } from 'three';

export function look(from, at, fov = 50) {
  const { renderer } = window.game;
  const camera = new PerspectiveCamera(fov, 4 / 3, 5, 12000);
  camera.position.set(...from);
  camera.lookAt(...at);
  renderer.camera = camera;
  renderer.paintOrder.mix = 0;
  renderer.present();
}
