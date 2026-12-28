import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Texture, Vector2 } from "three";

// All materials are unlit and write the palette colors as they are: no lights,
// no tone mapping, no color space conversion. Blending therefore happens on
// the same (sRGB encoded) values as on a 2D canvas.

const DEPTH = /* glsl */`
  uniform vec2 uDepth;
  void place(vec4 worldPosition) {
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
    // See PaintOrder.
    gl_Position.z = gl_Position.z * uDepth.x + gl_Position.w * uDepth.y;
  }
`;

const depthUniforms = () => ({ uDepth: { value: new Vector2(1, 0) }, uPaint: { value: 1 } });

// Premultiplied alpha, like the canvas uses internally.
const blended = {
  transparent: true,
  depthWrite: false,
  premultipliedAlpha: true,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;

// Solid geometry with a color per vertex.
export const createSolidMaterial = (fades: boolean): ShaderMaterial => new ShaderMaterial({
  uniforms: depthUniforms(),
  defines: fades ? { FADES: 1 } : {},
  vertexShader: /* glsl */`
    ${DEPTH}
    attribute vec3 color;
    varying vec3 vColor;
    varying float vX;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vColor = color;
      vX = world.x;
      place(world);
    }
  `,
  fragmentShader: /* glsl */`
    varying vec3 vColor;
    varying float vX;
    void main() {
      vec3 color = vColor;
      #ifdef FADES
        // The 2D view ends at 800.
        color *= 1.0 - smoothstep(800.0, 900.0, abs(vX));
      #endif
      gl_FragColor = vec4(color, 1.0);
    }
  `,
});

// Instanced cubes with a color and alpha per instance.
export const createParticleMaterial = (): ShaderMaterial => new ShaderMaterial({
  ...blended,
  uniforms: depthUniforms(),
  vertexShader: /* glsl */`
    ${DEPTH}
    attribute vec4 tint;
    varying vec4 vTint;
    void main() {
      vTint = tint;
      place(modelMatrix * instanceMatrix * vec4(position, 1.0));
    }
  `,
  fragmentShader: /* glsl */`
    varying vec4 vTint;
    void main() {
      gl_FragColor = vec4(vTint.rgb * vTint.a, vTint.a);
    }
  `,
});

// A plane with text. In the 2D view every texel is exactly one pixel.
export const createTextMaterial = (map: Texture): ShaderMaterial => new ShaderMaterial({
  ...blended,
  uniforms: { ...depthUniforms(), map: { value: map }, opacity: { value: 1 } },
  vertexShader: /* glsl */`
    ${DEPTH}
    varying vec2 vUv;
    void main() {
      vUv = uv;
      place(modelMatrix * vec4(position, 1.0));
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D map;
    uniform float opacity;
    uniform float uPaint;
    varying vec2 vUv;
    void main() {
      vec4 texel = uPaint == 1.0
        ? texelFetch(map, ivec2(vUv * vec2(textureSize(map, 0))), 0)
        : texture2D(map, vUv);
      gl_FragColor = texel * opacity;
    }
  `,
});
