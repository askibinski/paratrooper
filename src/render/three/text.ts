import { Camera, CanvasTexture, LinearFilter, Mesh, NoColorSpace, Object3D, PlaneGeometry, Quaternion, Vector3 } from "three";
import Canvas from "../../canvas";
import { createTextMaterial } from "./materials";
import { ModelContext, paintable } from "./models/model";
import { Painted } from "./paint-order";
import { FLAT_VIEW, poseAt } from "../view-projection";
import { toWorldX, toWorldY } from "./world";

// The middle of the screen in the 2D view.
const FLAT_CENTER = poseAt(FLAT_VIEW);

export interface TextStyle {
  size: number;
  align: CanvasTextAlign;
  color: string;
  baseline: CanvasTextBaseline;
}

export const drawText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, style: TextStyle): void => {
  ctx.fillStyle = style.color;
  ctx.font = `${style.size}px ${Canvas.FONT}`;
  ctx.textAlign = style.align;
  ctx.textBaseline = style.baseline;
  ctx.fillText(text, x, y);
};

export const createCanvasTexture = (canvas: HTMLCanvasElement): CanvasTexture => {
  const texture = new CanvasTexture(canvas);
  // Take over the pixels unchanged: a canvas is premultiplied already.
  texture.premultiplyAlpha = true;
  texture.colorSpace = NoColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = texture.magFilter = LinearFilter;
  return texture;
};

// A text in the world, drawn by the browser like the 2D game does and shown on
// a plane that always faces the camera. The plane lies exactly on the pixels
// of the 2D view, so the text isn't resampled there.
class WorldText {

  readonly root = new Object3D();
  // Its place in the 2D view.
  readonly anchor = new Vector3();
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: CanvasTexture;
  private readonly mesh: Mesh<PlaneGeometry> & Painted;
  private readonly material;
  private key = '';

  constructor(readonly context: ModelContext, readonly text: string, readonly style: TextStyle) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get a 2D context.');
    this.ctx = ctx;

    // Room for the text at both sides of its anchor.
    ctx.font = `${style.size}px ${Canvas.FONT}`;
    this.canvas.width = 2 * Math.ceil(ctx.measureText(text).width) + 8;
    this.canvas.height = 2 * Math.ceil(style.size * 1.25);

    this.texture = createCanvasTexture(this.canvas);
    this.material = createTextMaterial(this.texture);
    this.mesh = paintable(new Mesh(new PlaneGeometry(this.canvas.width, this.canvas.height), this.material), this.material, context.order);
    this.root.add(this.mesh);
  }

  draw(x: number, y: number, z: number, alpha: number): void {
    // Glyphs look different at a fraction of a pixel, so that is part of the
    // texture. The plane itself only moves by whole pixels.
    const fractionX = x - Math.floor(x);
    const fractionY = y - Math.floor(y);
    const { width, height } = this.canvas;
    const key = `${fractionX.toFixed(3)},${fractionY.toFixed(3)}`;
    if (key !== this.key) {
      this.key = key;
      this.ctx.clearRect(0, 0, width, height);
      drawText(this.ctx, this.text, width / 2 + fractionX, height / 2 + fractionY, this.style);
      this.texture.needsUpdate = true;
    }

    this.anchor.set(toWorldX(x), toWorldY(y), z);
    this.root.position.copy(this.anchor);
    this.mesh.position.set(-fractionX, fractionY, 0);
    this.material.uniforms.opacity.value = alpha;
    this.mesh.slot = this.mesh.renderOrder = this.context.order.nextSlot();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }

}

// The texts in the world: points scored and the banner.
export default class WorldTexts {

  private readonly texts = new Map<unknown, WorldText>();
  private readonly drawn = new Set<unknown>();

  constructor(private readonly context: ModelContext) { }

  beginFrame(): void {
    this.drawn.clear();
  }

  // The key identifies a text from one frame to the next.
  draw(key: unknown, text: string, x: number, y: number, z: number, alpha: number, style: TextStyle): void {
    let worldText = this.texts.get(key);
    if (worldText && worldText.text !== text) {
      this.remove(key, worldText);
      worldText = undefined;
    }
    if (!worldText) {
      worldText = new WorldText(this.context, text, style);
      this.texts.set(key, worldText);
      this.context.scene.add(worldText.root);
    }
    worldText.draw(x, y, z, alpha);
    this.drawn.add(key);
  }

  endFrame(): void {
    this.texts.forEach((text, key) => {
      if (!this.drawn.has(key)) this.remove(key, text);
    });
  }

  // Moves a text along with the camera: always at the same place on the screen,
  // which is where the 2D view has it.
  attach(key: unknown, camera: Camera): void {
    const text = this.texts.get(key);
    if (!text) return;
    const { x, y, z } = text.anchor;
    text.root.position.set(x, y - FLAT_CENTER.height, z - FLAT_CENTER.z).applyQuaternion(camera.quaternion).add(camera.position);
  }

  faceCamera(orientation: Quaternion): void {
    this.texts.forEach((text) => text.root.quaternion.copy(orientation));
  }

  private remove(key: unknown, text: WorldText): void {
    this.context.scene.remove(text.root);
    text.dispose();
    this.texts.delete(key);
  }

}
