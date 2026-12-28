import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import Paratrooper from "./paratrooper";
import GameState from "./game-state";
import Turret from "./turret";
import Score from "./score";
import Effects from "./effects";
import Sound from "./sound";
import { heliLane } from "./arena";
import type ViewMode from "./view-mode";

interface Assault {
  squad: Paratrooper[];
  // Index of the squad member currently on the move.
  step: number;
}

export default class TrooperController {

  // Troopers land on a grid, so they can stack.
  static readonly GRID_SIZE = 50;
  static readonly POINTS = 5;
  // Number of landed troopers on one side needed to storm the turret.
  static readonly ASSAULT_SQUAD_SIZE = 4;

  troopers: Paratrooper[] = [];
  assault: Assault | null = null;
  private landCounter = 0;

  constructor(
    readonly canvas: Canvas,
    readonly state: GameState,
    readonly turret: Turret,
    readonly score: Score,
    readonly effects: Effects,
    readonly sound: Sound,
    readonly renderer: GameRenderer,
    readonly view: ViewMode,
  ) { }

  // In the 3D view, depth counts.
  get isSpatial(): boolean {
    return this.view.target === 'gunner';
  }

  static snapToGrid(x: number): number {
    return Math.floor(x / TrooperController.GRID_SIZE) * TrooperController.GRID_SIZE;
  }

  get landed(): Paratrooper[] {
    return this.troopers.filter((trooper) => trooper.state === 'landed' && !trooper.isGone);
  }

  get landedLeft(): Paratrooper[] {
    return this.landed.filter((trooper) => trooper.x < this.canvas.centerX);
  }

  get landedRight(): Paratrooper[] {
    return this.landed.filter((trooper) => trooper.x > this.canvas.centerX);
  }

  reset = (): void => {
    this.troopers = [];
    this.assault = null;
    this.landCounter = 0;
  }

  run = (): void => {
    this.troopers.forEach((trooper) => {
      if (!trooper.isGone) {
        trooper.update();
      }
    });

    if (this.assault) {
      this.advanceAssault(this.assault);
    }
    else if (this.state.isPlaying) {
      this.checkAssault();
    }

    this.troopers = this.troopers.filter((trooper) => !trooper.isGone);
    this.troopers.forEach((trooper) => this.renderer.trooper(trooper));
  }

  createTrooper = (x: number, y: number, z = heliLane(1, 0)): void => {
    const trooper = window.game.container.get('paratrooper');
    trooper.x = x;
    trooper.y = y;
    trooper.z = z;
    this.troopers.push(trooper);
  }

  // The top of the highest stack a falling trooper would land on. In the 2D
  // view that is any stack at the same x, in 3D only the one below him.
  landingAt = ({ x, z }: Paratrooper): { surface: number, z: number } => {
    const stacks = new Map<number, number>();
    this.landed.filter((other) => other.x === x && (!this.isSpatial || other.z === z))
      .forEach((other) => stacks.set(other.z, (stacks.get(other.z) ?? 0) + 1));
    let highest = 0;
    let depth = z;
    stacks.forEach((count, stackZ) => {
      if (count > highest) [highest, depth] = [count, stackZ];
    });
    return { surface: this.canvas.groundY - highest * Paratrooper.HEIGHT, z: depth };
  }

  // Where a landed trooper should be, given the troopers below him.
  restingY = (trooper: Paratrooper): number => {
    const below = this.landed.filter((other) => other.x === trooper.x && other.z === trooper.z && other.landOrder < trooper.landOrder).length;
    return this.canvas.groundY - (below + 1) * Paratrooper.HEIGHT;
  }

  // Phew. Safely landed.
  land = (trooper: Paratrooper): void => {
    trooper.state = 'landed';
    trooper.landOrder = ++this.landCounter;
    this.sound.land();
  }

  // Oops... A trooper without chute hit the ground (or his comrades, who
  // won't survive that either).
  crash = (trooper: Paratrooper): void => {
    this.landed
      .filter((other) => other.x === trooper.x && (!this.isSpatial || other.z === trooper.z))
      .forEach((other) => this.kill(other, false));
    this.kill(trooper, false);
    this.sound.splat();
  }

  kill = (trooper: Paratrooper, playSound = true): void => {
    trooper.isGone = true;
    this.score.add(TrooperController.POINTS);
    this.effects.splat(trooper.x, trooper.y + Paratrooper.HEIGHT / 2, trooper.z);
    this.effects.popup(trooper.x, trooper.y - 20, `+${TrooperController.POINTS}`, trooper.z);
    if (playSound) {
      this.sound.splat();
    }
  }

  // If 4 troopers land on either side of the turret, they storm it!
  checkAssault = (): void => {
    const side = [this.landedLeft, this.landedRight].find((troopers) => troopers.length >= TrooperController.ASSAULT_SQUAD_SIZE);
    if (side) {
      this.startAssault(side);
    }
  }

  startAssault = (troopers: Paratrooper[]): void => {
    const center = this.canvas.centerX;
    const direction = Math.sign(troopers[0].x - center);
    // In 3D, watch it from the side where it happens.
    this.view.overviewHeading = -direction * 0.65;
    // Right next to the turret base.
    const edgeX = center + direction * (Turret.BASE_SIZE / 2 + Paratrooper.WIDTH / 2 + 2);
    const ground = this.canvas.groundY;
    const baseTop = this.turret.baseTop;

    // The ones closest to the turret go first. They form a human tower
    // against the base, and the last one climbs over them onto the turret.
    const distance = (t: Paratrooper): number => (this.isSpatial ? Math.hypot(t.x - center, t.z) : Math.abs(t.x - center));
    const squad = [...troopers]
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, TrooperController.ASSAULT_SQUAD_SIZE);

    squad.forEach((trooper, i) => {
      trooper.state = 'assault';
      const isLast = i === squad.length - 1;
      // Get off the stack (if standing on someone) and walk to the turret.
      const groundLevel = ground - Paratrooper.HEIGHT;
      trooper.waypoints = [{ x: trooper.x, y: groundLevel, z: trooper.z }, { x: edgeX, y: groundLevel, z: 0 }];
      trooper.waypoints.push(...(isLast
        ? [{ x: edgeX, y: baseTop - Paratrooper.HEIGHT, z: 0 }, { x: center + direction * 40, y: baseTop - Paratrooper.HEIGHT, z: 0 }]
        : [{ x: edgeX, y: ground - (i + 1) * Paratrooper.HEIGHT, z: 0 }]));
    });

    this.assault = { squad, step: 0 };
    this.state.setPhase('assault');
  }

  advanceAssault = (assault: Assault): void => {
    if (this.turret.isDestroyed) return;

    const trooper = assault.squad[assault.step];
    if (trooper.march()) {
      assault.step++;
    }

    // The last one made it onto the turret. Kaboom.
    if (assault.step >= assault.squad.length) {
      assault.squad.forEach((member) => (member.isGone = true));
      this.turret.destroy();
    }
  }

}
