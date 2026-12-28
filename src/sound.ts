import { BLAST, BOMB, FINALE, SHOT, THEME, TURRET_BLAST, TURRET_TICKS } from "./original-sounds";
import PcSpeaker from "./pc-speaker";
import { isTyping } from "./utils";

// What you hear and when. Synthesized with the Web Audio API (no audio files needed).
export default class Sound {

  static readonly STORAGE_KEY = 'paratrooper-muted';

  muted: boolean;
  private output: PcSpeaker | null = null;
  private isThemeWaiting = false;
  private isHeld = false;
  private button: HTMLButtonElement | null;

  constructor() {
    this.muted = this.loadMuted();
    this.button = document.querySelector<HTMLButtonElement>('#sound');
    this.button?.addEventListener('click', () => {
      this.toggle();
      this.button?.blur();
    });
    this.updateButton();

    // Most browsers only allow audio after a user gesture, but it's worth a try.
    this.unlock();
    window.addEventListener('keydown', this.handleKey);
    window.addEventListener('pointerdown', this.unlock);
    // Touching only counts as a gesture when the finger is lifted.
    window.addEventListener('click', this.unlock);
  }

  handleKey = (e: KeyboardEvent): void => {
    this.unlock();
    if (e.code === 'KeyM' && !e.repeat && !isTyping()) {
      this.toggle();
    }
  }

  toggle = (): void => {
    this.muted = !this.muted;
    this.output?.mute(this.muted);
    try {
      localStorage.setItem(Sound.STORAGE_KEY, this.muted ? '1' : '0');
    } catch (e) {
      // Storage might be unavailable (e.g. private mode), that's fine.
    }
    this.updateButton();
  }

  // The tune of the title screen. As long as the browser doesn't allow sound,
  // it waits for that.
  theme = (): void => {
    this.isThemeWaiting = true;
    this.playTheme();
  }

  get isTuneHeard(): boolean {
    return !this.muted && !!this.speaker()?.isPlaying('tune');
  }

  shoot = (): void => {
    this.isThemeWaiting = false;
    this.speaker()?.stop('tune');
    this.speaker()?.play('shot', SHOT);
  }

  explosion = (): void => this.speaker()?.play('blast', BLAST);
  bombDrop = (): void => this.speaker()?.play('bomb', BOMB);
  bombsGone = (): void => this.speaker()?.stop('bomb');

  // The turret explodes, and that's the end of the game.
  turretExplosion = (): void => {
    this.silence();
    this.speaker()?.play('turret', TURRET_BLAST);
    this.speaker()?.play('tune', FINALE, TURRET_TICKS);
  }

  silence = (): void => {
    this.isThemeWaiting = false;
    this.speaker()?.stop('shot', 'blast', 'bomb', 'turret', 'tune');
  }

  // The clock of the speaker stands still when that of the game does.
  hold = (isHeld: boolean): void => {
    if (isHeld === this.isHeld) return;
    this.isHeld = isHeld;
    const ctx = this.output?.ctx;
    if (!(ctx instanceof AudioContext)) return;
    void (isHeld ? ctx.suspend() : ctx.resume());
  }

  private playTheme = (): void => {
    const speaker = this.speaker();
    if (!speaker || !this.isThemeWaiting) return;
    this.isThemeWaiting = false;
    speaker.play('tune', THEME);
  }

  private loadMuted(): boolean {
    try {
      return localStorage.getItem(Sound.STORAGE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  private updateButton(): void {
    if (this.button) {
      this.button.textContent = this.muted ? 'Sound: off' : 'Sound: on';
    }
  }

  private unlock = (): void => {
    try {
      if (!this.output) {
        const ctx = new AudioContext();
        this.output = new PcSpeaker(ctx);
        this.output.mute(this.muted);
        ctx.addEventListener('statechange', this.playTheme);
      }
      const { ctx } = this.output;
      if (ctx instanceof AudioContext && ctx.state === 'suspended' && !this.isHeld) void ctx.resume();
    } catch (e) {
      // No Web Audio support: play silently.
      this.output = null;
    }
  }

  private speaker(): PcSpeaker | null {
    return this.output?.ctx.state === 'running' ? this.output : null;
  }

}
