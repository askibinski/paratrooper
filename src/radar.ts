import Canvas from "./canvas";
import FlightController from "./flight-controller";
import GameState from "./game-state";
import TrooperController from "./trooper-controller";
import type Turret from "./turret";
import ViewMode from "./view-mode";
import { CENTER_X, HALF_SIZE, SKY_RADIUS } from "./arena";
import { HALF_FIELD, lookHeading } from "./render/view-projection";

const SIZE = 260;
const MIDDLE = SIZE / 2;
const RADIUS = MIDDLE - 4;
const SCALE = RADIUS / SKY_RADIUS;

// The arena from above, turned so that up is where the gunner looks. More than
// half of it is always out of sight.
export default class Radar {

  private readonly element = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private frame = 0;

  constructor(
    readonly canvas: Canvas,
    readonly view: ViewMode,
    readonly state: GameState,
    readonly flightController: FlightController,
    readonly trooperController: TrooperController,
  ) {
    const ctx = this.element.getContext('2d');
    if (!ctx) throw new Error('Could not get a 2D context.');
    this.ctx = ctx;
    this.element.width = this.element.height = SIZE;
    this.element.className = 'radar';
    this.element.setAttribute('aria-hidden', 'true');
    this.element.style.opacity = '0';
    canvas.element.after(this.element);
  }

  draw = (turret: Turret): void => {
    const { view, state, ctx } = this;
    const isRunning = state.phase === 'playing' || state.phase === 'assault';
    const opacity = isRunning && !state.paused ? Math.max(0, (view.s - 0.8) / 0.2) : 0;
    this.element.style.opacity = String(opacity);
    if (opacity === 0) return;
    this.frame++;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.translate(MIDDLE, MIDDLE);
    ctx.beginPath();
    ctx.arc(0, 0, RADIUS, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fill();
    ctx.strokeStyle = Canvas.BLUE;
    ctx.lineWidth = 3;
    ctx.stroke();

    // What the player sees.
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, RADIUS, -Math.PI / 2 - HALF_FIELD, -Math.PI / 2 + HALF_FIELD);
    ctx.fillStyle = 'rgba(86, 250, 247, 0.16)';
    ctx.fill();

    ctx.rotate(-lookHeading(view));
    this.drawHalves();
    this.drawContacts();
    ctx.fillStyle = Canvas.PINK;
    ctx.fillRect(-6, -6, 12, 12);
    this.warn(turret);
  }

  // Four troopers on one half storm the turret. The halves are those of the 2D
  // view, separated by the line on the ground.
  private drawHalves(): void {
    const { ctx } = this;
    const { landedLeft, landedRight } = this.trooperController;
    const half = HALF_SIZE * SCALE;
    [landedLeft.length, landedRight.length].forEach((count, i) => {
      const x = i === 0 ? -half : 0;
      if (count >= TrooperController.ASSAULT_SQUAD_SIZE - 1) {
        ctx.fillStyle = `rgba(254, 82, 252, ${this.frame % 40 < 20 ? 0.5 : 0.25})`;
        ctx.fillRect(x, -half, half, 2 * half);
      }
    });
    ctx.strokeStyle = 'rgba(86, 250, 247, 0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-half, -half, 2 * half, 2 * half);
    ctx.beginPath();
    ctx.moveTo(0, -half);
    ctx.lineTo(0, half);
    ctx.stroke();
  }

  private drawContacts(): void {
    const { ctx } = this;
    const dot = (x: number, z: number, size: number, color: string, isRound = false): void => {
      const [px, py] = [(x - CENTER_X) * SCALE, z * SCALE];
      if (Math.hypot(px, py) > RADIUS - 4) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      if (isRound) ctx.arc(px, py, size / 2, 0, 2 * Math.PI);
      else ctx.rect(px - size / 2, py - size / 2, size, size);
      ctx.fill();
    };
    const { helis, jets, bombs } = this.flightController;
    this.trooperController.troopers.forEach((t) => dot(t.x, t.z, t.state === 'falling' ? 7 : 9, Canvas.BLUE, t.state === 'falling'));
    helis.filter((heli) => !heli.isExploding).forEach((heli) => dot(heli.centerX, heli.z, 10, Canvas.WHITE));
    jets.forEach((jet) => dot(jet.centerX, jet.z, 12, Canvas.PINK));
    if (this.frame % 12 < 8) bombs.forEach((bomb) => dot(bomb.x, bomb.z, 13, Canvas.PINK, true));
  }

  // A bomb is on its way: the edge of the radar blinks.
  private warn(turret: Turret): void {
    if (turret.isDestroyed || this.flightController.bombs.length === 0 || this.frame % 12 >= 6) return;
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(0, 0, RADIUS, 0, 2 * Math.PI);
    ctx.strokeStyle = Canvas.PINK;
    ctx.lineWidth = 5;
    ctx.stroke();
  }

}
