export interface Voice {
  // Hertz, one per tick.
  steps: number[];
  // Which voice you hear when several want the speaker.
  priority: number;
  volume?: number;
}

interface Playing extends Required<Voice> {
  start: number;
}

// The speaker of a 1982 PC: one square wave, on or off. It can't mix sounds.
// The most important one is heard, while the others silently go on below it.
export default class PcSpeaker {

  // Seconds per tick of the timer in a PC (18.2 Hz).
  static readonly TICK = 65536 / 1193182;
  static readonly VOLUME = 0.045;

  private readonly oscillator: OscillatorNode;
  private readonly gain: GainNode;
  private readonly voices = new Map<string, Playing>();
  private isMuted = false;

  constructor(readonly ctx: BaseAudioContext) {
    this.oscillator = ctx.createOscillator();
    this.oscillator.type = 'square';
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.oscillator.connect(this.gain).connect(ctx.destination);
    this.oscillator.start();
  }

  // A voice replaces the one with the same name. The delay is in ticks.
  play = (name: string, voice: Voice, delay = 0): void => {
    this.voices.set(name, { volume: 1, ...voice, start: this.ctx.currentTime + delay * PcSpeaker.TICK });
    this.schedule();
  }

  stop = (...names: string[]): void => {
    const stopped = names.filter((name) => this.voices.delete(name));
    if (stopped.length > 0) this.schedule();
  }

  // Whether it is still going on, even if you hear something else now.
  isPlaying = (name: string): boolean => {
    const voice = this.voices.get(name);
    return !!voice && voice.start + voice.steps.length * PcSpeaker.TICK > this.ctx.currentTime;
  }

  mute = (isMuted: boolean): void => {
    this.isMuted = isMuted;
    this.schedule();
  }

  // Plans everything that is going to be heard, again after every change.
  private schedule(): void {
    const now = this.ctx.currentTime;
    const { frequency } = this.oscillator;
    const { gain } = this.gain;
    frequency.cancelScheduledValues(now);
    gain.cancelScheduledValues(now);

    const times = new Set([now]);
    this.voices.forEach(({ start, steps }, name) => {
      if (start + steps.length * PcSpeaker.TICK <= now) {
        this.voices.delete(name);
        return;
      }
      for (let i = 0; i <= steps.length; i++) times.add(start + i * PcSpeaker.TICK);
    });

    [...times].filter((time) => time >= now).sort((a, b) => a - b).forEach((time) => {
      const heard = this.isMuted ? null : this.heardAt(time);
      if (heard) frequency.setValueAtTime(heard.hertz, time);
      gain.setValueAtTime(heard ? heard.volume * PcSpeaker.VOLUME : 0, time);
    });
  }

  private heardAt(time: number): { hertz: number, volume: number } | null {
    let best: { hertz: number, volume: number } | null = null;
    let highest = -Infinity;
    this.voices.forEach(({ start, steps, priority, volume }) => {
      // Rounding errors shouldn't land in the previous tick.
      const hertz = steps[Math.floor((time - start) / PcSpeaker.TICK + 1e-6)];
      if (hertz === undefined || priority <= highest) return;
      best = { hertz, volume };
      highest = priority;
    });
    return best;
  }

}
