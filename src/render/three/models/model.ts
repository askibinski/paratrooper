import { BufferGeometry, Mesh, Object3D, Scene, ShaderMaterial } from "three";
import PaintOrder, { Painted } from "../paint-order";
import { createSolidMaterial } from "../materials";
import { FLAT_VIEW, smooth, ViewState } from "../../view-projection";

// Everything the models share.
export class ModelContext {
  readonly solid = createSolidMaterial('object');
  readonly ground = createSolidMaterial('ground');
  readonly grid = createSolidMaterial('grid');
  // The camera, for what looks different outside the 2D view.
  view: ViewState = FLAT_VIEW;

  setView(view: ViewState): void {
    this.view = view;
    this.solid.uniforms.uVolume.value = smooth(view.s * 5);
  }

  constructor(readonly scene: Scene, readonly order: PaintOrder) { }
}

// Gives a mesh its place in the paint order.
export const paintable = <T extends Object3D>(object: T, material: ShaderMaterial, order: PaintOrder): T & Painted => {
  const painted = Object.assign(object, { slot: 0 });
  painted.onBeforeRender = () => order.apply(material, painted.slot);
  return painted;
};

// The 3D counterpart of one entity. Models are kept as long as their entity is
// drawn; sync() copies the current state of the entity.
export abstract class Model<T> {

  readonly root = new Object3D();
  // In the order in which they are painted.
  protected readonly meshes: (Mesh & Painted)[] = [];

  constructor(protected readonly context: ModelContext, private readonly material = context.solid) { }

  abstract sync(entity: T): void;

  // What also depends on the view. During the camera move only this is called:
  // the entity may have moved on since it was drawn, so don't read its position.
  look(_entity: T): void { }

  protected add(geometry: BufferGeometry, parent: Object3D = this.root, material = this.material): Mesh & Painted {
    const mesh = paintable(new Mesh(geometry, material), material, this.context.order);
    this.meshes.push(mesh);
    parent.add(mesh);
    return mesh;
  }

  takeSlots(): void {
    this.meshes.forEach((mesh) => (mesh.slot = this.context.order.nextSlot()));
  }

}

// Keeps the models of one kind of entity. An entity that wasn't drawn in the
// last frame disappears from the scene.
export class ModelPool<T extends object> {

  private readonly models = new Map<T, Model<T>>();
  private readonly drawn = new Set<T>();

  constructor(
    private readonly context: ModelContext,
    private readonly create: (context: ModelContext) => Model<T>,
    private readonly zOf: (entity: T) => number,
  ) { }

  beginFrame(): void {
    this.drawn.clear();
  }

  draw(entity: T): void {
    let model = this.models.get(entity);
    if (!model) {
      model = this.create(this.context);
      this.models.set(entity, model);
      this.context.scene.add(model.root);
    }
    model.sync(entity);
    model.root.position.z += this.zOf(entity);
    model.look(entity);
    model.takeSlots();
    this.drawn.add(entity);
  }

  // Update the models outside a frame. They keep their place in the paint order.
  resync(): void {
    this.models.forEach((model, entity) => model.look(entity));
  }

  rootOf(entity: T): Object3D | undefined {
    return this.models.get(entity)?.root;
  }

  get entities(): T[] {
    return [...this.models.keys()];
  }

  forEach(visit: (model: Model<T>) => void): void {
    this.models.forEach(visit);
  }

  // Geometries and materials are shared, so there is nothing to dispose.
  endFrame(): void {
    this.models.forEach((model, entity) => {
      if (this.drawn.has(entity)) return;
      this.context.scene.remove(model.root);
      this.models.delete(entity);
    });
  }

}
