// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between six screens: title
// (with the championship's opening round to pick), countdown, play, paused,
// race results and the season champion. A three-race championship runs one
// race on each track, starting from the round picked on the title screen.
//
// ?seed=N fixes the race. ?shot=title|race|drift|finish (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, CHAMP_KEY, LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { TRACKS } from './tracks.js';
import { createWorld, EVENT_BOOST, EVENT_FINISH, EVENT_LAP, EVENT_SPIN, RACE_DONE, RACE_RUNNING } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_SEASON, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const input = createInput(canvas);
const renderer = createRenderer(canvas, input);
const audio = createAudio();

/** The best lap ever, kept between visits (this browser only). */
function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch { /* storage can be off: the best lap then lasts this visit only */ }
}

function readChamp() {
  try {
    return Number.parseInt(window.localStorage.getItem(CHAMP_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveChamp(value) {
  try {
    window.localStorage.setItem(CHAMP_KEY, String(value));
  } catch { /* as above */ }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const state = world.state;
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen, {
      trackIndex: state.trackIndex,
      difficulty: state.difficulty,
      bestLap: readBest(),
      muted: audio.isMuted(),
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let trackIndex = 0;
  let difficulty = 'rookie';
  let bestLap = readBest();
  let champBest = readChamp();
  let accumulator = 0;
  let last = performance.now();
  let prevLit = 0;
  let goBeeped = false;
  let muted = false;

  const state = world.state;
  world.setupRace(trackIndex, difficulty);
  world.startAttract();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each lap.
  function announce(message) {
    status.textContent = message;
  }

  function startChampionship() {
    audio.unlock();
    audio.stopMusic();
    world.resetSeason();
    world.setupRace(trackIndex, difficulty);
    screen = SCREEN_COUNTDOWN;
    prevLit = 0;
    goBeeped = false;
    announce(`${TRACKS[trackIndex].name}. Lights out soon.`);
  }

  function nextRace() {
    audio.unlock();
    trackIndex = (state.trackIndex + 1) % TRACKS.length;
    world.setupRace(trackIndex, difficulty);
    screen = SCREEN_COUNTDOWN;
    prevLit = 0;
    goBeeped = false;
    announce(`${TRACKS[trackIndex].name}. Lights out soon.`);
  }

  function restartRace() {
    audio.unlock();
    world.setupRace(state.trackIndex, difficulty);
    screen = SCREEN_COUNTDOWN;
    prevLit = 0;
    goBeeped = false;
    announce('Restart. Lights out soon.');
  }

  function backToTitle() {
    world.setupRace(trackIndex, difficulty);
    world.startAttract();
    screen = SCREEN_TITLE;
    audio.startMusic();
    announce('Golden Hour GP. Pick a track and press Enter to race.');
  }

  function playerDrive() {
    return {
      steer: input.steer(),
      throttle: input.throttle(),
      brake: input.brake(),
      nitro: input.nitro(),
    };
  }

  function handleTitleInput() {
    const pick = input.takeTrackPick();
    if (pick >= 0 && pick < TRACKS.length) {
      trackIndex = pick;
      world.setupRace(trackIndex, difficulty);
      world.startAttract();
    }
    if (input.takeDiffToggle()) difficulty = difficulty === 'rookie' ? 'pro' : 'rookie';
    const pointer = input.takePointer();
    if (pointer) {
      const hit = renderer.hitTitle(pointer.x, pointer.y);
      if (hit && hit.kind === 'track') {
        trackIndex = hit.index;
        world.setupRace(trackIndex, difficulty);
        world.startAttract();
        input.takeActions();
        return;
      }
      if (hit && hit.kind === 'diff') {
        difficulty = difficulty === 'rookie' ? 'pro' : 'rookie';
        input.takeActions();
        return;
      }
      // A click anywhere else on the title starts the championship.
      input.takeActions();
      startChampionship();
      return;
    }
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      muted = !muted;
      audio.setMuted(muted);
    }
    if (actions & ACTION_CONFIRM) {
      startChampionship();
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      muted = !muted;
      audio.setMuted(muted);
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) startChampionship();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER || screen === SCREEN_SEASON)) {
      restartRace();
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_OVER) {
      if (state.seasonOver) screen = SCREEN_SEASON;
      else nextRace();
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_SEASON) {
      backToTitle();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, playerDrive(), true);
      return;
    }
    if (screen === SCREEN_PAUSED || screen === SCREEN_OVER || screen === SCREEN_SEASON) return;
    const events = world.step(STEP, playerDrive(), true);
    if (events & EVENT_LAP) {
      audio.lapChime();
      announce(`Lap ${Math.min(state.player.lap, LAPS)} of ${LAPS}.`);
    }
    if (events & EVENT_BOOST) audio.boostWhoosh();
    if (events & EVENT_SPIN) {
      audio.spinThud();
      announce('Spun out!');
    }
    if (events & EVENT_FINISH) {
      audio.finishFanfare();
      announce(`Finished. Place ${state.player.place}.`);
    }
    if (state.phase === RACE_DONE && screen !== SCREEN_OVER && screen !== SCREEN_SEASON) {
      if (state.player.bestLap > 0 && (bestLap === 0 || state.player.bestLap < bestLap)) {
        bestLap = state.player.bestLap;
        saveBest(bestLap);
      }
      if (state.seasonOver) {
        const myPoints = state.points[state.player.index];
        if (myPoints > champBest) {
          champBest = myPoints;
          saveChamp(champBest);
        }
        screen = SCREEN_SEASON;
        announce('Championship over.');
      } else {
        screen = SCREEN_OVER;
        announce(`Race over. Place ${state.player.place}.`);
      }
    }
    // Countdown beeps: one per light, a higher one at GO; then the race screen.
    const lit = Math.min(3, Math.floor(state.countdown / 0.75) + 1);
    if (state.phase === RACE_RUNNING && !goBeeped) {
      audio.countdownBeep(true);
      goBeeped = true;
    } else if (lit > prevLit && state.countdown > 0) {
      audio.countdownBeep(false);
    }
    prevLit = lit;
    if (screen === SCREEN_COUNTDOWN && state.phase === RACE_RUNNING && state.raceTime > 0.5) {
      screen = SCREEN_PLAY;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (screen === SCREEN_TITLE) handleTitleInput();
    else handleActions();
    while (accumulator >= STEP) {
      if (screen === SCREEN_TITLE || screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) step();
      accumulator -= STEP;
    }
    const player = state.player;
    audio.engine(Math.min(1, Math.abs(player.speed) / 620), input.throttle() > 0);
    audio.skid(player.drifting || player.offTrack ? Math.min(1, Math.abs(player.speed) / 500) : 0);
    window.__screen = screen;
    renderer.draw(state, screen, {
      trackIndex,
      difficulty,
      bestLap,
      muted,
    });
  }

  // Leaving the tab pauses a running race rather than letting rivals drive unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Golden Hour GP. Pick a track and press Enter to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

// For headless play-tests: the world's live state, read-only from outside.
window.__world = world.state;
