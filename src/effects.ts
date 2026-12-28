import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import { depthRandom } from "./depth";

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface Popup {
  x: number;
  y: number;
  z: number;
  text: string;
  life: number;
}

interface ExplosionOptions {
  count?: number;
  speed?: number;
  size?: number;
  life?: number;
  colors?: string[];
  // Depth, invisible in the 2D view.
  z?: number;
}

// Particle effects for explosions and unfortunate landings.
export default class Effects {

  static readonly GRAVITY = 0.2;
  static readonly POPUP_LIFE = 50;

  particles: Particle[] = [];
  popups: Popup[] = [];

  constructor(readonly canvas: Canvas, readonly renderer: GameRenderer) { }

  explode = (x: number, y: number, options: ExplosionOptions = {}): void => {
    const {
      count = 30,
      speed = 6,
      size = 8,
      life = 60,
      colors = [Canvas.WHITE, Canvas.PINK, Canvas.BLUE],
      z = 0,
    } = options;

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * 2 * Math.PI;
      const velocity = speed * (0.3 + Math.random() * 0.7);
      const particleLife = Math.round(life * (0.5 + Math.random() * 0.5));
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(angle) * velocity,
        // A bit of an upwards bias looks more dramatic.
        vy: Math.sin(angle) * velocity - speed / 3,
        vz: (depthRandom() * 2 - 1) * speed / 2,
        life: particleLife,
        maxLife: particleLife,
        size: size * (0.5 + Math.random() * 0.5),
        color: colors[i % colors.length],
      });
    }
  }

  splat = (x: number, y: number, z = 0): void => {
    this.explode(x, y, { count: 14, speed: 3, size: 6, life: 45, colors: [Canvas.PINK, Canvas.WHITE], z });
  }

  // A floating text, e.g. the points scored.
  popup = (x: number, y: number, text: string, z = 0): void => {
    this.popups.push({ x, y, z, text, life: Effects.POPUP_LIFE });
  }

  reset = (): void => {
    this.particles = [];
    this.popups = [];
  }

  run = (): void => {
    const ground = this.canvas.groundY;

    this.particles.forEach((p) => {
      p.vy += Effects.GRAVITY;
      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;
      // Bounce a little on the ground.
      if (p.y > ground - p.size) {
        p.y = ground - p.size;
        p.vy *= -0.3;
        p.vx *= 0.6;
      }
      p.life--;
      this.renderer.particle(p);
    });

    this.popups.forEach((popup) => {
      popup.y -= 1.5;
      popup.life--;
      this.renderer.popup(popup);
    });

    this.particles = this.particles.filter((p) => p.life > 0);
    this.popups = this.popups.filter((popup) => popup.life > 0);
  }

}
