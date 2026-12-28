import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from "three";
import { depthRandom } from "../../arena";
import { smooth, ViewState } from "../view-projection";

const COUNT = 500;
const DISTANCE = 4500;

// The sky of the 2D game is black. In the 3D view it has stars, or you
// couldn't see how far you turn.
export default class Stars {

  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor() {
    const positions = new Float32Array(COUNT * 3);
    const sizes = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const angle = depthRandom() * 2 * Math.PI;
      // Evenly spread over the upper half of a sphere.
      const height = 0.02 + 0.98 * depthRandom();
      const side = Math.sqrt(1 - height * height);
      positions.set([Math.cos(angle) * side * DISTANCE, height * DISTANCE, Math.sin(angle) * side * DISTANCE], i * 3);
      sizes[i] = 2 + Math.floor(depthRandom() ** 3 * 4);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('size', new BufferAttribute(sizes, 1));
    const material = new ShaderMaterial({
      uniforms: { brightness: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float size;
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float brightness;
        void main() {
          gl_FragColor = vec4(vec3(0.6, 0.7, 0.8) * brightness, 1.0);
        }
      `,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    // Behind everything that is transparent as well.
    this.points.renderOrder = -1;
    this.points.visible = false;
  }

  setView({ s }: ViewState): void {
    const brightness = smooth((s - 0.3) / 0.6);
    this.points.visible = brightness > 0;
    this.points.material.uniforms.brightness.value = brightness;
  }

}
