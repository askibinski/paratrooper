import type { GameRenderer } from "./render/renderer";
import Canvas from "./canvas";
import GameState from "./game-state";
import Highscores from "./highscores";
import Score from "./score";
import Sound from "./sound";
import TitleScreen from "./title-screen";
import type ViewMode from "./view-mode";
import { isTyping } from "./utils";

// Pause screen, game over screen and highscores.
export default class Overlay {

  // Frames the explosion plays before the game over screen.
  static readonly EXPLOSION_FRAMES = 150;
  // Frames "GAME OVER" is shown before the highscore form.
  static readonly GAME_OVER_FRAMES = 120;

  static readonly INSTRUCTIONS = [
    'LEFT/RIGHT  aim',
    'UP/SPACE    shoot (costs 1 point)',
    'DOWN        stop turning',
    'P/ESC       pause    M  sound',
    '',
    'Helicopter 10 · Jet 10 · Bomb 30',
    'Trooper 5 · Shoot a chute and he falls,',
    'taking anyone below him along.',
    '',
    'If 4 troopers land on one side,',
    'they storm the turret. Bombs too.',
    '',
    'Touch: tap left/right to aim,',
    'the middle to shoot.',
  ];

  // In the 3D view.
  static readonly GUNNER_INSTRUCTIONS = [
    'LEFT/RIGHT  turn around',
    'UP/DOWN     aim higher/lower',
    'SPACE       shoot (costs 1 point)',
    'P/ESC pause   M sound   V 2D view',
    '',
    'Helicopter 10 · Jet 10 · Bomb 30',
    'Trooper 5 · Shoot a chute and he falls,',
    'taking anyone below him along.',
    '',
    'They come from all sides: watch the',
    'radar. If 4 troopers land on one half,',
    'they storm the turret. Bombs too.',
    '',
    'Aim ahead of whatever moves.',
  ];

  private wrapper: HTMLElement;
  private form: HTMLFormElement | null = null;
  private table: HTMLElement | null = null;

  constructor(readonly canvas: Canvas, readonly state: GameState, readonly highscores: Highscores, readonly score: Score, readonly sound: Sound, readonly renderer: GameRenderer, readonly view: ViewMode, readonly title: TitleScreen) {
    this.wrapper = document.getElementById('highscores') ?? document.body;

    this.bindButton('#instructions', this.togglePause);
    this.bindButton('#restart', () => window.game.restart());

    window.addEventListener('keydown', this.handleKey);
    this.canvas.element.addEventListener('pointerdown', this.start);
    // Pause when the player switches tabs.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state.canPause) {
        this.state.paused = true;
        // The game loop doesn't run in the background.
        this.sound.hold(true);
      }
    });
  }

  bindButton = (selector: string, callback: () => void): void => {
    const button = document.querySelector<HTMLButtonElement>(selector);
    button?.addEventListener('click', () => {
      callback();
      // Otherwise the space bar would "click" the button again.
      button.blur();
    });
  }

  handleKey = (e: KeyboardEvent): void => {
    // Holding a toggle key shouldn't flicker it.
    if (isTyping() || e.repeat) return;

    switch (e.code) {
      case 'Space':
      case 'Enter':
      case 'ArrowUp':
        if (this.state.phase === 'title') {
          e.preventDefault();
          this.start();
        }
        break;
      case 'KeyP':
      case 'Escape':
        this.togglePause();
        break;
      case 'KeyR':
        if (this.state.phase === 'over') {
          window.game.restart();
        }
        break;
    }
  }

  togglePause = (): void => {
    if (!this.state.canPause) return;
    this.state.paused = !this.state.paused;
  }

  // First show the title, then leave it.
  start = (): void => {
    if (this.state.phase !== 'title') return;
    if (this.title.isWaiting) {
      this.title.begin();
    }
    else if (this.title.canLeave) {
      this.state.setPhase('playing');
      this.title.leave();
    }
  }

  reset = (): void => {
    this.form = null;
    this.table = null;
    this.wrapper.replaceChildren();
    // The restart button also works before the title.
    this.title.hideButton();
  }

  run = (): void => {
    if (this.state.phase === 'destroyed' && this.state.phaseFrames >= Overlay.EXPLOSION_FRAMES) {
      this.state.setPhase('over');
    }

    if (this.state.phase === 'title') {
      this.drawTitle();
    }

    if (this.state.phase === 'over') {
      this.drawGameOver();
    }
  }

  // Drawn once on top of the frozen game, and again for the other view.
  drawPause = (): void => {
    this.renderer.undim();
    this.drawInstructions('PAUSED', 'Press P to continue');
    this.renderer.present();
  }

  drawTitle = (): void => {
    this.title.run();
    if (this.title.isIntro) this.renderer.dim(1);
    else this.drawInstructions('', this.title.isBlinkOn ? 'Press SPACE or tap to start' : '');
    this.title.drawLogo();
  }

  drawInstructions = (title: string, footer: string): void => {
    this.renderer.dim(0.8);
    const { centerX } = this.canvas;
    this.renderer.text(title, centerX, 80, 128, 'center', Canvas.PINK);
    // Left aligned, so the (monospace) columns line up.
    const lines = this.view.target === 'gunner' ? Overlay.GUNNER_INSTRUCTIONS : Overlay.INSTRUCTIONS;
    lines.forEach((line, i) => {
      this.renderer.text(line, 340, 260 + i * 56, 44);
    });
    this.renderer.text(footer, centerX, this.canvas.height - 130, 48, 'center', Canvas.BLUE);
  }

  drawGameOver = (): void => {
    const showHighscores = this.state.phaseFrames >= Overlay.GAME_OVER_FRAMES;
    if (showHighscores) {
      this.renderer.dim(0.65);
    }
    else {
      this.renderer.text('GAME OVER', this.canvas.centerX, this.canvas.height / 2, 256, 'center', Canvas.WHITE, 'middle');
    }

    if (showHighscores && !this.form && !this.table) {
      this.showForm();
    }
  }

  showForm = (): void => {
    this.form = document.createElement('form');

    const label = document.createElement('p');
    label.textContent = `GAME OVER - SCORE: ${this.score.score}`;

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Your name';
    input.maxLength = Highscores.MAX_NAME_LENGTH;
    input.setAttribute('aria-label', 'Your name');

    const submit = document.createElement('input');
    submit.type = 'submit';
    submit.value = 'Save';

    this.form.append(label, input, submit);
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const position = this.highscores.save(input.value, this.score.score);
      this.form?.remove();
      this.showHighscores(position);
    });

    this.wrapper.appendChild(this.form);
    input.focus();
  }

  showHighscores = (highlight: number): void => {
    const container = document.createElement('div');
    container.className = 'highscoreTable';

    const table = document.createElement('table');
    const caption = table.createCaption();
    caption.textContent = 'HIGHSCORES';

    this.highscores.load().forEach((entry, i) => {
      const row = table.insertRow();
      if (i === highlight) {
        row.className = 'highlight';
      }
      [`${i + 1}`, entry.name, `${entry.score}`].forEach((value) => {
        // textContent, so names can't inject HTML.
        row.insertCell().textContent = value;
      });
    });

    const hint = document.createElement('p');
    hint.textContent = 'Press R to play again';

    container.append(table, hint);
    this.table = container;
    this.wrapper.appendChild(container);
  }

}
