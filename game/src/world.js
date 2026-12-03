// The race itself, with no drawing and no browser in it: the grid, the laps,
// the positions, the boost pads and oil slicks, car-to-car bumps, lap times
// and the championship table. step() advances one fixed step and returns what
// happened as bit flags, so the caller can react without the world knowing
// about screens or sound. Nothing here allocates after createWorld returns.
import { GRID_SIZE, LAPS, NITRO, POINTS } from './config.js';
import { aiDrive, createCar, placeOnGrid, spinCar, stepCar } from './cars.js';
import { TRACKS, buildTrack, gridSlot } from './tracks.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_SPIN = 4;
export const EVENT_BOOST = 8;

export const RACE_READY = 'ready';
export const RACE_COUNTDOWN = 'countdown';
export const RACE_RUNNING = 'running';
export const RACE_DONE = 'done';
export const RACE_ATTRACT = 'attract';

/** The championship: one race on each track, in this order. */
export function createWorld(random) {
  const cars = [];
  for (let i = 0; i < GRID_SIZE; i += 1) cars.push(createCar(i, i === 0, random));
  const state = {
    cars,
    player: cars[0],
    trackIndex: 0,
    trackDef: TRACKS[0],
    track: null,
    difficulty: 'rookie',
    phase: RACE_READY,
    countdown: 0,
    raceTime: 0,
    racesRun: 0,
    finishedCount: 0,
    results: null,
    points: new Array(GRID_SIZE).fill(0),
    /** Points awarded per track this championship, so re-running a race replaces its points instead of adding them. */
    pointsByTrack: {},
    seasonOver: false,
    champion: null,
    elapsed: 0,
    bestLapEver: 0,
    lapFlash: 0,
    /** Skid marks and smoke puffs, as fixed pools: drifting and spinning cars
     * write into them, the renderer draws them, and they fade on their own. */
    skids: [],
    smoke: [],
  };
  for (let i = 0; i < 360; i += 1) state.skids.push({ x1: 0, y1: 0, x2: 0, y2: 0, life: 0 });
  for (let i = 0; i < 120; i += 1) state.smoke.push({ x: 0, y: 0, r: 0, life: 0 });
  let skidNext = 0;
  let smokeNext = 0;

  function addSkid(x1, y1, x2, y2) {
    const s = state.skids[skidNext];
    skidNext = (skidNext + 1) % state.skids.length;
    s.x1 = x1;
    s.y1 = y1;
    s.x2 = x2;
    s.y2 = y2;
    s.life = 1;
  }

  function addSmoke(x, y) {
    const s = state.smoke[smokeNext];
    smokeNext = (smokeNext + 1) % state.smoke.length;
    s.x = x;
    s.y = y;
    s.r = 10;
    s.life = 1;
  }

  /** Line the grid up for a race on track `index` and start the countdown. */
  function setupRace(trackIndex, difficulty) {
    state.trackIndex = trackIndex;
    state.trackDef = TRACKS[trackIndex];
    state.track = buildTrack(state.trackDef);
    state.difficulty = difficulty;
    state.phase = RACE_COUNTDOWN;
    state.countdown = 0;
    state.raceTime = 0;
    state.racesRun += 1;
    state.finishedCount = 0;
    state.results = null;
    state.lapFlash = 0;
    for (const s of state.skids) s.life = 0;
    for (const s of state.smoke) s.life = 0;
    for (const pad of state.track.boosts) pad.usedMask = 0;
    // The player starts last on the grid: the race is to come through the field.
    placeOnGrid(cars[0], gridSlot(state.track, GRID_SIZE - 1));
    for (let i = 1; i < cars.length; i += 1) placeOnGrid(cars[i], gridSlot(state.track, i - 1));
  }

  /** The title screen's backdrop: the cars circulate on their own, laps wrapping forever. */
  function startAttract() {
    state.phase = RACE_ATTRACT;
    state.raceTime = 0;
    state.countdown = 0;
    placeOnGrid(cars[0], gridSlot(state.track, GRID_SIZE - 1));
    for (let i = 1; i < cars.length; i += 1) placeOnGrid(cars[i], gridSlot(state.track, i - 1));
  }

  function finishCar(car) {
    car.finished = true;
    car.finishTime = state.raceTime;
    car.lap = LAPS;
    state.finishedCount += 1;
    if (state.finishedCount === GRID_SIZE) {
      state.phase = RACE_DONE;
      state.results = [...cars].sort((a, b) => a.finishTime - b.finishTime);
      // Places are the finish order now: total progress no longer separates
      // cars that have all crossed the line.
      for (let p = 0; p < state.results.length; p += 1) state.results[p].place = p + 1;
      const awarded = new Array(GRID_SIZE).fill(0);
      const prev = state.pointsByTrack[state.trackIndex];
      for (let p = 0; p < state.results.length; p += 1) {
        const car = state.results[p];
        if (prev) state.points[car.index] -= prev[car.index];
        state.points[car.index] += POINTS[p];
        awarded[car.index] = POINTS[p];
      }
      state.pointsByTrack[state.trackIndex] = awarded;
      if (state.racesRun >= TRACKS.length) {
        state.seasonOver = true;
        state.champion = [...cars].sort((a, b) => state.points[b.index] - state.points[a.index])[0];
      }
    }
  }

  /**
   * A car crossed the start/finish line forward since its previous sample.
   * A lap counts only after every quarter checkpoint was passed, so cutting
   * across the infield never steals a lap.
   */
  function crossLine(car, prevSample) {
    const n = state.track.count;
    const wrapped = prevSample > n * 0.75 && car.sample < n * 0.25;
    if (!wrapped) return 0;
    if (car.checkpoints < state.track.checkpoints.length) return 0;
    const lapTime = state.raceTime - car.lapStart;
    car.lastLap = lapTime;
    if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
    if (car.isPlayer && (state.bestLapEver === 0 || lapTime < state.bestLapEver)) {
      state.bestLapEver = lapTime;
      state.lapFlash = 1.6;
    }
    car.lapStart = state.raceTime;
    car.checkpoints = 0;
    car.nitro = Math.min(NITRO.max, car.nitro + NITRO.lapBonus);
    for (const pad of state.track.boosts) pad.usedMask &= ~(1 << car.index);
    car.lap += 1;
    if (car.lap > LAPS) {
      if (state.phase === RACE_ATTRACT) {
        // The title screen's backdrop laps forever: wrap and keep circulating.
        car.lap = 1;
        car.progress = 0;
        car.totalProgress = 0;
        return EVENT_LAP;
      }
      finishCar(car);
      return EVENT_FINISH;
    }
    return EVENT_LAP;
  }

  /** Move one car a step: physics, progress, checkpoints, pads and slicks. */
  function stepCarRace(car, drive, dt) {
    const track = state.track;
    const n = track.count;
    const prevSample = car.sample;
    stepCar(car, drive, track, dt);
    // Drifting tyres leave marks and smoke behind the rear wheels.
    if (car.drifting && Math.abs(car.speed) > 200) {
      const rear = -14;
      const side = 9;
      const cx = Math.cos(car.heading);
      const sx = Math.sin(car.heading);
      const bx = car.x - cx * rear;
      const by = car.y - sx * rear;
      const px = -sx;
      const py = cx;
      addSkid(bx + px * side, by + py * side, bx + px * side - cx * car.speed * dt, by + py * side - sx * car.speed * dt);
      addSkid(bx - px * side, by - py * side, bx - px * side - cx * car.speed * dt, by - py * side - sx * car.speed * dt);
      if (Math.floor(state.elapsed / dt) % 3 === 0) addSmoke(bx, by);
    }
    if (car.spinning > 0 && Math.floor(state.elapsed / dt) % 4 === 0) addSmoke(car.x, car.y);
    // A finished car keeps cruising for the cameras, but its race is over:
    // its progress freezes where it crossed the line.
    if (!car.finished) {
      let delta = car.sample - prevSample;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    car.progress += delta * (track.length / n);
    car.totalProgress = (car.lap - 1) * track.length + car.progress;
    }
    for (let c = 0; c < track.checkpoints.length; c += 1) {
      if (car.checkpoints !== c) continue;
      const cp = track.checkpoints[c];
      // A checkpoint is passed by driving forward through it. A step that
      // wraps past the start/finish line counts the far side; a step
      // backwards (a bump, a spin) counts nothing.
      const wrapped = prevSample > n * 0.75 && car.sample < n * 0.25;
      const passed = wrapped
        ? cp > prevSample || cp <= car.sample
        : prevSample < car.sample && cp > prevSample && cp <= car.sample;
      if (passed) car.checkpoints = c + 1;
    }
    for (const pad of track.boosts) {
      if (pad.usedMask & (1 << car.index)) continue;
      if (Math.hypot(car.x - pad.x, car.y - pad.y) < 46) {
        pad.usedMask |= 1 << car.index;
        car.boost = Math.max(car.boost, 1.1);
        return EVENT_BOOST;
      }
    }
    for (const slick of track.slicks) {
      if (Math.hypot(car.x - slick.x, car.y - slick.y) < slick.radius && spinCar(car)) return EVENT_SPIN;
    }
    return 0;
  }

  /** One fixed step of a running race; `playerDrive` steers the player's car. */
  function step(dt, playerDrive, running) {
    let events = 0;
    state.elapsed += dt;
    for (const s of state.skids) if (s.life > 0) s.life = Math.max(0, s.life - dt / 7);
    for (const s of state.smoke) {
      if (s.life > 0) {
        s.life = Math.max(0, s.life - dt / 0.9);
        s.r += 26 * dt;
      }
    }
    if (state.phase === RACE_COUNTDOWN) {
      state.countdown += dt;
      if (state.countdown >= 3 * 0.75) {
        state.phase = RACE_RUNNING;
        for (const car of cars) car.lapStart = 0;
      }
      return 0;
    }
    if (state.phase !== RACE_RUNNING && state.phase !== RACE_ATTRACT) return 0;
    if (state.phase === RACE_RUNNING) state.raceTime += dt;
    const player = cars[0];
    for (const car of cars) {
      const prevSample = car.sample;
      const drive = car.finished || state.phase === RACE_ATTRACT
        ? aiDrive(car, state.track, player.totalProgress, state.difficulty)
        : car.isPlayer
          ? playerDrive
          : aiDrive(car, state.track, player.totalProgress, state.difficulty);
      events |= stepCarRace(car, drive, dt);
      if (!car.finished) events |= crossLine(car, prevSample);
    }
    // Car-to-car bumps: overlapping cars push apart and scrub a little speed.
    // Position does the work; speed is only damped, never averaged away, so
    // a bunched pack keeps racing instead of grinding to a halt.
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = 46;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
          a.speed *= 0.985;
          b.speed *= 0.985;
        }
      }
    }
    // Positions by total progress along the race (until the finish order takes over).
    if (state.phase !== RACE_DONE) {
      const order = [...cars].sort((a, b) => b.totalProgress - a.totalProgress);
      for (let p = 0; p < order.length; p += 1) order[p].place = p + 1;
    }
    if (state.lapFlash > 0) state.lapFlash = Math.max(0, state.lapFlash - dt);
    return events;
  }

  function resetSeason() {
    state.points = new Array(GRID_SIZE).fill(0);
    state.pointsByTrack = {};
    state.racesRun = 0;
    state.seasonOver = false;
    state.champion = null;
    state.results = null;
    state.bestLapEver = 0;
  }

  return { state, setupRace, step, resetSeason, startAttract };
}
