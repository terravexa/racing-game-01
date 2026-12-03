// The circuits: three closed loops, each a Catmull-Rom spline through control
// points, sampled into a dense centreline. A track is its samples (x, y,
// heading, distance along the loop), its width, its look, and the features
// that sit on it: boost pads that fire a car forward and oil slicks that spin
// one out. Everything a race needs to know about where the road goes lives
// here; the cars and the world only read it.
import { GRID_SIZE } from './config.js';

/** Samples per spline segment: the centreline is this dense, so a straight-line cut across a corner reads as road. */
const SAMPLES_PER_SEGMENT = 10;
/** How far apart, in samples, the lap checkpoints sit (quarters of the loop). */
const CHECKPOINT_FRACTION = 0.25;

/** One Catmull-Rom point on a closed loop, with wraparound neighbours. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Sample a closed control-point loop into dense centreline points with headings and distances. */
function sampleLoop(points) {
  const raw = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
  }
  const samples = [];
  let length = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const next = raw[(i + 1) % raw.length];
    const heading = Math.atan2(next.y - raw[i].y, next.x - raw[i].x);
    samples.push({ x: raw[i].x, y: raw[i].y, heading, dist: length });
    length += Math.hypot(next.x - raw[i].x, next.y - raw[i].y);
  }
  return { samples, length };
}

/** Curvature ahead of a sample: the heading change over the next few samples, signed. */
function curvatureAt(samples, index, ahead) {
  const n = samples.length;
  const a = samples[index].heading;
  let b = samples[(index + ahead) % n].heading;
  let turn = b - a;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  return turn;
}

export const TRACKS = [
  {
    id: 'dune',
    name: 'Dune Loop',
    place: 'Sunset Dunes',
    laps: 3,
    width: 150,
    ground: 'sand',
    blurb: 'A fast, flowing loop through the dunes. Brake late, carry speed.',
    difficulty: 'Easy · flowing',
    control: [
      { x: 360, y: 330 }, { x: 760, y: 250 }, { x: 1240, y: 260 }, { x: 1700, y: 300 },
      { x: 2080, y: 460 }, { x: 2220, y: 820 }, { x: 2060, y: 1180 }, { x: 1680, y: 1330 },
      { x: 1240, y: 1240 }, { x: 900, y: 1420 }, { x: 520, y: 1330 }, { x: 300, y: 1020 },
      { x: 250, y: 660 },
    ],
    boosts: [0.18, 0.62],
    slicks: [0.42],
  },
  {
    id: 'canyon',
    name: 'Canyon Corkscrew',
    place: 'Redrock Canyon',
    laps: 3,
    width: 140,
    ground: 'canyon',
    blurb: 'S-curves and a diving corkscrew. Early braking wins the corners.',
    difficulty: 'Medium · technical',
    control: [
      { x: 420, y: 420 }, { x: 900, y: 300 }, { x: 1380, y: 330 }, { x: 1760, y: 520 },
      { x: 1900, y: 860 }, { x: 1620, y: 1080 }, { x: 1320, y: 900 }, { x: 1080, y: 1160 },
      { x: 800, y: 1380 }, { x: 460, y: 1180 }, { x: 620, y: 880 }, { x: 300, y: 720 },
    ],
    boosts: [0.12, 0.55],
    slicks: [0.36, 0.78],
  },
  {
    id: 'harbor',
    name: 'Harbor Hairpins',
    place: 'Old Harbor',
    laps: 3,
    width: 140,
    ground: 'harbor',
    blurb: 'Tight hairpins around the docks. Slow in, fast out, mind the oil.',
    difficulty: 'Hard · tight',
    control: [
      { x: 420, y: 500 }, { x: 820, y: 320 }, { x: 1300, y: 340 }, { x: 1720, y: 480 },
      { x: 2100, y: 700 }, { x: 1960, y: 1080 }, { x: 1520, y: 1240 }, { x: 1240, y: 980 },
      { x: 900, y: 1240 }, { x: 520, y: 1080 }, { x: 700, y: 760 }, { x: 340, y: 860 },
    ],
    boosts: [0.22, 0.7],
    slicks: [0.3, 0.58, 0.86],
  },
];

/** Build a track's sampled centreline, features and bounds from its definition. */
export function buildTrack(def) {
  const { samples, length } = sampleLoop(def.control);
  const count = samples.length;
  const checkpoints = [1, 2, 3].map((q) => Math.floor(count * CHECKPOINT_FRACTION * q));
  const boosts = def.boosts.map((f) => {
    const i = Math.floor(count * f);
    return { x: samples[i].x, y: samples[i].y, index: i, usedMask: 0 };
  });
  const slicks = def.slicks.map((f) => {
    const i = Math.floor(count * f);
    return { x: samples[i].x, y: samples[i].y, index: i, radius: 34 };
  });
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x);
    maxY = Math.max(maxY, s.y);
  }
  const bounds = { x: minX - 260, y: minY - 260, width: maxX - minX + 520, height: maxY - minY + 520 };
  return { def, samples, length, count, checkpoints, boosts, slicks, bounds, curvatureAt: (i, ahead) => curvatureAt(samples, i, ahead) };
}

/**
 * The nearest centreline sample to a point, searched around a hint index (cars
 * move continuously, so the nearest sample is always near the last one).
 * Returns the sample index, the lateral offset (signed, left negative) and the
 * distance from the centreline.
 */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  const span = 24;
  let best = hint;
  let bestDist = Infinity;
  for (let d = -span; d <= span; d += 1) {
    const i = ((hint + d) % count + count) % count;
    const dx = x - samples[i].x;
    const dy = y - samples[i].y;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  // If the hint was stale (a teleport, a reset), fall back to a full scan.
  if (bestDist > 400 * 400) {
    for (let i = 0; i < count; i += 1) {
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
  }
  const s = samples[best];
  const nx = -Math.sin(s.heading);
  const ny = Math.cos(s.heading);
  const lateral = (x - s.x) * nx + (y - s.y) * ny;
  return { index: best, lateral, dist: Math.sqrt(bestDist) };
}

/** Grid slot for a car: two rows of four behind the finish line. */
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const back = 26 + row * 52;
  const i = ((Math.round(-back / (track.length / track.count)) % track.count) + track.count) % track.count;
  const s = track.samples[i];
  const nx = -Math.sin(s.heading);
  const ny = Math.cos(s.heading);
  return {
    x: s.x + nx * side * 34,
    y: s.y + ny * side * 34,
    heading: s.heading,
    sample: i,
  };
}

export { GRID_SIZE };
