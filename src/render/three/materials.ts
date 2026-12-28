import { CustomBlending, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Texture, Vector2 } from "three";
import { FADE_START, SKY_RADIUS } from "../../arena";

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

export type SolidKind = 'object' | 'ground' | 'grid';

// Solid geometry with a color per vertex. In the 2D view all of it is unlit.
// uVolume brings in the light as soon as the camera leaves that view, so the
// shapes can be told apart from other sides.
export const createSolidMaterial = (kind: SolidKind): ShaderMaterial => new ShaderMaterial({
  uniforms: { ...depthUniforms(), uVolume: { value: 0 } },
  defines: { [kind.toUpperCase()]: 1 },
  vertexShader: /* glsl */`
    ${DEPTH}
    attribute vec3 color;
    varying vec3 vColor;
    varying vec3 vWorld;
    uniform float uVolume;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vColor = color;
      #ifdef OBJECT
        // A mirrored model would need its normal turned around, but no model is.
        vec3 n = normalize(mat3(modelMatrix) * normal);
        float light = 0.62 + 0.26 * n.y + 0.22 * dot(n, normalize(vec3(-0.5, 0.0, 0.8)));
        // Black is the inside of an outline in 2D. Here it is a dark skin.
        vec3 skin = color == vec3(0.0) ? vec3(0.13, 0.17, 0.28) : color;
        vColor = mix(color, skin * min(light, 1.0), uVolume);
      #endif
      vWorld = world.xyz;
      place(world);
    }
  `,
  fragmentShader: /* glsl */`
    varying vec3 vColor;
    varying vec3 vWorld;
    uniform float uVolume;
    void main() {
      vec3 color = vColor;
      #ifdef OBJECT
        // Aircraft come and go in the distance. Not in the 2D view, which has none.
        color *= 1.0 - uVolume * smoothstep(${FADE_START.toFixed(1)}, ${SKY_RADIUS.toFixed(1)}, length(vWorld.xz));
      #endif
      #ifdef GRID
        color *= 1.0 - smoothstep(900.0, 3200.0, length(vWorld.xz));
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
