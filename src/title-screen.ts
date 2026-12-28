import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import GameState from "./game-state";
import Sound from "./sound";
import PcSpeaker from "./pc-speaker";
import { LOGO, LOGO_WIDTH } from "./logo";

// First there is only a start button, because browsers don't allow sound before
// a click or key. Then the title appears like in the original: letter by letter,
// in silence. Then the tune plays, and only after that you can read how to play.
export default class TitleScreen {

  static readonly TOP = 80;
  // In ticks of the PC timer.
  static readonly LETTER_TICKS = 4;
  static readonly TUNE_TICK = 45;
  static readonly FRAMES_PER_TICK = 60 * PcSpeaker.TICK;
  static readonly BLINK_FRAMES = 30;
  // A double click on the start button shouldn't skip the intro.
  static readonly MIN_FRAMES = 30;

  private readonly button = document.querySelector<HTMLButtonElement>('#start');
  private hasAskedTune = false;
  // Frame in which the intro started.
  private introStart: number | null = null;
  // Frame in which the intro ended.
  private introEnd: number | null = null;

  constructor(readonly canvas: Canvas, readonly state: GameState, readonly sound: Sound, readonly renderer: GameRenderer) {
    this.button?.addEventListener('click', this.begin);
  }

  // Whether the start button is still there.
  get isWaiting(): boolean {
    return this.introStart === null;
  }

  get canLeave(): boolean {
    return this.introStart !== null && this.state.phaseFrames - this.introStart >= TitleScreen.MIN_FRAMES;
  }

  get isIntro(): boolean {
    return this.introEnd === null;
  }

  // Blinking "press start", like it's 1982.
  get isBlinkOn(): boolean {
    return Math.floor((this.state.phaseFrames - (this.introEnd ?? 0)) / TitleScreen.BLINK_FRAMES) % 2 === 0;
  }

  private get tick(): number {
    return (this.state.phaseFrames - (this.introStart ?? 0) - 1) / TitleScreen.FRAMES_PER_TICK;
  }

  begin = (): void => {
    if (!this.isWaiting) return;
    this.introStart = this.state.phaseFrames;
    this.hideButton();
  }

  hideButton = (): void => {
    if (this.button) this.button.hidden = true;
  }

  run = (): void => {
    if (this.isWaiting || this.tick < TitleScreen.TUNE_TICK) return;
    this.askTune();
    // Without sound, there is nothing to wait for.
    if (this.isIntro && !this.sound.isTuneHeard) this.introEnd = this.state.phaseFrames;
  }

  // The game starts. That may be the first moment the browser allows sound.
  leave = (): void => this.askTune();

  drawLogo = (): void => {
    if (this.isWaiting) return;
    const count = Math.floor(this.tick / TitleScreen.LETTER_TICKS) + 1;
    const left = this.canvas.centerX - LOGO_WIDTH / 2;
    LOGO.slice(0, count).forEach(({ sprite, x }) => this.renderer.sprite(sprite, left + x, TitleScreen.TOP));
  }

  private askTune(): void {
    if (this.hasAskedTune) return;
    this.hasAskedTune = true;
    this.sound.theme();
  }

}
