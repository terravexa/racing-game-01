// The cars: one physics model for the player and the rivals, and the rival
// drivers. A car has a position, a heading, a speed along its heading and a
// little sideways slide when it drifts; steering is weaker the faster it goes
// and far weaker off the tarmac. Rivals steer at a lookahead point on the
// racing line, brake for corners by how much the road turns ahead, and run a
// touch faster when they trail the player and a touch slower when they lead,
// so the field stays close for a whole race.
import { AI, CAR, NITRO, SPIN_TIME } from './config.js';
import { nearestSample } from './tracks.js';

export const RIVALS = [
  { name: 'Vera', color: '#e5534b', dark: '#8f2f28', car: 'V-1 Comet' },
  { name: 'Kofi', color: '#4fc3f7', dark: '#256b8f', car: 'K-2 Dart' },
  { name: 'Mina', color: '#f2c94c', dark: '#8f7420', car: 'M-3 Wasp' },
  { name: 'Rolo', color: '#9b7ede', dark: '#5a4391', car: 'R-4 Mule' },
  { name: 'June', color: '#7bc96f', dark: '#3f7038', car: 'J-5 Fern' },
  { name: 'Otto', color: '#f28c4c', dark: '#8f4d20', car: 'O-6 Blaze' },
  { name: 'Sable', color: '#e8e4d8', dark: '#7a7668', car: 'S-7 Ghost' },
];

export const PLAYER_STYLE = { name: 'You', color: '#ff5d73', dark: '#8f2436', car: 'Golden Hour' };

function clamp(value, min, max) {
  return value < min ? min : value > max ? value : value;
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** A fresh car on the grid, with its own skill, lane and nitro. */
export function createCar(index, isPlayer, random, skill) {
  return {
    index,
    isPlayer,
    name: isPlayer ? PLAYER_STYLE.name : RIVALS[index - 1].name,
    color: isPlayer ? PLAYER_STYLE.color : RIVALS[index - 1].color,
    dark: isPlayer ? PLAYER_STYLE.dark : RIVALS[index - 1].dark,
    carName: isPlayer ? PLAYER_STYLE.car : RIVALS[index - 1].car,
    x: 0,
    y: 0,
    heading: 0,
    speed: 0,
    slide: 0,
    steer: 0,
    sample: 0,
    lateral: 0,
    offTrack: false,
    drifting: false,
    spinning: 0,
    boost: 0,
    nitro: NITRO.max,
    nitroOn: false,
    skill: skill ?? 0.92 + random() * 0.12,
    lane: (random() - 0.5) * 56,
    finished: false,
    finishTime: 0,
    lap: 1,
    progress: 0,
    totalProgress: 0,
    checkpoints: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    raceTime: 0,
    place: index + 1,
  };
}

/** Put a car on its grid slot, facing down the straight. */
export function placeOnGrid(car, slot) {
  car.x = slot.x;
  car.y = slot.y;
  car.heading = slot.heading;
  car.speed = 0;
  car.slide = 0;
  car.sample = slot.sample;
  car.lateral = 0;
  car.offTrack = false;
  car.drifting = false;
  car.spinning = 0;
  car.boost = 0;
  car.nitro = NITRO.max;
  car.nitroOn = false;
  car.finished = false;
  car.finishTime = 0;
  car.lap = 1;
  car.progress = 0;
  car.totalProgress = 0;
  car.checkpoints = 0;
  car.lapStart = 0;
  car.lastLap = 0;
  car.bestLap = 0;
  car.raceTime = 0;
}

/**
 * One physics step. `drive` is { steer (-1..1), throttle (0..1), brake (0..1),
 * nitro (bool) }. Returns nothing; the car's fields move. Off-track cars lose
 * grip and top speed; a hard steer at speed breaks into a drift that scrubs
 * speed but keeps the car pointing where it was going; a spin locks the wheel.
 */
export function stepCar(car, drive, track, dt) {
  if (car.spinning > 0) {
    car.spinning = Math.max(0, car.spinning - dt);
    car.heading += 9 * dt;
    car.speed = Math.max(0, car.speed - 500 * dt);
  } else {
    const near = nearestSample(track, car.x, car.y, car.sample);
    car.sample = near.index;
    car.lateral = near.lateral;
    car.offTrack = Math.abs(near.lateral) > track.def.width / 2 - 6;
    const top = car.offTrack ? CAR.offTrackTop : CAR.topSpeed + (car.boost > 0 ? NITRO.boost : 0);
    const grip = car.offTrack ? CAR.offTrackGrip : 1;

    if (drive.nitro && car.nitro > 0 && car.speed > 60) {
      car.nitroOn = true;
      car.nitro = Math.max(0, car.nitro - NITRO.drain * dt);
      car.boost = Math.max(car.boost, 0.6);
    } else {
      car.nitroOn = false;
    }
    if (car.boost > 0) car.boost = Math.max(0, car.boost - dt);
    car.nitro = Math.min(NITRO.max, car.nitro + NITRO.refill * dt);

    const wantDrift = Math.abs(drive.steer) > 0.55 && car.speed > CAR.driftSpeed && !car.offTrack;
    car.drifting = wantDrift;
    const steerAuthority = clamp(1.15 - car.speed / (CAR.topSpeed * 1.25), 0.35, 1) * grip;
    const turn = drive.steer * CAR.steerRate * steerAuthority * (wantDrift ? 1.25 : 1);
    car.heading += turn * dt;
    car.steer = drive.steer;

    if (drive.throttle > 0) car.speed += CAR.accel * drive.throttle * dt * (car.speed < 0 ? 2.2 : 1);
    if (drive.brake > 0) car.speed -= CAR.brake * drive.brake * dt;
    if (drive.throttle <= 0 && drive.brake <= 0) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 140 * dt);
    if (car.speed > top) car.speed = Math.max(top, car.speed - 700 * dt);
    if (car.speed < -CAR.reverseTop) car.speed = -CAR.reverseTop;

    // The drift: most of the velocity follows the heading, the rest keeps the
    // old direction, so the tail steps out and the tyres smoke.
    const slideTarget = wantDrift ? clamp(-turn * car.speed * 0.16, -170, 170) : 0;
    const slideRate = wantDrift ? 3.2 : 6;
    car.slide += (slideTarget - car.slide) * Math.min(1, slideRate * dt);
    if (!wantDrift) car.slide *= Math.max(0, 1 - 8 * dt);
  }

  const moveAngle = car.heading + Math.atan2(car.slide, Math.max(40, Math.abs(car.speed))) * Math.sign(car.speed || 1);
  car.x += Math.cos(moveAngle) * car.speed * dt;
  car.y += Math.sin(moveAngle) * car.speed * dt;
}

