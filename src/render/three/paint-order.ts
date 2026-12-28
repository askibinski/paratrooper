import { Camera, ShaderMaterial, Vector2 } from "three";

// The 2D game uses the painter's algorithm: whatever is drawn last is on top.
// A 3D scene uses real depth. This class connects the two.
//
// Every mesh gets a slot, in the order in which the game draws it. The depth
// range is divided over the slots, and the depth of a mesh is squeezed into
// its slot. So with mix = 1, a later mesh always covers an earlier one,
// whatever their z is, while the parts within one mesh still use their real
// depth. With mix = 0 there is only real depth. Anything in between is a
// linear blend, so it can be animated while a camera moves.
//
// Only the depth is changed, never the place on the screen.
export default class PaintOrder {

  // 1: painter's order (2D view). 0: real depth (3D view).
  mix = 1;
  private count = 0;

  reset(): void {
    this.count = 0;
  }

  nextSlot(): number {
    return this.count++;
  }

  // Scale and offset for the depth (in normalized device coordinates).
  apply(material: ShaderMaterial, slot: number): void {
    const slotCenter = 1 - (2 * slot + 1) / this.count;
    const depth: Vector2 = material.uniforms.uDepth.value;
    depth.set(1 + this.mix * (1 / this.count - 1), this.mix * slotCenter);
    material.uniforms.uPaint.value = this.mix;
    material.uniformsNeedUpdate = true;
  }

}

// Anything with a place in the paint order.
export interface Painted {
  slot: number;
}

export type BeforeRender = (renderer: unknown, scene: unknown, camera: Camera, geometry: unknown, material: unknown) => void;
