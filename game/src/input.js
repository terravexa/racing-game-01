// Keyboard and pointer input. Held keys give steering, throttle and brake;
// one-shot presses (start, pause, mute, restart, track choice) are queued as
// bit flags and taken once by the loop, so a press between two frames is never
// lost and never counted twice. Pointer presses on the canvas's touch pedals
// (left/right steer, gas, brake) drive the same way, so the game plays with
// mouse and touch as well as keys.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;
export const ACTION_LEFT = 16;
export const ACTION_RIGHT = 32;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const NITRO = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);
const TRACK_KEYS = new Set(['Digit1', 'Digit2', 'Digit3']);
const DIFF_KEYS = new Set(['KeyQ']);

export function createInput(canvas) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let nitro = false;
  let actions = 0;
  let trackPick = -1;
  let diffToggle = false;
  let lastPointer = null;
  /** Touch pedals, in canvas CSS pixels: set by the renderer each frame. */
  const pedals = { steerLeft: null, steerRight: null, gas: null, brake: null };
  const pointers = new Map();

  function pressPedal(x, y) {
    if (pedals.steerLeft && inside(x, y, pedals.steerLeft)) return 'left';
    if (pedals.steerRight && inside(x, y, pedals.steerRight)) return 'right';
    if (pedals.gas && inside(x, y, pedals.gas)) return 'gas';
    if (pedals.brake && inside(x, y, pedals.brake)) return 'brake';
    return null;
  }

  function inside(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  function recompute() {
    left = false;
    right = false;
    up = false;
    down = false;
    for (const kind of pointers.values()) {
      if (kind === 'left') left = true;
      else if (kind === 'right') right = true;
      else if (kind === 'gas') up = true;
      else if (kind === 'brake') down = true;
    }
  }

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (NITRO.has(event.code)) nitro = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (TRACK_KEYS.has(event.code)) {
      if (!event.repeat) trackPick = Number(event.code.slice(-1)) - 1;
    } else if (DIFF_KEYS.has(event.code)) {
      if (!event.repeat) diffToggle = true;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (NITRO.has(event.code)) nitro = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
    nitro = false;
    pointers.clear();
  });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    lastPointer = { x, y };
    const kind = pressPedal(x, y);
    if (kind) {
      pointers.set(event.pointerId, kind);
      recompute();
      event.preventDefault();
    } else {
      actions |= ACTION_CONFIRM;
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (pointers.delete(event.pointerId)) recompute();
  });
  canvas.addEventListener('pointercancel', (event) => {
    if (pointers.delete(event.pointerId)) recompute();
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    steer() {
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    throttle() {
      return up ? 1 : 0;
    },
    brake() {
      return down ? 1 : 0;
    },
    nitro() {
      return nitro;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** A track number key pressed since the last call, or -1. */
    takeTrackPick() {
      const pick = trackPick;
      trackPick = -1;
      return pick;
    },
    /** The last pointer press (canvas CSS pixels) since the last call, or null. */
    takePointer() {
      const pointer = lastPointer;
      lastPointer = null;
      return pointer;
    },
    /** Whether the difficulty key was pressed since the last call. */
    takeDiffToggle() {
      const toggled = diffToggle;
      diffToggle = false;
      return toggled;
    },
    /** Where the touch pedals sit this frame (canvas CSS pixels). */
    setPedals(next) {
      pedals.steerLeft = next.steerLeft;
      pedals.steerRight = next.steerRight;
      pedals.gas = next.gas;
      pedals.brake = next.brake;
    },
    /** Whether any pointer is holding a pedal right now. */
    pedalHeld() {
      return pointers.size > 0;
    },
  };
}
