import type Bomb from "./bomb";
import type FlightController from "./flight-controller";
import type Heli from "./heli";
import Jet from "./jet";
import type Paratrooper from "./paratrooper";
import type TrooperController from "./trooper-controller";
import type { Point3 } from "./arena";
import type { Bounds } from "./utils";

// Something that can be shot, and where it will be if nothing happens to it.
export interface Target {
  // Identifies the target from one frame to the next.
  key: object;
  part: 'whole' | 'chute';
  bounds: Bounds;
  // The center, after a number of frames.
  at(frames: number): Point3;
}

const middle = (b: Bounds): { x: number, y: number } => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });

const aircraftTarget = (aircraft: Heli | Jet, speed: number, z: number, offset: number): Target => {
  const bounds = aircraft.bounds();
  const { x, y } = middle(bounds);
  const { flight, direction } = aircraft;
  return { key: aircraft, part: 'whole', bounds, at: (n) => (flight ? flight.at(n, offset) : { x: x - direction * speed * n, y, z }) };
};

const bombTarget = (bomb: Bomb): Target => ({
  key: bomb,
  part: 'whole',
  bounds: bomb.bounds(),
  at: (n) => ({ x: bomb.x + bomb.vx * n, y: bomb.y + bomb.vy * n, z: bomb.depthAt(bomb.y + bomb.vy * n) }),
});

const trooperTarget = (trooper: Paratrooper, part: 'whole' | 'chute'): Target => {
  const bounds = part === 'chute' ? trooper.chuteBounds() : trooper.bodyBounds();
  const { x, y } = middle(bounds);
  return { key: trooper, part, bounds, at: (n) => ({ x, y: y + trooper.fallSpeed * n, z: trooper.z }) };
};

// Everything that can be hit now, in the order in which a bullet checks it.
export const listTargets = (flight: FlightController, controller: TrooperController): Target[] => [
  ...flight.bombs.filter((bomb) => !bomb.isGone).map(bombTarget),
  ...flight.jets.filter((jet) => !jet.isGone).map((jet) => aircraftTarget(jet, Jet.SPEED, jet.z, 0)),
  ...flight.helis.filter((heli) => !heli.isExploding && !heli.isGone).map((heli) => aircraftTarget(heli, heli.speed, heli.z, -15)),
  ...controller.troopers
    .filter((trooper) => !trooper.isGone && trooper.state !== 'assault')
    .flatMap((trooper) => (trooper.hasOpenChute
      ? [trooperTarget(trooper, 'whole'), trooperTarget(trooper, 'chute')]
      : [trooperTarget(trooper, 'whole')])),
];
