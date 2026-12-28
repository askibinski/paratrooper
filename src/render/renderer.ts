import type Bullet from "../bullet";
import type Barrel from "../barrel";
import type Heli from "../heli";
import type Jet from "../jet";
import type Bomb from "../bomb";
import type Paratrooper from "../paratrooper";
import type Turret from "../turret";
import type { Particle, Popup } from "../effects";
import type { Sprite } from "./sprite";
import type { ViewState } from "./view-projection";

// Everything the game can show. The game calls these methods once per frame,
// for everything that should be visible, back to front (later calls cover
// earlier ones). A renderer must read the entity during the call: the game
// moves some of them right after drawing.
//
// Coordinates are canvas pixels: x to the right, y down, 1600 x 1200.
export interface GameRenderer {
  // Whether the scene can be seen from another side than the front.
  readonly hasDepth: boolean;
  // Move the camera (see view-projection.ts). Takes effect with the next
  // present().
  setView(view: ViewState): void;
  // Update everything that depends on the view, without a new frame.
  resync(): void;

  beginFrame(): void;

  // The world.
  bullet(bullet: Bullet): void;
  barrel(barrel: Barrel): void;
  heli(heli: Heli): void;
  jet(jet: Jet): void;
  bomb(bomb: Bomb): void;
  banner(text: string, alpha: number): void;
  trooper(trooper: Paratrooper): void;
  // The turret (or its rubble) and the ground.
  turret(turret: Turret): void;
  particle(particle: Particle): void;
  popup(popup: Popup): void;

  // The screen: always on top of the world and not affected by a camera.
  text(text: string, x: number, y: number, size: number, align?: CanvasTextAlign, color?: string, baseline?: CanvasTextBaseline): void;
  sprite(sprite: Sprite, x: number, y: number): void;
  // Darken everything drawn so far.
  dim(alpha: number): void;

  // Take back the last dim() and everything on top of it.
  undim(): void;

  // Show the result. May be called again without a new frame, after adding
  // more text (pause screen).
  present(): void;
}
