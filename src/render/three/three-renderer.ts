import { Camera, Color, ColorManagement, LinearSRGBColorSpace, Scene, Vector3, WebGLRenderer } from "three";
import Canvas from "../../canvas";
import Effects, { Particle, Popup } from "../../effects";
import type Barrel from "../../barrel";
import type Bomb from "../../bomb";
import type Bullet from "../../bullet";
import type Heli from "../../heli";
import type Jet from "../../jet";
import type Paratrooper from "../../paratrooper";
import type Turret from "../../turret";
import type { GameRenderer } from "../renderer";
import HudLayer from "./hud-layer";
import type { Sprite } from "../sprite";
import { BarrelModel, BombModel, BulletModel, JetModel, TrooperModel } from "./models/entity-models";
import HeliModel from "./models/heli-model";
import { ModelContext, ModelPool } from "./models/model";
import { GroundModel, TurretModel } from "./models/turret-model";
import OutputPass from "./output-pass";
import PaintOrder from "./paint-order";
import Particles from "./particles";
import Stars from "./stars";
import WorldTexts from "./text";
import ViewCamera from "./view-camera";
import type { ViewState } from "../view-projection";
import { HEIGHT, WIDTH } from "./world";

export type ZSource = (entity: { z: number }) => number;

// Shows the game as a real 3D scene. With the camera at 0 (orthographic,
// from the front) it looks like the original 2D canvas.
//
// To look at the scene in another way: setView() and present(). This doesn't
// need a new game frame, so the camera can move while the game stands still.
export default class ThreeRenderer implements GameRenderer {

  // On top of MSAA. 2 gives smoother edges but takes more time per frame (11
  // instead of 7 ms on an AMD 780M), and isn't closer to the 2D canvas.
  static readonly DEFAULT_SUPERSAMPLE = 1;

  readonly scene = new Scene();
  readonly hasDepth = true;
  readonly viewCamera = new ViewCamera();
  // Always the view camera, except in experiments (harness/orbit.mjs).
  camera: Camera = this.viewCamera;
  readonly paintOrder = new PaintOrder();
  // Where an entity is on the axis the 2D game doesn't know. Invisible in the
  // 2D view, whatever it returns.
  zOf: ZSource = (entity) => entity.z;

  private readonly context = new ModelContext(this.scene, this.paintOrder);
  private readonly webgl: WebGLRenderer;
  private readonly hud = new HudLayer();
  private readonly output: OutputPass;
  private readonly stars = new Stars();
  private readonly particles: Particles;
  private readonly texts: WorldTexts;
  private readonly bullets: ModelPool<Bullet>;
  private readonly barrels: ModelPool<Barrel>;
  private readonly helis: ModelPool<Heli>;
  private readonly jets: ModelPool<Jet>;
  private readonly bombs: ModelPool<Bomb>;
  private readonly troopers: ModelPool<Paratrooper>;
  private readonly turrets: ModelPool<Turret>;
  private readonly grounds: ModelPool<Turret>;
  private readonly models: { resync(): void, beginFrame(): void, endFrame(): void }[];
  private readonly pools: { beginFrame(): void, endFrame(): void }[];

  constructor(readonly canvas: Canvas, supersample: number) {
    // Colors are plain canvas colors, see materials.ts.
    ColorManagement.enabled = false;
    this.webgl = new WebGLRenderer({ canvas: canvas.element, antialias: false, alpha: false, depth: false });
    this.webgl.outputColorSpace = LinearSRGBColorSpace;
    this.webgl.setPixelRatio(1);
    this.webgl.setSize(WIDTH, HEIGHT, false);
    this.scene.background = new Color(0, 0, 0);

    this.output = new OutputPass(WIDTH, HEIGHT, supersample, this.webgl.capabilities.maxSamples, this.hud.texture);

    this.scene.add(this.stars.points);
    const context = this.context;
    const zOf = (entity: { z: number }): number => this.zOf(entity);
    this.particles = new Particles(context);
    this.texts = new WorldTexts(context);
    this.bullets = new ModelPool(context, (c) => new BulletModel(c), zOf);
    this.barrels = new ModelPool(context, (c) => new BarrelModel(c), () => 0);
    this.helis = new ModelPool(context, (c) => new HeliModel(c), zOf);
    this.jets = new ModelPool(context, (c) => new JetModel(c), zOf);
    this.bombs = new ModelPool(context, (c) => new BombModel(c), zOf);
    this.troopers = new ModelPool(context, (c) => new TrooperModel(c), zOf);
    this.turrets = new ModelPool(context, (c) => new TurretModel(c), () => 0);
    this.grounds = new ModelPool(context, (c) => new GroundModel(c), () => 0);
    this.models = [
      this.bullets, this.barrels, this.helis, this.jets, this.bombs,
      this.troopers, this.turrets, this.grounds,
    ];
    this.pools = [this.particles, this.texts, ...this.models];
  }

