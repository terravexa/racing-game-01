// All sound is synthesized with WebAudio: no audio files, nothing to load.
// The engine is two detuned oscillators whose pitch follows the player's
// speed; skids are filtered noise; the countdown, lap chime, boost and spin
// are short blips and sweeps; the title screen hums a slow bassline. The
// context is created lazily on the first user gesture (browsers require one)
// and everything here is a no-op until then, so headless runs stay silent.
export function createAudio() {
  let context = null;
  let master = null;
  let engineOsc1 = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let musicTimer = null;
  let muted = false;
  let musicOn = false;

  function ensure() {
    if (context) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
      engineOsc1 = context.createOscillator();
      engineOsc2 = context.createOscillator();
      engineOsc1.type = 'sawtooth';
      engineOsc2.type = 'square';
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc1.connect(engineGain);
      engineOsc2.connect(engineGain);
      engineGain.connect(master);
      engineOsc1.start();
      engineOsc2.start();
      const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = context.createBufferSource();
      skidSource.buffer = noise;
      skidSource.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      skidGain = context.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(filter);
      filter.connect(skidGain);
      skidGain.connect(master);
      skidSource.start();
      return true;
    } catch {
      context = null;
      return false;
    }
  }

  function blip(freq, seconds, type, volume, slideTo) {
    if (!context) return;
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, context.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, context.currentTime + seconds);
      gain.gain.setValueAtTime(volume, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(context.currentTime + seconds);
    } catch { /* a failed blip never stops the race */ }
  }

  const MUSIC_NOTES = [110, 0, 130.8, 0, 98, 0, 146.8, 0, 110, 0, 164.8, 0, 98, 0, 123.5, 0];

  return {
    /** Call from a user gesture: creates the context and starts the engine hum. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    isMuted() {
      return muted;
    },
    /** Engine pitch and volume follow speed (0..1) and throttle. */
    engine(speedNorm, throttle) {
      if (!context || !engineGain) return;
      const freq = 55 + speedNorm * 165;
      engineOsc1.frequency.setTargetAtTime(freq, context.currentTime, 0.05);
      engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, context.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(0.02 + speedNorm * 0.05 + (throttle ? 0.02 : 0), context.currentTime, 0.08);
    },
    /** Skid noise while drifting or off the tarmac. */
    skid(amount) {
      if (!context || !skidGain) return;
      skidGain.gain.setTargetAtTime(amount * 0.12, context.currentTime, 0.05);
    },
    countdownBeep(final) {
      blip(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.16);
    },
    lapChime() {
      blip(660, 0.12, 'sine', 0.2);
      setTimeout(() => blip(990, 0.2, 'sine', 0.2), 110);
    },
    boostWhoosh() {
      blip(220, 0.4, 'sawtooth', 0.12, 880);
    },
    spinThud() {
      blip(160, 0.3, 'triangle', 0.25, 60);
    },
    finishFanfare() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.3, 'triangle', 0.2), i * 130));
    },
    /** The title screen's slow bassline; stops when a race starts. */
    startMusic() {
      if (!ensure() || musicOn) return;
      musicOn = true;
      let step = 0;
      musicTimer = setInterval(() => {
        if (!musicOn) return;
        const note = MUSIC_NOTES[step % MUSIC_NOTES.length];
        step += 1;
        if (note) blip(note, 0.42, 'triangle', 0.1);
      }, 240);
    },
    stopMusic() {
      musicOn = false;
      if (musicTimer) {
        clearInterval(musicTimer);
        musicTimer = null;
      }
    },
  };
}
