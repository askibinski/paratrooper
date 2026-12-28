import { BoxGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4 } from "three";
import type { Particle } from "../../effects";
import { setTint } from "./geometry";
import { createParticleMaterial } from "./materials";
import { ModelContext, paintable } from "./models/model";
import { Painted } from "./paint-order";
import { toWorldX, toWorldY } from "./world";

// All particles in one draw call. They are transparent cubes, blended in the
// order in which the game draws them.
export default class Particles {

  static readonly INITIAL_CAPACITY = 256;

  private mesh: InstancedMesh & Painted;
  private readonly matrix = new Matrix4();
  private readonly color = new Color();

  constructor(private readonly context: ModelContext) {
    this.mesh = this.createMesh(Particles.INITIAL_CAPACITY);
  }

  beginFrame(): void {
    this.mesh.count = 0;
  }

  add(p: Particle, z: number): void {
    if (this.mesh.count === 0) {
      this.mesh.slot = this.mesh.renderOrder = this.context.order.nextSlot();
    }
    if (this.mesh.count === this.mesh.instanceMatrix.count) this.grow();

    const i = this.mesh.count++;
    this.matrix.makeScale(p.size, p.size, p.size).setPosition(toWorldX(p.x), toWorldY(p.y), z);
    this.mesh.setMatrixAt(i, this.matrix);
    const { r, g, b } = setTint(this.color, p.color);
    this.tint.setXYZW(i, r, g, b, Math.max(0, p.life / p.maxLife));
  }

  endFrame(): void {
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
  }

  private get tint(): InstancedBufferAttribute {
    return this.mesh.geometry.getAttribute('tint') as InstancedBufferAttribute;
  }

  private createMesh(capacity: number): InstancedMesh & Painted {
    const geometry = new BoxGeometry(1, 1, 1);
    geometry.setAttribute('tint', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage));
    const material = createParticleMaterial();
    const mesh = paintable(new InstancedMesh(geometry, material, capacity), material, this.context.order);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // The bounds change every frame.
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.context.scene.add(mesh);
    return mesh;
  }

  private grow(): void {
    const old = this.mesh;
    const oldTint = this.tint;
    this.mesh = this.createMesh(old.instanceMatrix.count * 2);
    this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
    this.tint.array.set(oldTint.array);
    this.mesh.count = old.count;
    this.mesh.slot = this.mesh.renderOrder = old.slot;
    this.context.scene.remove(old);
    old.geometry.dispose();
    old.dispose();
  }

}
