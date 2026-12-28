import { Mesh, NearestFilter, NoColorSpace, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Texture, UnsignedByteType, WebGLRenderer, WebGLRenderTarget } from "three";

// Brings the world to the screen: averages the samples of the enlarged render
// target (on top of the MSAA it already has) and puts the HUD on it.
export default class OutputPass {

  // What the GPU supports, but no more than this. (Software WebGL has 4.) An
  // enlarged target with 8 samples would take gigabytes of memory.
  static readonly MAX_MSAA_SAMPLES = 8;
  static readonly MAX_MSAA_SAMPLES_ENLARGED = 4;

  readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(width: number, height: number, supersample: number, maxSamples: number, hud: Texture) {
    this.target = new WebGLRenderTarget(width * supersample, height * supersample, {
      samples: Math.min(supersample === 1 ? OutputPass.MAX_MSAA_SAMPLES : OutputPass.MAX_MSAA_SAMPLES_ENLARGED, maxSamples),
      format: RGBAFormat,
      type: UnsignedByteType,
      colorSpace: NoColorSpace,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
      generateMipmaps: false,
    });

    const material = new ShaderMaterial({
      uniforms: { world: { value: this.target.texture }, hud: { value: hud } },
      defines: { SUPERSAMPLE: supersample },
      vertexShader: /* glsl */`
        void main() {
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D world;
        uniform sampler2D hud;
        void main() {
          ivec2 pixel = ivec2(gl_FragCoord.xy);
          vec3 sum = vec3(0.0);
          for (int y = 0; y < SUPERSAMPLE; y++) {
            for (int x = 0; x < SUPERSAMPLE; x++) {
              sum += texelFetch(world, pixel * SUPERSAMPLE + ivec2(x, y), 0).rgb;
            }
          }
          vec4 over = texelFetch(hud, pixel, 0);
          gl_FragColor = vec4(sum / float(SUPERSAMPLE * SUPERSAMPLE) * (1.0 - over.a) + over.rgb, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  render(renderer: WebGLRenderer): void {
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

}
