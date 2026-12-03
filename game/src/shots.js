// The screenshot scenes behind ?shot=title|race|drift|finish. Each one plays
// the real rules forward from a fresh race for a fixed stretch, steered by an
// autopilot, so the frame is what a real race looks like and the same seed
// always gives the same frame. The drift scene uses a hotter autopilot —
// full throttle, late braking — so the player car breaks loose through the
// harbour hairpins with smoke and skid marks on show.
import { STEP } from './config.js';
import { aiDrive } from './cars.js';
import { RACE_DONE } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;
const MAX_RACE_SECONDS = 600;

/** Full throttle and late braking: the car slides through corners. */
function hotDrive(car, track) {
  const n = track.count;
  const turnAhead = Math.abs(track.curvatureAt(car.sample, 14));
  const look = turnAhead > 0.6 ? 5 : 8;
  const ahead = track.samples[(car.sample + look) % n];
  const nx = -Math.sin(ahead.heading);
  const ny = Math.cos(ahead.heading);
  const tx = ahead.x + nx * car.lane;
  const ty = ahead.y + ny * car.lane;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let steer = want - car.heading;
  while (steer > Math.PI) steer -= Math.PI * 2;
  while (steer < -Math.PI) steer += Math.PI * 2;
  steer = Math.max(-1, Math.min(1, steer * 1.8));
  const turn = Math.abs(track.curvatureAt(car.sample, 26));
  const brake = car.speed > 500 && turn > 0.1 ? 1 : 0;
  return { steer, throttle: brake ? 0 : 1, brake, nitro: car.speed > 420 && turn < 0.05 && car.nitro > 60 };
}

/** The player's own autopilot: the rival driver, driving its own race. */
function autoDrive(world) {
  const state = world.state;
  return aiDrive(state.player, state.track, state.player.totalProgress, state.difficulty);
}

/**
 * Set `world` to the named scene (title, race, drift or finish; any other name
 * is title) and return the screen to draw over it.
 */
export function stageShot(name, world) {
  const state = world.state;
  if (name !== 'race' && name !== 'drift' && name !== 'finish') {
    world.setupRace(0, 'rookie');
    world.startAttract();
    for (let i = 0; i < 6 / SAMPLE; i += 1) world.step(SAMPLE, { steer: 0, throttle: 0, brake: 0, nitro: false }, true);
    return { screen: SCREEN_TITLE };
  }
  if (name === 'race') {
    world.setupRace(1, 'pro');
    let steps = 0;
    while (state.phase !== RACE_DONE && steps < MAX_RACE_SECONDS / SAMPLE) {
      world.step(SAMPLE, autoDrive(world), true);
      steps += 1;
      // Catch a battle, not a lonely straight: lap 2, a rival close by.
      if (state.player.lap >= 2 && state.raceTime > 20) {
        const near = state.cars.some((c) => !c.isPlayer && Math.hypot(c.x - state.player.x, c.y - state.player.y) < 320);
        if (near) break;
      }
      if (state.raceTime > 45) break;
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'drift') {
    world.setupRace(2, 'pro');
    let steps = 0;
    let drifting = false;
    while (state.phase !== RACE_DONE && steps < MAX_RACE_SECONDS / SAMPLE) {
      world.step(SAMPLE, hotDrive(state.player, state.track), true);
      steps += 1;
      if (state.player.drifting && state.smoke.some((p) => p.life > 0.5)) {
        drifting = true;
        break;
      }
    }
    if (drifting) {
      // Hold the slide a little longer so the smoke and skid marks build up.
      for (let i = 0; i < 30; i += 1) world.step(SAMPLE, hotDrive(state.player, state.track), true);
    } else {
      // Fall back to a mid-corner frame: the race is still visibly on.
      for (let i = 0; i < 4 / SAMPLE; i += 1) world.step(SAMPLE, hotDrive(state.player, state.track), true);
    }
    return { screen: SCREEN_PLAY };
  }
  // finish: a whole race, driven to the results table.
  world.setupRace(0, 'rookie');
  let steps = 0;
  while (state.phase !== RACE_DONE && steps < MAX_RACE_SECONDS / SAMPLE) {
    world.step(SAMPLE, autoDrive(world), true);
    steps += 1;
  }
  return { screen: state.phase === RACE_DONE ? SCREEN_OVER : SCREEN_PLAY };
}
