import Canvas from "../../canvas";
import type { GameRenderer } from "../renderer";
import { drawSprite, type Sprite } from "../sprite";
import Bullet from "../../bullet";
import type Barrel from "../../barrel";
import Heli, { HELI_PARTS, HELI_PART_CENTERS, HeliPart } from "../../heli";
import Jet, { JET_COLORS, JET_SPRITE } from "../../jet";
import Bomb from "../../bomb";
import Paratrooper from "../../paratrooper";
import Turret from "../../turret";
import Effects, { Particle, Popup } from "../../effects";

// The original 2D canvas drawing code, moved here from the entities without
// changing what is drawn. It is the fallback without WebGL.
export default class CanvasRenderer implements GameRenderer {

  private readonly ctx: CanvasRenderingContext2D;

  constructor(readonly canvas: Canvas) {
    const ctx = canvas.element.getContext('2d');
    if (!ctx) {
      throw new Error('Could not get a 2D context.');
    }
    this.ctx = ctx;
  }

  // Clear the canvas with the background color.
  // Only the 2D view.
  readonly hasDepth = false;
  setView = (): void => undefined;
  resync = (): void => undefined;
  // The canvas is already painted; the pause screen is only drawn once.
  undim = (): void => undefined;

  beginFrame = (): void => {
    this.ctx.fillStyle = Canvas.BLACK;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  // Everything is already on the canvas.
  present = (): void => { }

  text = (text: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left', color = Canvas.WHITE, baseline: CanvasTextBaseline = 'top'): void => {
    this.ctx.fillStyle = color;
    this.ctx.font = `${size}px ${Canvas.FONT}`;
    this.ctx.textAlign = align;
    this.ctx.textBaseline = baseline;
    this.ctx.fillText(text, x, y);
  }

  sprite = (sprite: Sprite, x: number, y: number): void => drawSprite(this.ctx, sprite, x, y);

  dim = (alpha: number): void => {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = Canvas.BLACK;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
  }

  banner = (text: string, alpha: number): void => {
    this.ctx.save();
    this.ctx.globalAlpha = alpha;
    this.text(text, this.canvas.centerX, this.canvas.height * 0.4, 128, 'center', Canvas.BLUE, 'middle');
    this.ctx.restore();
  }

  bullet = (bullet: Bullet): void => {
    const size = Bullet.SIZE;
    this.ctx.fillStyle = Canvas.WHITE;
    this.ctx.fillRect(bullet.x - size / 2, bullet.y - size / 2, size, size);
  }

  barrel = (barrel: Barrel): void => {
    const ctx = this.ctx;
    const { pivotX, pivotY, twh } = barrel.turret;
    // Barrel width.
    const bw = Math.round(twh / 3);

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(barrel.position * Math.PI);
    ctx.fillStyle = Canvas.BLUE;
    ctx.fillRect(-bw / 2, -twh, bw, twh);
    ctx.restore();
  }

  particle = (p: Particle): void => {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    ctx.restore();
  }

  popup = (popup: Popup): void => {
    this.ctx.save();
    this.ctx.globalAlpha = Math.max(0, popup.life / Effects.POPUP_LIFE);
    this.text(popup.text, popup.x, popup.y, 40, 'center', Canvas.WHITE, 'middle');
    this.ctx.restore();
  }

  bomb = (bomb: Bomb): void => {
    const ctx = this.ctx;
    ctx.fillStyle = Canvas.WHITE;
    ctx.beginPath();
    ctx.arc(bomb.x, bomb.y, Bomb.RADIUS, 0, 2 * Math.PI);
    ctx.fill();

    // A blinking fuse, so it stands out.
    ctx.fillStyle = bomb.frame % 20 < 10 ? Canvas.PINK : Canvas.BLUE;
    ctx.beginPath();
    ctx.arc(bomb.x, bomb.y, Bomb.RADIUS / 2, 0, 2 * Math.PI);
    ctx.fill();
  }

  jet = (jet: Jet): void => {
    const ctx = this.ctx;
    const size = Jet.PIXEL_SIZE;
    const top = jet.y - (JET_SPRITE.length * size) / 2;

    // Drawn facing left; mirrored for jets coming from the left.
    ctx.save();
    if (jet.direction === -1) {
      ctx.translate(jet.x, 0);
      ctx.scale(-1, 1);
      ctx.translate(-jet.x, 0);
    }

    JET_SPRITE.forEach((row, rowIndex) => {
      // Draw every run of the same color as one rectangle.
      for (let col = 0; col < row.length; col++) {
        const color = JET_COLORS[row[col]];
        if (!color) continue;

        const runStart = col;
        while (row[col + 1] === row[runStart]) col++;
        ctx.fillStyle = color;
        ctx.fillRect(jet.x + runStart * size, top + rowIndex * size, (col - runStart + 1) * size, size);
      }
    });

    ctx.restore();
  }

  heli = (heli: Heli): void => {
    const ctx = this.ctx;

    // Mirror the heli around the y-axis (for helis coming from the left).
    ctx.save();
    if (heli.direction === -1) {
      ctx.translate(heli.startX, heli.startY);
      ctx.scale(-1, 1);
      ctx.translate(-heli.startX, -heli.startY);
    }
    HELI_PARTS.forEach((part, i) => this.heliPart(heli, part, i));
    ctx.restore();
  }

  // A wrapper around every item part which needs to be drawn, containing logic
  // for the explosion.
  private heliPart = (heli: Heli, name: HeliPart, i: number): void => {
    const ctx = this.ctx;
    const x = !heli.isExploding ? heli.startX : heli.startX + heli.direction * (heli.speed * heli.multipliers[i]);
    const y = !heli.isExploding ? heli.startY : heli.startY + (heli.frameSinceExplosion * heli.frameSinceExplosion * heli.multipliers[i]);
    const centerX = x + Heli.SCALE * HELI_PART_CENTERS[name][0];
    const centerY = y + Heli.SCALE * HELI_PART_CENTERS[name][1];

    ctx.save();
    if (heli.isExploding) {
      ctx.translate(centerX, centerY);
      ctx.rotate(heli.explodeRotateDirections[i] * heli.tailRotation / 2 * Math.PI);
      ctx.translate(-centerX, -centerY);
    }
    this.drawHeliPart(heli, name, x, y, centerX, centerY);
    ctx.restore();
  }

  // Draws a straight line, the building block of most heli parts.
  private line = (color: string, width: number, points: [number, number][]): void => {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.lineWidth = Heli.SCALE * width;
    ctx.beginPath();
    points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
  }

  private bodyPath = (x: number, y: number): void => {
    const ctx = this.ctx;
    const s = Heli.SCALE;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (s * 50), y - (s * 50));
    ctx.lineTo(x + (s * 150), y - (s * 50));
    ctx.lineTo(x + (s * 200), y);
    ctx.lineTo(x + (s * 150), y + (s * 50));
    ctx.lineTo(x + (s * 50), y + (s * 50));
    ctx.closePath();
  }

