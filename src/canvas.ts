// The playfield: its size, its palette and the DOM element it is shown in. All
// drawing is done by a GameRenderer (see src/render), which owns the context.
export default class Canvas {

  static readonly WHITE = '#ffffff';
  static readonly PINK = '#fe52fc';
  static readonly BLACK = '#000000';
  static readonly BLUE = '#56faf7';

  // The strip at the bottom of the canvas which shows the score.
  static readonly HUD_HEIGHT = 80;
  static readonly FONT = 'Courier, monospace';

  element: HTMLCanvasElement;
  width: number;
  height: number;

  constructor() {
    const element = document.querySelector<HTMLCanvasElement>('#paratrooper');
    if (!element) {
      throw new Error('Could not find the #paratrooper canvas.');
    }

    this.element = element;
    this.width = element.width;
    this.height = element.height;
  }

  // The y coordinate of the ground everything lands on.
  get groundY(): number {
    return this.height - Canvas.HUD_HEIGHT;
  }

  get centerX(): number {
    return this.width / 2;
  }

  // Shake the canvas element (CSS animation), e.g. for big explosions.
  shake = (): void => {
    this.element.classList.remove('shake');
    // Force a reflow so the animation restarts.
    void this.element.offsetWidth;
    this.element.classList.add('shake');
  }

  stopShake = (): void => {
    this.element.classList.remove('shake');
  }

}