  // The order in which the 2D game paints is not the order in space, so it can
  // only be used exactly from the front. It can't fade out either: the ground is
  // painted last, and would cover the troopers standing on it.
  setView = (view: ViewState): void => {
    this.viewCamera.pose(view);
    this.paintOrder.mix = view.s === 0 ? 1 : 0;
    this.context.setView(view);
    this.stars.setView(view);
  }

  resync = (): void => {
    this.models.forEach((pool) => pool.resync());
    this.barrels.entities.forEach((barrel) => this.hideShotsInBarrel(barrel));
  }

  undim = (): void => this.hud.undim();

  beginFrame = (): void => {
    this.paintOrder.reset();
    this.hud.beginFrame();
    this.pools.forEach((pool) => pool.beginFrame());
  }

  bullet = (bullet: Bullet): void => this.bullets.draw(bullet);
  barrel = (barrel: Barrel): void => {
    this.barrels.draw(barrel);
    this.hideShotsInBarrel(barrel);
  }
  heli = (heli: Heli): void => this.helis.draw(heli);
  jet = (jet: Jet): void => this.jets.draw(jet);
  bomb = (bomb: Bomb): void => this.bombs.draw(bomb);
  trooper = (trooper: Paratrooper): void => this.troopers.draw(trooper);

  turret = (turret: Turret): void => {
    this.turrets.draw(turret);
    this.grounds.draw(turret);
  }

  particle = (particle: Particle): void => this.particles.add(particle, this.zOf(particle));

  popup = (popup: Popup): void => {
    const alpha = Math.max(0, popup.life / Effects.POPUP_LIFE);
    this.texts.draw(popup, popup.text, popup.x, popup.y, this.zOf(popup), alpha,
      { size: 40, align: 'center', color: Canvas.WHITE, baseline: 'middle' });
  }

  banner = (text: string, alpha: number): void => {
    this.texts.draw('banner', text, this.canvas.centerX, this.canvas.height * 0.4, -500, alpha,
      { size: 128, align: 'center', color: Canvas.BLUE, baseline: 'middle' });
  }

  // Outside the 2D view, the barrel gets longer and points another way than the
  // shots that already left it. Without this, they would stick out of it.
  private hideShotsInBarrel(barrel: Barrel): void {
    const root = this.barrels.rootOf(barrel);
    if (!root) return;
    const axis = new Vector3(0, 1, 0).applyEuler(root.rotation);
    const length = barrel.turret.twh * root.scale.y;
    this.bullets.forEach(({ root: shot }) => {
      const offset = shot.position.clone().sub(root.position);
      const along = offset.dot(axis);
      const aside = Math.sqrt(Math.max(0, offset.lengthSq() - along * along));
      shot.visible = barrel.view.isFlat || along > length || aside > barrel.turret.twh / 2;
    });
  }

  text = (text: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left', color = Canvas.WHITE, baseline: CanvasTextBaseline = 'top'): void => {
    this.hud.add({ text, x, y, style: { size, align, color, baseline } });
  }

  sprite = (sprite: Sprite, x: number, y: number): void => this.hud.add({ sprite, x, y });

  dim = (alpha: number): void => this.hud.add({ dim: alpha });

  present = (): void => {
    this.pools.forEach((pool) => pool.endFrame());
    this.hud.update();
    this.camera.updateMatrixWorld();
    this.texts.faceCamera(this.camera.quaternion);
    if (this.camera === this.viewCamera) this.texts.attach('banner', this.camera);
    this.webgl.setRenderTarget(this.output.target);
    this.webgl.render(this.scene, this.camera);
    this.output.render(this.webgl);
  }

}