  // The core part of drawing an item part.
  private drawHeliPart = (heli: Heli, name: HeliPart, x: number, y: number, centerX: number, centerY: number): void => {
    const ctx = this.ctx;
    const s = Heli.SCALE;

    switch (name) {
      case 'tail-long':
        this.line(Canvas.WHITE, 15, [[x + (s * 150), y - (s * 15)], [x + (s * (150 + Heli.TAIL_LENGTH)), y - (s * 15)]]);
        break;
      case 'tail-short':
        this.line(Canvas.WHITE, 20, [[x + (s * 150), y], [x + (s * 270), y]]);
        break;
      case 'heli-body':
        ctx.fillStyle = Canvas.BLACK;
        this.bodyPath(x, y);
        ctx.fill();
        break;
      case 'heli-body-stroke':
        ctx.strokeStyle = Canvas.WHITE;
        ctx.lineWidth = s * 10;
        this.bodyPath(x, y);
        ctx.stroke();
        break;
      case 'heli-body-window':
        ctx.fillStyle = Canvas.WHITE;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (s * 50), y - (s * 50));
        ctx.lineTo(x + (s * 125), y - (s * 50));
        ctx.lineTo(x + (s * 75), y);
        ctx.closePath();
        ctx.fill();
        break;
      case 'rotor-connection':
        this.line(Canvas.WHITE, 15, [[x + (s * 100), y - (s * 50)], [x + (s * 100), y - (s * 80)]]);
        break;
      case 'top-rotor-left':
        this.line(Canvas.PINK, 15, [[x + (s * 100), y - (s * 80)], [x + (s * 100) - (s * heli.rotorBladeLength), y - (s * 80)]]);
        break;
      case 'top-rotor-right':
        this.line(Canvas.PINK, 15, [[x + (s * 100), y - (s * 80)], [x + (s * 100) + (s * heli.rotorBladeLength), y - (s * 80)]]);
        break;
      case 'landing-gear-left':
        this.line(Canvas.WHITE, 15, [[x + (s * 50), y + (s * 50)], [x + (s * 50), y + (s * 85)]]);
        break;
      case 'landing-gear-right':
        this.line(Canvas.WHITE, 15, [[x + (s * 150), y + (s * 50)], [x + (s * 150), y + (s * 85)]]);
        break;
      case 'landing-gear-bar':
        this.line(Canvas.BLUE, 10, [[x - (s * 20), y + (s * 65)], [x, y + (s * 85)], [x + (s * 210), y + (s * 85)]]);
        break;
      case 'tail-rotor':
        // When exploding, heliPart() already rotates this part.
        if (!heli.isExploding) {
          ctx.translate(centerX, centerY);
          ctx.rotate(-heli.tailRotation * Math.PI);
          ctx.translate(-centerX, -centerY);
        }
        this.line(Canvas.PINK, 15, [[x + (s * 330), y + (s * 10)], [x + (s * 330), y - (s * 40)]]);
        break;
    }
  }

  trooper = (trooper: Paratrooper): void => {
    this.soldier(trooper);
    if (trooper.state === 'falling' && trooper.chute === 'open') {
      this.parachute(trooper);
    }
  }

  private parachute = (trooper: Paratrooper): void => {
    const ctx = this.ctx;
    const canopy = trooper.y - Paratrooper.CHUTE_OFFSET;
    const lineOffset = Paratrooper.CHUTE_RADIUS - (Paratrooper.CHUTE_LINE_WIDTH / 2);

    // Lines.
    ctx.strokeStyle = Canvas.PINK;
    ctx.lineWidth = Paratrooper.CHUTE_LINE_WIDTH;
    ctx.beginPath();
    ctx.moveTo(trooper.x - lineOffset, canopy);
    ctx.lineTo(trooper.x, trooper.y + 2);
    ctx.lineTo(trooper.x + lineOffset, canopy);
    ctx.stroke();

    // The chute.
    ctx.fillStyle = Canvas.BLUE;
    ctx.beginPath();
    ctx.arc(trooper.x, canopy, Paratrooper.CHUTE_RADIUS, Math.PI, 0);
    ctx.fill();
  }

  private soldier = (trooper: Paratrooper): void => {
    const ctx = this.ctx;
    const h = Paratrooper.HEAD_SIZE;
    const { x, y } = trooper;

    // Head.
    ctx.fillStyle = Canvas.WHITE;
    ctx.fillRect(x - h / 2, y, h, h);

    ctx.fillStyle = Canvas.BLUE;
    // Body.
    ctx.fillRect(x - h / 2, y + h, h, 1.5 * h);
    // Arms.
    ctx.fillRect(x - h, y + h, h / 2, h / 2);
    ctx.fillRect(x + h / 2, y + h, h / 2, h / 2);
    // Legs.
    ctx.fillRect(x - h, y + 2.5 * h, h / 2, 1.5 * h);
    ctx.fillRect(x + h / 2, y + 2.5 * h, h / 2, 1.5 * h);
  }

  turret = (turret: Turret): void => {
    if (turret.isDestroyed) {
      this.rubble(turret);
    }
    else {
      this.base(turret);
      this.turretBaseTop(turret);
      this.turretBaseBottom(turret);
      this.turretBasePivot(turret);
    }
    this.floor();
  }

  private floor = (): void => {
    const ctx = this.ctx;
    ctx.fillStyle = Canvas.BLACK;
    ctx.fillRect(0, this.canvas.groundY, this.canvas.width, Canvas.HUD_HEIGHT);
    ctx.strokeStyle = Canvas.BLUE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, this.canvas.groundY);
    ctx.lineTo(this.canvas.width, this.canvas.groundY);
    ctx.stroke();
  }

  // Base.
  private base = (turret: Turret): void => {
    this.ctx.fillStyle = Canvas.WHITE;
    this.ctx.fillRect(turret.baseLeft, turret.baseTop, Turret.BASE_SIZE, Turret.BASE_SIZE);
  }

  // What's left of the base after it blew up.
  private rubble = (turret: Turret): void => {
    const ctx = this.ctx;
    ctx.fillStyle = Canvas.WHITE;
    ctx.beginPath();
    ctx.moveTo(turret.baseLeft, this.canvas.groundY);
    ctx.lineTo(turret.baseLeft + 30, this.canvas.groundY - 60);
    ctx.lineTo(turret.baseLeft + 70, this.canvas.groundY - 40);
    ctx.lineTo(this.canvas.centerX, this.canvas.groundY - 90);
    ctx.lineTo(turret.baseRight - 60, this.canvas.groundY - 30);
    ctx.lineTo(turret.baseRight - 25, this.canvas.groundY - 70);
    ctx.lineTo(turret.baseRight, this.canvas.groundY);
    ctx.closePath();
    ctx.fill();
  }

  // Turret base top (the rounded part).
  private turretBaseTop = (turret: Turret): void => {
    this.ctx.fillStyle = Canvas.PINK;
    this.ctx.beginPath();
    this.ctx.arc(turret.pivotX, turret.pivotY, turret.twh / 2, Math.PI, 0);
    this.ctx.fill();
  }

  // Turret base (square part).
  private turretBaseBottom = (turret: Turret): void => {
    this.ctx.fillStyle = Canvas.PINK;
    this.ctx.fillRect(turret.pivotX - turret.twh / 2, turret.pivotY, turret.twh, turret.twh);
  }

  // The pivot point.
  private turretBasePivot = (turret: Turret): void => {
    this.ctx.fillStyle = Canvas.BLUE;
    this.ctx.beginPath();
    this.ctx.arc(turret.pivotX, turret.pivotY, turret.twh / 8, 0, 2 * Math.PI);
    this.ctx.fill();
  }

}
