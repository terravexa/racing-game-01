// Drawing only: the world's state and the current screen in, pixels out. A
// camera follows the player's car and eases wider as it goes faster; the HUD
// stays in screen space, off the road. The track is drawn as a thick stroked
// centreline with a red-and-white curb ring, a dashed centre line and a
// chequered start line, so one screenshot shows the circuit, the cars, the
// lap counter, the speed and a finish line that means something.
import { CAR, FIELD, FONT, GRID_SIZE, LAPS, PALETTE, POINTS } from './config.js';
import { TRACKS } from './tracks.js';
import { RACE_DONE, RACE_RUNNING } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_SEASON = 'season';

const CAM_BASE = 0.82;

function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}

function formatSpeed(unitsPerSecond) {
  return Math.round(Math.abs(unitsPerSecond) * 0.38);
}

export function createRenderer(canvas, input) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, cssScale: 1, cssX: 0, cssY: 0 };
  const fonts = new Map();
  let decorations = null;
  let decorationTrack = -1;
  let titleHits = [];
  let touchMode = 'ontouchstart' in window;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
    view.cssScale = view.scale / ratio;
    view.cssX = view.x / ratio;
    view.cssY = view.y / ratio;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function textOutlined(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.lineWidth = Math.max(3, size / 8);
    context.strokeStyle = 'rgba(20, 12, 30, 0.85)';
    context.strokeText(value, x, y);
    context.fillStyle = color;
    context.fillText(value, x, y);
  }

  /** Deterministic decoration for a track: dunes, rocks, trees, tyre stacks. */
  function buildDecorations(track) {
    let seed = 1234567 + track.def.id.length * 7919;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const items = [];
    for (let i = 0; i < 90; i += 1) {
      items.push({
        kind: rand() < 0.6 ? 'dot' : 'rock',
        x: track.bounds.x + rand() * track.bounds.width,
        y: track.bounds.y + rand() * track.bounds.height,
        r: 14 + rand() * 46,
        shade: rand(),
      });
    }
    for (let i = 0; i < 26; i += 1) {
      const s = track.samples[Math.floor(rand() * track.count)];
      const side = rand() < 0.5 ? -1 : 1;
      const off = track.def.width / 2 + 34 + rand() * 60;
      const nx = -Math.sin(s.heading);
      const ny = Math.cos(s.heading);
      items.push({ kind: 'tyre', x: s.x + nx * side * off, y: s.y + ny * side * off, r: 12 + rand() * 6, shade: rand() });
    }
    return items;
  }

  function groundColor(track) {
    if (track.def.ground === 'canyon') return PALETTE.trackCanyon;
    if (track.def.ground === 'harbor') return PALETTE.trackHarbor;
    return PALETTE.sand;
  }

  function drawGround(state, cam) {
    const track = state.track;
    context.fillStyle = groundColor(track);
    context.fillRect(cam.left, cam.top, cam.right - cam.left, cam.bottom - cam.top);
    if (decorationTrack !== state.trackIndex) {
      decorations = buildDecorations(track);
      decorationTrack = state.trackIndex;
    }
    for (const d of decorations) {
      if (d.x < cam.left - 80 || d.x > cam.right + 80 || d.y < cam.top - 80 || d.y > cam.bottom + 80) continue;
      if (d.kind === 'dot') {
        context.fillStyle = d.shade < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)';
        context.beginPath();
        context.ellipse(d.x, d.y, d.r, d.r * 0.55, d.shade * 3, 0, Math.PI * 2);
        context.fill();
      } else if (d.kind === 'rock') {
        context.fillStyle = 'rgba(0,0,0,0.18)';
        context.beginPath();
        context.arc(d.x, d.y, d.r * 0.5, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillStyle = '#22222a';
        context.beginPath();
        context.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#3a3a44';
        context.beginPath();
        context.arc(d.x, d.y, d.r * 0.6, 0, Math.PI * 2);
        context.fill();
      }
    }
    if (track.def.ground === 'harbor') {
      context.fillStyle = PALETTE.water;
      context.fillRect(cam.left, cam.top, 180, cam.bottom - cam.top);
      context.fillStyle = 'rgba(255,255,255,0.10)';
      for (let y = cam.top; y < cam.bottom; y += 90) {
        context.fillRect(cam.left + 30, y + ((y / 90) % 2) * 40, 90, 3);
      }
    }
  }

  function tracePath(track) {
    context.beginPath();
    context.moveTo(track.samples[0].x, track.samples[0].y);
    for (let i = 1; i < track.count; i += 1) context.lineTo(track.samples[i].x, track.samples[i].y);
    context.closePath();
  }

  function drawTrack(state) {
    const track = state.track;
    const w = track.def.width;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    tracePath(track);
    context.lineWidth = w + 18;
    context.strokeStyle = PALETTE.curbRed;
    context.stroke();
    tracePath(track);
    context.lineWidth = w + 18;
    context.strokeStyle = PALETTE.curbWhite;
    context.setLineDash([42, 42]);
    context.stroke();
    context.setLineDash([]);
    tracePath(track);
    context.lineWidth = w;
    context.strokeStyle = PALETTE.asphalt;
    context.stroke();
    tracePath(track);
    context.lineWidth = 4;
    context.strokeStyle = PALETTE.line;
    context.setLineDash([26, 34]);
    context.globalAlpha = 0.75;
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
    // The chequered start/finish line across the road at sample 0.
    const s = track.samples[0];
    const nx = -Math.sin(s.heading);
    const ny = Math.cos(s.heading);
    const cols = 8;
    const rows = 2;
    const cell = w / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? '#f2efe4' : '#16161c';
        const along = (r - 1) * 9;
        const across = -w / 2 + c * cell;
        const cx = s.x + Math.cos(s.heading) * along + nx * across;
        const cy = s.y + Math.sin(s.heading) * along + ny * across;
        context.save();
        context.translate(cx, cy);
        context.rotate(s.heading);
        context.fillRect(0, 0, 9, cell + 1);
        context.restore();
      }
    }
    // Boost pads: green chevrons on the road.
    for (const pad of track.boosts) {
      const ps = track.samples[pad.index];
      context.save();
      context.translate(pad.x, pad.y);
      context.rotate(ps.heading);
      context.fillStyle = '#39d353';
      context.beginPath();
      context.moveTo(-16, -26);
      context.lineTo(10, 0);
      context.lineTo(-16, 26);
      context.lineTo(-4, 0);
      context.closePath();
      context.fill();
      context.restore();
    }
    // Oil slicks: dark pools with a slick shine.
    for (const slick of track.slicks) {
      context.fillStyle = 'rgba(12, 10, 16, 0.85)';
      context.beginPath();
      context.ellipse(slick.x, slick.y, slick.radius, slick.radius * 0.62, 0.4, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(120, 90, 200, 0.35)';
      context.beginPath();
      context.ellipse(slick.x - 8, slick.y - 6, slick.radius * 0.45, slick.radius * 0.25, 0.4, 0, Math.PI * 2);
      context.fill();
    }
    // Skid marks, fading.
    context.lineWidth = 5;
    context.lineCap = 'round';
    for (const skid of state.skids) {
      if (skid.life <= 0) continue;
      context.strokeStyle = `rgba(15, 12, 18, ${0.55 * skid.life})`;
      context.beginPath();
      context.moveTo(skid.x1, skid.y1);
      context.lineTo(skid.x2, skid.y2);
      context.stroke();
    }
    // Drift and spin smoke.
    for (const puff of state.smoke) {
      if (puff.life <= 0) continue;
      context.fillStyle = `rgba(225, 220, 205, ${0.4 * puff.life})`;
      context.beginPath();
      context.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCar(car) {
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.heading);
    // Boost flame behind the car.
    if (car.boost > 0 && car.speed > 200) {
      context.fillStyle = 'rgba(255, 150, 40, 0.9)';
      context.beginPath();
      context.moveTo(-CAR.length / 2, -7);
      context.lineTo(-CAR.length / 2 - 22 - Math.random() * 10, 0);
      context.lineTo(-CAR.length / 2, 7);
      context.closePath();
      context.fill();
    }
    // Shadow, body, nose, cockpit, wing and number.
    context.fillStyle = 'rgba(0, 0, 0, 0.35)';
    context.beginPath();
    context.roundRect(-CAR.length / 2 + 2, -CAR.width / 2 + 3, CAR.length, CAR.width, 7);
    context.fill();
    context.fillStyle = car.color;
    context.beginPath();
    context.roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    context.fill();
    context.fillStyle = car.dark;
    context.fillRect(-CAR.length / 2, -CAR.width / 2, 8, CAR.width);
    context.fillStyle = '#1c2430';
    context.beginPath();
    context.roundRect(-4, -8, 16, 16, 4);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.85)';
    context.beginPath();
    context.roundRect(6, -8, 8, 16, 3);
    context.fill();
    context.fillStyle = car.dark;
    context.font = `bold 11px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(car.index + 1), -CAR.length / 2 + 14, 0);
    context.restore();
    if (car.isPlayer) {
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(car.x, car.y - 34);
      context.lineTo(car.x - 8, car.y - 46);
      context.lineTo(car.x + 8, car.y - 46);
      context.closePath();
      context.fill();
    }
  }

  function drawMinimap(state, x, y, w, h) {
    const track = state.track;
    const b = track.bounds;
    const scale = Math.min(w / b.width, h / b.height);
    const ox = x + (w - b.width * scale) / 2;
    const oy = y + (h - b.height * scale) / 2;
    context.fillStyle = 'rgba(20, 14, 30, 0.72)';
    context.beginPath();
    context.roundRect(x - 6, y - 6, w + 12, h + 12, 8);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1;
    context.stroke();
    context.lineJoin = 'round';
    context.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const s = track.samples[i];
      const px = ox + (s.x - b.x) * scale;
      const py = oy + (s.y - b.y) * scale;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.lineWidth = 5;
    context.strokeStyle = '#8b93a3';
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.isPlayer ? '#ffffff' : car.color;
      context.beginPath();
      context.arc(ox + (car.x - b.x) * scale, oy + (car.y - b.y) * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawHud(state, extra) {
    const player = state.player;
    const track = state.track;
    context.textBaseline = 'alphabetic';
    // Top-left: lap, position, race time.
    textOutlined(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 28, 62, 40, PALETTE.text, 'left', 'bold');
    textOutlined(`POS ${player.place}/${GRID_SIZE}`, 28, 102, 28, player.place <= 3 ? PALETTE.gold : PALETTE.text, 'left', 'bold');
    textOutlined(formatTime(state.raceTime), 28, 134, 20, PALETTE.muted, 'left');
    // Top-centre: this lap (the last lap, once the race is done) and the best lap.
    const lapTime = state.phase === RACE_DONE ? player.lastLap : state.raceTime - player.lapStart;
    textOutlined(`LAP ${formatTime(lapTime)}`, FIELD.width / 2, 44, 22, PALETTE.text, 'center');
    textOutlined(`BEST ${formatTime(state.bestLapEver)}`, FIELD.width / 2, 72, 18, PALETTE.muted, 'center');
    // Top-right: the circuit map.
    drawMinimap(state, FIELD.width - 236, 22, 208, 128);
    textOutlined(track.def.name, FIELD.width - 28, 178, 18, PALETTE.text, 'right');
    // Bottom-right: speed and nitro.
    textOutlined(`${formatSpeed(player.speed)}`, FIELD.width - 28, FIELD.height - 66, 64, PALETTE.text, 'right', 'bold');
    textOutlined('km/h', FIELD.width - 28, FIELD.height - 36, 18, PALETTE.muted, 'right');
    const nitroX = FIELD.width - 228;
    const nitroY = FIELD.height - 26;
    context.fillStyle = 'rgba(20, 14, 30, 0.72)';
    context.beginPath();
    context.roundRect(nitroX, nitroY, 200, 14, 7);
    context.fill();
    context.fillStyle = player.nitro > 25 ? '#39d353' : '#e5534b';
    context.beginPath();
    context.roundRect(nitroX + 2, nitroY + 2, 196 * (player.nitro / 100), 10, 5);
    context.fill();
    text('NITRO — SHIFT', nitroX + 100, nitroY - 8, 13, PALETTE.muted, 'center');
    // Bottom-left: championship standing.
    const myPoints = state.points[player.index];
    textOutlined(`${track.def.place} · ${state.difficulty === 'rookie' ? 'ROOKIE' : 'PRO'}`, 28, FIELD.height - 66, 20, PALETTE.text, 'left', 'bold');
    textOutlined(`CHAMPIONSHIP ${myPoints} PTS`, 28, FIELD.height - 38, 16, PALETTE.muted, 'left');
    // Flashes: new lap, best lap, final lap — never over the results screens.
    if (state.lapFlash > 0 && extra.screen !== SCREEN_OVER && extra.screen !== SCREEN_SEASON) {
      context.globalAlpha = Math.min(1, state.lapFlash);
      const label = player.lap > LAPS ? 'FINISH!' : player.lap === LAPS ? 'FINAL LAP' : `LAP ${player.lap}`;
      textOutlined(label, FIELD.width / 2, 190, 44, PALETTE.gold, 'center', 'bold');
      context.globalAlpha = 1;
    }
    if (player.offTrack) {
      textOutlined('OFF TRACK', FIELD.width / 2, FIELD.height - 120, 26, PALETTE.red, 'center', 'bold');
    }
    if (touchMode) drawPedals();
    if (extra.muted) text('MUTED (M)', FIELD.width - 28, FIELD.height - 110, 14, PALETTE.muted, 'right');
  }

  function drawPedals() {
    const pads = [
      { key: 'steerLeft', x: 24, y: FIELD.height - 150, w: 84, h: 84, label: '◀' },
      { key: 'steerRight', x: 120, y: FIELD.height - 150, w: 84, h: 84, label: '▶' },
      { key: 'gas', x: FIELD.width - 208, y: FIELD.height - 150, w: 84, h: 84, label: 'GAS' },
      { key: 'brake', x: FIELD.width - 112, y: FIELD.height - 150, w: 84, h: 84, label: 'BRK' },
    ];
    const rects = {};
    for (const p of pads) {
      context.fillStyle = 'rgba(20, 14, 30, 0.45)';
      context.beginPath();
      context.roundRect(p.x, p.y, p.w, p.h, 12);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.35)';
      context.lineWidth = 2;
      context.stroke();
      text(p.label, p.x + p.w / 2, p.y + p.h / 2 + 8, 22, PALETTE.text, 'center', 'bold');
      rects[p.key] = { x: view.cssX + p.x * view.cssScale, y: view.cssY + p.y * view.cssScale, w: p.w * view.cssScale, h: p.h * view.cssScale };
    }
    input.setPedals(rects);
  }

  function drawCountdown(state) {
    const lit = Math.min(3, Math.floor(state.countdown / 0.75) + 1);
    const go = state.phase === RACE_RUNNING;
    for (let i = 0; i < 3; i += 1) {
      context.fillStyle = 'rgba(20, 14, 30, 0.72)';
      context.beginPath();
      context.arc(FIELD.width / 2 - 90 + i * 90, 150, 34, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = go ? PALETTE.green : i < lit ? PALETTE.red : '#3a3348';
      context.beginPath();
      context.arc(FIELD.width / 2 - 90 + i * 90, 150, 26, 0, Math.PI * 2);
      context.fill();
    }
    if (go) textOutlined('GO!', FIELD.width / 2, 250, 64, PALETTE.green, 'center', 'bold');
  }

  function drawPanel(title, lines, prompt, width) {
    const w = width || 620;
    const lineH = 32;
    const height = 150 + lines.length * lineH + 70;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(20, 14, 30, 0.88)';
    context.beginPath();
    context.roundRect(x, y, w, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text(title, FIELD.width / 2, y + 72, 46, PALETTE.text, 'center', 'bold');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 130 + i * lineH, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.gold, 'center');
  }

  function drawTrackMap(track, x, y, w, h, highlight) {
    const b = track.bounds;
    const scale = Math.min(w / b.width, h / b.height);
    const ox = x + (w - b.width * scale) / 2;
    const oy = y + (h - b.height * scale) / 2;
    context.lineJoin = 'round';
    context.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const s = track.samples[i];
      const px = ox + (s.x - b.x) * scale;
      const py = oy + (s.y - b.y) * scale;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.lineWidth = Math.max(10, 16 * scale * 4);
    context.strokeStyle = highlight ? PALETTE.gold : '#8b93a3';
    context.stroke();
  }

  /** Wrap a line of canvas text into lines of at most `maxWidth` pixels. */
  function wrapText(value, size, maxWidth) {
    context.font = `${size}px ${FONT}`;
    const words = value.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line === '' ? word : `${line} ${word}`;
      if (context.measureText(next).width > maxWidth && line !== '') {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line !== '') lines.push(line);
    return lines;
  }

  function drawTitle(state, extra) {
    titleHits = [];
    // No pedals on the title screen: forget any from the last race.
    input.setPedals({ steerLeft: null, steerRight: null, gas: null, brake: null });
    const track = state.track;
    context.fillStyle = 'rgba(16, 10, 26, 0.82)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    drawTrackMap(track, 330, 108, 620, 300, true);
    textOutlined('GOLDEN HOUR GP', FIELD.width / 2, 84, 58, PALETTE.text, 'center', 'bold');
    text('A sunset championship · 3 tracks · 8 cars · 3 laps', FIELD.width / 2, 116, 20, PALETTE.muted, 'center');
    const cardW = 300;
    const cardH = 148;
    const gap = 24;
    const totalW = cardW * 3 + gap * 2;
    const startX = (FIELD.width - totalW) / 2;
    const cardY = 440;
    for (let i = 0; i < TRACKS.length; i += 1) {
      const t = TRACKS[i];
      const cx = startX + i * (cardW + gap);
      const selected = i === extra.trackIndex;
      context.fillStyle = selected ? 'rgba(245, 166, 35, 0.22)' : 'rgba(20, 14, 30, 0.8)';
      context.beginPath();
      context.roundRect(cx, cardY, cardW, cardH, 12);
      context.fill();
      context.strokeStyle = selected ? PALETTE.panelEdge : 'rgba(255,255,255,0.2)';
      context.lineWidth = selected ? 3 : 1;
      context.stroke();
      text(`${i + 1} · ${t.name}`, cx + cardW / 2, cardY + 36, 22, PALETTE.text, 'center', 'bold');
      text(t.place, cx + cardW / 2, cardY + 66, 17, PALETTE.muted, 'center');
      text(t.difficulty, cx + cardW / 2, cardY + 94, 16, PALETTE.gold, 'center');
      const blurb = wrapText(t.blurb, 14, cardW - 28);
      for (let b = 0; b < Math.min(2, blurb.length); b += 1) {
        text(blurb[b], cx + cardW / 2, cardY + 120 + b * 20, 14, PALETTE.muted, 'center');
      }
      titleHits.push({ kind: 'track', index: i, x: view.cssX + cx * view.cssScale, y: view.cssY + cardY * view.cssScale, w: cardW * view.cssScale, h: cardH * view.cssScale });
    }
    const diffY = cardY + cardH + 26;
    text(`Difficulty: ${extra.difficulty === 'rookie' ? 'ROOKIE' : 'PRO'}  (Q to change)`, FIELD.width / 2, diffY, 19, PALETTE.text, 'center');
    titleHits.push({ kind: 'diff', x: view.cssX + (FIELD.width / 2 - 160) * view.cssScale, y: view.cssY + (diffY - 24) * view.cssScale, w: 320 * view.cssScale, h: 34 * view.cssScale });
    text('↑/W accelerate · ↓/S brake · ←/→ steer · SHIFT nitro · P pause · M mute', FIELD.width / 2, diffY + 30, 17, PALETTE.muted, 'center');
    text('1/2/3 pick a track · Enter or click to start the championship', FIELD.width / 2, diffY + 58, 19, PALETTE.gold, 'center');
    if (extra.bestLap > 0) text(`Best lap ever ${formatTime(extra.bestLap)}`, FIELD.width / 2, diffY + 88, 16, PALETTE.muted, 'center');
  }

  function drawResults(state, extra) {
    const results = state.results || [];
    const rows = results.map((car, p) => {
      const time = car.finishTime > 0 ? formatTime(car.finishTime) : '—';
      const pts = `+${POINTS[p]} PTS`;
      return `${p + 1}.  ${car.name}  ·  ${car.carName}  ·  ${time}  ·  best ${formatTime(car.bestLap)}  ·  ${pts}`;
    });
    const title = state.seasonOver ? 'CHAMPIONSHIP OVER' : `${state.trackDef.name} — RESULTS`;
    const prompt = state.seasonOver
      ? 'Enter: new season · R: restart this race'
      : 'Enter: next race · R: restart this race';
    const lines = [...rows, '', `Your championship total: ${state.points[state.player.index]} PTS`];
    drawPanel(title, lines, prompt, 760);
    if (state.seasonOver && state.champion) {
      textOutlined(`${state.champion.name === 'You' ? 'YOU ARE' : `${state.champion.name.toUpperCase()} IS`} THE GOLDEN HOUR CHAMPION`, FIELD.width / 2, 96, 30, PALETTE.gold, 'center', 'bold');
    }
  }

  function drawSeason(state) {
    drawResults(state, {});
  }

  /** Paint one frame: the world through the camera, then the HUD or a panel. */
  function draw(state, screen, extra) {
    extra.screen = screen;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (screen === SCREEN_TITLE) {
      context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
      drawTitle(state, extra);
      return;
    }
    const player = state.player;
    const speedNorm = Math.min(1, Math.abs(player.speed) / 620);
    const camScale = CAM_BASE - speedNorm * 0.16;
    const lookX = player.x + Math.cos(player.heading) * player.speed * 0.22;
    const lookY = player.y + Math.sin(player.heading) * player.speed * 0.22;
    const scale = view.scale * camScale;
    const cx = FIELD.width / 2;
    const cy = FIELD.height / 2;
    const cam = {
      left: lookX - cx / camScale,
      top: lookY - cy / camScale,
      right: lookX + cx / camScale,
      bottom: lookY + cy / camScale,
    };
    context.setTransform(scale, 0, 0, scale, view.x + cx * view.scale - lookX * scale, view.y + cy * view.scale - lookY * scale);
    drawGround(state, cam);
    drawTrack(state);
    for (const car of state.cars) drawCar(car);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_COUNTDOWN) {
      drawHud(state, extra);
      drawCountdown(state);
    } else if (screen === SCREEN_PLAY) {
      drawHud(state, extra);
    } else if (screen === SCREEN_PAUSED) {
      drawHud(state, extra);
      drawPanel('Paused', ['The race will wait for you.', '', 'Controls: ↑ accelerate · ↓ brake · ←/→ steer · SHIFT nitro'], 'P or Enter to resume');
    } else if (screen === SCREEN_OVER) {
      drawHud(state, extra);
      drawResults(state, extra);
    } else if (screen === SCREEN_SEASON) {
      drawHud(state, extra);
      drawSeason(state);
    }
  }

  /** A title-screen click (canvas CSS pixels) names what it hit, or null. */
  function hitTitle(x, y) {
    for (const h of titleHits) {
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
    }
    return null;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, hitTitle, setTouchMode(value) { touchMode = value; } };
}
