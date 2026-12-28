import createRenderer from "./render/create-renderer";
import type { GameRenderer } from "./render/renderer";
import Container from "./container";
import Canvas from "./canvas";
import GameState from "./game-state";
import Sound from "./sound";
import TitleScreen from "./title-screen";
import Effects from "./effects";
import Barrel from "./barrel";
import Bullet from "./bullet";
import Turret from "./turret";
import FlightController from "./flight-controller";
import TrooperController from "./trooper-controller";
import Score from "./score";
import FPS from "./fps";
import Heli from "./heli";
import Jet from "./jet";
import Bomb from "./bomb";
import Paratrooper from "./paratrooper";
import Overlay from "./overlay";
import Highscores from "./highscores";
import ViewMode from "./view-mode";
import Sight from "./sight";
import Gunner from "./gunner";
import Radar from "./radar";

export interface ServiceMap {
  canvas: Canvas;
  renderer: GameRenderer;
  state: GameState;
  sound: Sound;
  title: TitleScreen;
  effects: Effects;
  turret: Turret;
  barrel: Barrel;
  bullet: Bullet;
  flightController: FlightController;
  trooperController: TrooperController;
  score: Score;
  fps: FPS;
  heli: Heli;
  jet: Jet;
  bomb: Bomb;
  paratrooper: Paratrooper;
  overlay: Overlay;
  highscores: Highscores;
  view: ViewMode;
  sight: Sight;
  gunner: Gunner;
  radar: Radar;
}

export default (): Container<ServiceMap> => {

  const container = new Container<ServiceMap>();

  container.singleton('canvas', Canvas);
  container.factory('renderer', () => createRenderer(container.get('canvas')));
  container.singleton('state', GameState);
  container.singleton('view', ViewMode, ['state', 'renderer']);
  container.singleton('sound', Sound);
  container.singleton('effects', Effects, ['canvas', 'renderer']);
  container.singleton('highscores', Highscores);
  container.singleton('score', Score, ['canvas', 'highscores', 'renderer']);
  container.singleton('turret', Turret, ['canvas', 'state', 'effects', 'sound', 'renderer']);
  container.singleton('barrel', Barrel, ['canvas', 'turret', 'state', 'sound', 'renderer', 'view']);
  container.singleton('sight', Sight, ['canvas', 'view', 'state']);
  container.singleton('radar', Radar, ['canvas', 'view', 'state', 'flightController', 'trooperController']);
  container.singleton('gunner', Gunner, ['canvas', 'view', 'state', 'barrel', 'flightController', 'trooperController', 'sight', 'radar']);
  container.singleton('flightController', FlightController, ['canvas', 'state', 'turret', 'sound', 'renderer', 'view']);
  container.singleton('trooperController', TrooperController, ['canvas', 'state', 'turret', 'score', 'effects', 'sound', 'renderer', 'view']);
  container.singleton('fps', FPS, ['canvas', 'renderer']);
  container.singleton('title', TitleScreen, ['canvas', 'state', 'sound', 'renderer']);
  container.singleton('overlay', Overlay, ['canvas', 'state', 'highscores', 'score', 'sound', 'renderer', 'view', 'title']);
  container.register('bullet', Bullet, ['canvas', 'turret', 'flightController', 'trooperController', 'score', 'effects', 'sound', 'renderer', 'view']);
  container.register('heli', Heli, ['canvas', 'trooperController', 'state', 'renderer', 'view']);
  container.register('jet', Jet, ['canvas', 'flightController', 'state', 'renderer', 'view']);
  container.register('bomb', Bomb, ['renderer']);
  container.register('paratrooper', Paratrooper, ['trooperController']);

  return container;

}
