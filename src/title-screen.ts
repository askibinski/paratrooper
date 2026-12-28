import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import GameState from "./game-state";
import Sound from "./sound";
import PcSpeaker from "./pc-speaker";
import { LOGO, LOGO_WIDTH } from "./logo";

// The title appears like in the original: letter by letter, in silence. Then
// the tune plays, and only after that you can read how to play.
export default class TitleScreen {

  static readonly TOP = 80;
  // In ticks of the PC timer.
  static readonly LETTER_TICKS = 4;
  static readonly TUNE_TICK = 45;
  static readonly FRAMES_PER_TICK = 60 * PcSpeaker.TICK;
  static readonly BLINK_FRAMES = 30;

  private hasAskedTune = false;
  // Frame in which the intro ended.
  private introEnd: number | null = null;

  constructor(readonly canvas: Canvas, readonly state: GameState, readonly sound: Sound, readonly renderer: GameRenderer) { }

  get isIntro(): boolean {
    return this.introEnd === null;
  }

  // Blinking "press start", like it's 1982.
  get isBlinkOn(): boolean {
    return Math.floor((this.state.phaseFrames - (this.introEnd ?? 0)) / TitleScreen.BLINK_FRAMES) % 2 === 0;
  }

  private get tick(): number {
    return (this.state.phaseFrames - 1) / TitleScreen.FRAMES_PER_TICK;
  }

  run = (): void => {
    if (this.tick < TitleScreen.TUNE_TICK) return;
    this.askTune();
    // Without sound, there is nothing to wait for.
    if (this.isIntro && !this.sound.isTuneHeard) this.introEnd = this.state.phaseFrames;
  }

  // The game starts. That may be the first moment the browser allows sound.
  leave = (): void => this.askTune();

  drawLogo = (): void => {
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
