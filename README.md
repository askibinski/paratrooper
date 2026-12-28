# Paratrooper

A browser recreation of the classic game "Paratrooper" using TypeScript.

## Description

Paratrooper is a classic arcade game originally released in 1982 for the IBM PC. In this recreation, you control a turret to shoot down helicopters, paratroopers, jets and their bombs.

Every wave starts with helicopters dropping paratroopers, followed by an air attack of jets dropping bombs on your turret. Each wave is a little harder than the last.

You lose when:

- 4 troopers land on either side of your turret: they form a human tower and blow up the turret, or
- a bomb hits your turret.

### Scoring

| Target | Points |
| --- | --- |
| Helicopter | 10 |
| Jet | 10 |
| Bomb | 30 |
| Paratrooper | 5 |
| Every shot | -1 |

Shoot a paratrooper's chute and he falls to his death, taking any troopers he lands on with him.

Falling debris from a helicopter you shot down also kills any troopers below it.

## Getting Started

### Prerequisites

- Node.js (v18 or higher, required by Vite 5)
- npm (comes with Node.js)

### Installation

1. Clone the repository
   ```
   git clone https://github.com/askibinski/paratrooper.git
   cd paratrooper
   ```

2. Install dependencies
   ```
   npm install
   ```

### Development

Start the development server:
```
npm run dev
```

This will open the game in your default browser with hot-reload enabled.

### Building

To build the production version:
```
npm run build
```

Then to preview the production build:
```
npm run preview
```

## Controls

- Spacebar, Enter or tap: Show the title, and again to start the game
- Left/Right arrow keys: Aim the turret (it keeps turning until you shoot or press Down)
- Up arrow key or Spacebar: Shoot
- Down arrow key: Stop turning
- V: Switch between the 2D and the 3D view
- P or Escape: Pause / instructions
- M: Sound on/off
- F: Show frames per second
- R: Play again (after game over)

In the 3D view:

- Left/Right arrow keys: Turn around
- Up/Down arrow keys: Raise and lower the barrel
- Spacebar: Shoot (hold to keep shooting)

On touch screens, tap the left or right third of the screen to aim and the middle to shoot.

## Sound

The game sounds like the original from 1982: the tune, shots, explosions and falling bombs were measured in a recording. A PC of that time had one speaker that could play one tone at a time, 18.2 per second, so a shot interrupts everything else. Parachutes and landings were silent.

The title appears like it did then: letter by letter, then the tune, then the text. The letters in `src/logo.ts` are the pixels of the original. It begins with a start button, because browsers only allow sound after a key or click. When muted, the text doesn't wait for the tune.

`node harness/sound.mjs [output.wav]` checks this, and can save a sample.

## Local Highscores

The game saves the top 10 highscores locally in your browser's localStorage.

## Project Structure

The game is built with plain TypeScript and three.js. Components are wired together with a small dependency injection container (`src/container.ts`, configured in `src/services.ts`), and `src/index.ts` runs the game loop.

### Rendering

The game (entities and controllers) doesn't draw. It tells a `GameRenderer` (`src/render/renderer.ts`) what is visible, once per frame and back to front. There are two of them:

- `src/render/three`: a real 3D scene. By default it is seen from the front by an orthographic camera, which makes it look like the original 2D game.
- `src/render/canvas2d`: the original 2D drawing code. Used without WebGL, or with `?renderer=canvas`.

In `src/render/three`:

| File | |
| --- | --- |
| `three-renderer.ts` | Start here. Collects a frame and shows it. Replace `camera` and lower `paintOrder.mix` for another view, then call `present()` (also works while paused). `zOf` gives entities a place on the z-axis |
| `world.ts` | World space: 1 unit is 1 canvas pixel, X = 0 is the turret, Y = 0 is the ground (up), +Z is towards the viewer of the 2D game |
| `paint-order.ts` | Combines the painter's order of the 2D game with a depth buffer |
| `geometry.ts` | 2D shapes (rectangles, paths, strokes, arcs) with a depth |
| `models/` | The 3D counterpart of every entity |
| `particles.ts`, `text.ts` | Transparent things in the world: particles, points scored, banner |
| `hud-layer.ts` | Text on the screen: score, title (also the pixel letters), pause, game over |
| `output-pass.ts` | Antialiasing, and the HUD on top of the world |

Rules that keep the 2D view the same:

- Every silhouette, seen along the z-axis, has to be the 2D shape. The depth and the color of faces that are edge-on from the front are free.
- Colors are written as they are: no tone mapping or color management. Light only exists outside the 2D view (`uVolume`).

### Comparing with the original

`reference/` contains the untouched source of the 2D game. The scripts in `harness/` need Google Chrome and start their own server and browser:

- `node harness/parity.mjs`: compares pixels of all scenes and of a complete game. Pictures end up in `harness/out`.
- `node harness/truth.mjs`: tells differences in shape from differences in antialiasing.
- `node harness/orbit.mjs`: the same scene from other camera positions.
- `node harness/live.mjs`: plays the production build and measures the frame time.

## 3D view

Press `V` or the "3D view" button, at any moment. There is one scene, one renderer and one camera: only the camera (and the barrel) moves, while the game stands still for 1.6 s.

In 3D the turret stands in the middle of a square field. Aircraft come from all sides and drop their troopers all around. What is in the air when you switch bends off its 2D course, and turns back to one when you return.

- `src/view-mode.ts`: which view, how far the camera is and where it looks.
- `src/render/view-projection.ts`: the camera as plain maths, from orthographic to perspective. `src/render/three/view-camera.ts` gives it to three.js.
- `src/arena.ts`: the measures of the field, and the hidden z of everything in 2D. It never uses `Math.random`, so the 2D game stays the same.
- `src/flight.ts`: free flight of helicopters and jets.
- `src/gunner.ts`, `src/sight.ts`, `src/targets.ts`: the two-axis gun, its crosshair and a little aim assist.
- `src/radar.ts`: the radar. The half of the field with the most landed troopers lights up.
- `src/bullet.ts`: the 2D and 3D hit rules.

Checks:

- `node harness/arena.mjs [same|move|back|hits|play]`: the 2D game stays identical, the move is continuous, everything can be hit.
- `node harness/shots.mjs <directory>` and `node harness/look.mjs <directory>`: pictures.
- `npm run build && node harness/live-arena.mjs [chrome flags]`: frame time with real keys.

## License

ISC License - See LICENSE file for details