/** Spin a car out: it slides, its heading whirls, and it loses its speed. */
export function spinCar(car) {
  if (car.spinning > 0 || car.speed < 120) return false;
  car.spinning = SPIN_TIME;
  car.speed *= 0.35;
  return true;
}

/**
 * A rival's drive for this step: aim at a point on its lane, braking for the
 * corner the road is about to make, and run a touch faster or slower than its
 * base pace depending on where it sits against the player, so the field stays
 * close for a whole race. The aim point moves nearer when the road turns
 * ahead — aiming far down a twisty road cuts the chord across the infield —
 * and a car that has left the road aims at the road itself to rejoin it.
 */
export function aiDrive(car, track, playerProgress, difficulty) {
  const n = track.count;
  let targetIndex;
  if (car.offTrack) {
    targetIndex = (car.sample + 3) % n;
  } else {
    const turnAhead = Math.abs(track.curvatureAt(car.sample, 14));
    const look = turnAhead > 0.6 ? 5 : turnAhead > 0.25 ? 8 : AI.lookahead;
    targetIndex = (car.sample + look) % n;
  }
  const ahead = track.samples[targetIndex];
  const nx = -Math.sin(ahead.heading);
  const ny = Math.cos(ahead.heading);
  const tx = ahead.x + nx * car.lane;
  const ty = ahead.y + ny * car.lane;
  const wantHeading = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDiff(car.heading, wantHeading) * 1.6, -1, 1);

  // Brake for the corner ahead: the sharper the road turns in the next stretch,
  // the slower the rival wants to be when it gets there.
  const turn = Math.abs(track.curvatureAt(car.sample, 26));
  const cornerSpeed = 620 - Math.min(330, turn * 1500);
  const pace = car.skill * (difficulty === 'rookie' ? AI.rookieFactor : 1);
  let target = cornerSpeed * pace;
  const gap = playerProgress - car.totalProgress;
  if (gap > 300) target += AI.catchUp;
  else if (gap < -300) target -= AI.fallBack;
  target = clamp(target, 200, CAR.topSpeed * 1.05);

  const throttle = car.speed < target ? 1 : 0;
  const brake = car.speed > target + 40 ? 1 : 0;
  const nitro = car.speed > 420 && Math.abs(turn) < 0.05 && car.nitro > 60;
  return { steer, throttle, brake, nitro };
}
