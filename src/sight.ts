import Canvas from "./canvas";
import type Gunner from "./gunner";
import ViewMode from "./view-mode";
import GameState from "./game-state";

const MARKUP = `
  <g data-sight="crosshair" fill="none" stroke-width="4">
    <path d="M-34 0H-12M12 0H34M0 -34V-12M0 12V34" />
    <circle r="3" stroke="none" />
  </g>
  <circle data-sight="lead" fill="none" stroke-width="4" r="13" />
  <g data-sight="help">
    <rect x="130" y="1056" width="1340" height="52" fill="${Canvas.BLACK}" />
    <text fill="${Canvas.WHITE}" x="800" y="1092" text-anchor="middle" font-size="32">MOUSE/ARROWS aim · BUTTON/SPACE fire · aim at the ring · V 2D view</text>
  </g>
`;

// Crosshair and lead marker, over the canvas. They move every frame, and the
// text layer of the renderer isn't meant for that.
export default class Sight {

  // Frames the controls are explained.
  static readonly HELP_FRAMES = 240;

  private readonly svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly crosshair: SVGElement;
  private readonly lead: SVGElement;
  private readonly help: SVGElement;
  private helpFrames = 0;

  constructor(readonly canvas: Canvas, readonly view: ViewMode, readonly state: GameState) {
    this.svg.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height}`);
    this.svg.setAttribute('class', 'sight');
    this.svg.setAttribute('aria-hidden', 'true');
    this.svg.innerHTML = MARKUP;
    canvas.element.after(this.svg);
    this.crosshair = this.part('crosshair');
    this.lead = this.part('lead');
    this.help = this.part('help');
    this.lead.setAttribute('stroke', Canvas.PINK);
    this.help.setAttribute('font-family', Canvas.FONT);
    this.svg.style.opacity = '0';
  }

  private part(name: string): SVGElement {
    const element = this.svg.querySelector<SVGElement>(`[data-sight="${name}"]`);
    if (!element) throw new Error(`The sight has no ${name}.`);
    return element;
  }

  // Show the controls again.
  announce = (): void => {
    this.helpFrames = Sight.HELP_FRAMES;
  }

  draw = (gunner: Gunner): void => {
    const { view, state } = this;
    // Appears at the end of the camera move.
    const opacity = state.isPlaying && !state.paused ? Math.max(0, (view.s - 0.8) / 0.2) : 0;
    this.svg.style.opacity = String(opacity);
    this.canvas.element.classList.toggle('gunner', view.isGunner && state.isPlaying && !state.paused);
    if (opacity === 0) return;

    const { crosshair, lead, isTooLow } = gunner;
    this.crosshair.setAttribute('transform', `translate(${crosshair.x} ${crosshair.y})`);
    // Below the reach of the barrel.
    this.crosshair.setAttribute('stroke', isTooLow ? '#666666' : Canvas.WHITE);
    this.crosshair.setAttribute('fill', isTooLow ? '#666666' : Canvas.WHITE);
    this.lead.style.display = lead && view.isGunner ? '' : 'none';
    if (lead) this.lead.setAttribute('transform', `translate(${lead.x} ${lead.y})`);
    if (view.isGunner && this.helpFrames > 0) this.helpFrames--;
    this.help.style.display = this.helpFrames > 0 ? '' : 'none';
  }

}
