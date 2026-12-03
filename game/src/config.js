// Every tuning number and colour in one place. The race world is a large
// top-down circuit (about 2600x1700 units); the renderer follows the player's
// car with a camera, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in one race; the championship runs one race on each of the three tracks. */
export const LAPS = 3;

/** Cars on the grid: the player plus seven rivals. */
export const GRID_SIZE = 8;

/** Championship points by finishing place, 1st to 8th. */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

export const CAR = {
  length: 44,
  width: 22,
  /** Top speed on tarmac, units per second (about 235 km/h at the HUD's scale). */
  topSpeed: 620,
  /** Acceleration, units per second squared. */
  accel: 430,
  brake: 760,
  reverseTop: 170,
  /** Steering, radians per second at full lock and full grip. */
  steerRate: 2.9,
  /** Speed above which hard steering breaks the rear loose into a drift. */
  driftSpeed: 340,
  /** Grip kept while drifting; the rest becomes sideways slide. */
  driftGrip: 0.62,
  /** Top speed while off the tarmac (grass, sand, runoff). */
  offTrackTop: 260,
  offTrackGrip: 0.55,
};

export const NITRO = {
  max: 100,
  drain: 55,
  refill: 4,
  lapBonus: 45,
  boost: 260,
};

export const AI = {
  /** How far ahead, in track samples, a rival aims its steering. */
  lookahead: 14,
  /** Skill spread: a rival's target speed is its base times this factor. */
  skillMin: 0.9,
  skillMax: 1.04,
  /** Rubber-banding: rivals behind the player gain, ahead of it lose, this much speed. */
  catchUp: 34,
  fallBack: 26,
  /** Rookie rivals are this much slower; Pro runs at full pace. */
  rookieFactor: 0.9,
};

/** Seconds a spun car keeps sliding before the driver regains control. */
export const SPIN_TIME = 0.8;

export const COUNTDOWN = { lights: 3, lightSeconds: 0.75 };

export const PALETTE = {
  backdrop: '#1a1026',
  sand: '#c98a4b',
  sandDark: '#b57a3e',
  grass: '#5d7a3a',
  grassDark: '#4c6a30',
  asphalt: '#33333d',
  asphaltEdge: '#e8e4d8',
  curbRed: '#d84a3a',
  curbWhite: '#f2efe4',
  line: '#f5d76e',
  trackDune: '#a86a35',
  trackCanyon: '#8a5a3c',
  trackHarbor: '#3f6d8e',
  water: '#2e6f8e',
  text: '#fff6e0',
  muted: '#d8c9a8',
  panel: '#241a33',
  panelEdge: '#f5a623',
  gold: '#f5c542',
  red: '#e5534b',
  green: '#7bc96f',
  smoke: 'rgba(220, 215, 200, 0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best results are kept between visits (this browser only). */
export const BEST_KEY = 'golden-hour-gp.best';
export const CHAMP_KEY = 'golden-hour-gp.champ';
