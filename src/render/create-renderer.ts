import type Canvas from "../canvas";
import type { GameRenderer } from "./renderer";
import CanvasRenderer from "./canvas2d/canvas-renderer";
import ThreeRenderer from "./three/three-renderer";

// The game is rendered with three.js, unless WebGL is unavailable or the
// original renderer is requested with ?renderer=canvas. ?aa=1|2|4 sets the
// supersampling factor of the three.js renderer.
export default function createRenderer(canvas: Canvas): GameRenderer {
  const params = new URLSearchParams(window.location.search);
  if (params.get('renderer') !== 'canvas') {
    try {
      const supersample = Number(params.get('aa')) || ThreeRenderer.DEFAULT_SUPERSAMPLE;
      return new ThreeRenderer(canvas, supersample);
    } catch (e) {
      console.warn('WebGL is unavailable, using the 2D canvas renderer.', e);
    }
  }
  return new CanvasRenderer(canvas);
}
