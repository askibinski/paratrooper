import type { Voice } from "./pc-speaker";

// The sounds of the original game from 1982, measured in a recording of it.
// Parachutes, landings and falling to death made no sound at all.

const E4 = 329.6;
const GS4 = 415.3;
const A4 = 440;
const B4 = 493.9;
const C5 = 523.3;
const D5 = 587.3;
const E5 = 659.3;
const F5 = 698.5;

const MELODY = [
  A4, B4, C5, A4, B4, C5, D5, B4, C5, D5, E5, C5, D5, E5, F5, D5,
  E5, F5, D5, E5, C5, D5, B4, C5, A4, B4, GS4, B4,
];
// The end of the game has only the second part.
const ENDING = 16;

// One speaker, two voices: a low E before every note of the melody.
const tune = (melody: number[]): number[] => [
  ...melody.flatMap((note) => [E4, E4, note, note]),
  E4, E4,
  ...Array<number>(8).fill(A4),
];

const EXPLOSION = [1954, 1817, 1601, 1346, 1074, 816, 590, 404, 264, 164, 97, 54];
const RUMBLE = Array<number>(6).fill(29);
// The turret explodes three times.
export const TURRET_TICKS = 3 * (EXPLOSION.length + 1);

// The wave gets longer by the same time every tick, as long as the bomb falls.
const WHISTLE = Array.from({ length: 90 }, (_, i) => 1 / (1 / 6756 + i * 2.44e-6));

export const SHOT: Voice = { priority: 4, steps: [1381, 920.5] };
export const BLAST: Voice = { priority: 3, steps: [...EXPLOSION, ...RUMBLE] };
export const TURRET_BLAST: Voice = { priority: 5, steps: [1, 2, 3].flatMap(() => [...EXPLOSION, RUMBLE[0]]) };
export const BOMB: Voice = { priority: 2, steps: WHISTLE, volume: 0.6 };
export const THEME: Voice = { priority: 1, steps: tune(MELODY) };
export const FINALE: Voice = { priority: 1, steps: tune(MELODY.slice(ENDING)) };
