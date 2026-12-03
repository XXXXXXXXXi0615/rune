let _audioCtx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!_audioCtx) {
    const Ctor = typeof window !== 'undefined'
      ? (window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
    if (!Ctor) throw new Error('AUDIO_UNAVAILABLE');
    _audioCtx = new Ctor();
  }
  if (_audioCtx.state === 'suspended') {
    // a rejected resume (autoplay policy) must stay silent, not throw
    void _audioCtx.resume().catch(() => {});
  }
  return _audioCtx;
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.08) {
  try {
    const ctx = getCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  } catch {
    /* audio is best-effort: a blocked context must never break the caller */
  }
}

function playNoise(duration: number, volume = 0.03) {
  try {
    const ctx = getCtx();
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.max(0, 1 - i / bufferSize);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(ctx.currentTime);
  } catch {
    /* audio is best-effort: a blocked context must never break the caller */
  }
}

export function playPrinterStart() {
  playTone(800, 0.08, 'square', 0.04);
  setTimeout(() => playTone(1000, 0.06, 'square', 0.03), 60);
  setTimeout(() => playTone(600, 0.1, 'sawtooth', 0.02), 120);
}

export function playPrinterFeed() {
  playNoise(0.12, 0.02);
  playTone(2000, 0.04, 'square', 0.02);
}

export function playPrinterTear() {
  playNoise(0.15, 0.04);
  playTone(300, 0.08, 'sawtooth', 0.03);
}

export function playComplete() {
  playTone(880, 0.08, 'sine', 0.06);
  setTimeout(() => playTone(1100, 0.12, 'sine', 0.05), 80);
  setTimeout(() => playTone(1320, 0.15, 'sine', 0.04), 160);
}

export function playPunch() {
  playTone(150, 0.06, 'square', 0.06);
  setTimeout(() => playTone(100, 0.04, 'square', 0.04), 30);
}

/* ── Thermal receipt printer (Everyday Archive B1.1) ─────────────────────
   Synthesised, not sampled: no external asset, no licence question, and the
   level stays far below Music Island playback.
   `playThermalFeedCue` = 0.52s motor + paper hiss · `playThermalCompleteCue`
   = 0.11s soft tick. Both are pure cues; policy lives in
   `features/everydayArchive/thermalPrinterSound.ts`. */

function noiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
  const size = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function playThermalFeedCue(volumeScale = 1) {
  const scale = Math.max(0, Math.min(1, volumeScale));
  if (scale === 0) return;
  const ctx = getCtx();
  const now = ctx.currentTime;
  const duration = 0.52;
  const peak = Math.max(0.0002, scale * 0.028);

  /* motor: low saw through a low-pass, with a slow wobble so it reads mechanical */
  const motor = ctx.createOscillator();
  motor.type = 'sawtooth';
  motor.frequency.setValueAtTime(56, now);
  const wobble = ctx.createOscillator();
  wobble.type = 'sine';
  wobble.frequency.setValueAtTime(7.5, now);
  const wobbleDepth = ctx.createGain();
  wobbleDepth.gain.setValueAtTime(3.2, now);
  wobble.connect(wobbleDepth);
  wobbleDepth.connect(motor.frequency);

  const motorFilter = ctx.createBiquadFilter();
  motorFilter.type = 'lowpass';
  motorFilter.frequency.setValueAtTime(340, now);
  motorFilter.Q.setValueAtTime(0.9, now);

  const motorGain = ctx.createGain();
  motorGain.gain.setValueAtTime(0.0001, now);
  motorGain.gain.linearRampToValueAtTime(peak, now + 0.05);
  motorGain.gain.setValueAtTime(peak, now + duration - 0.14);
  motorGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  motor.connect(motorFilter);
  motorFilter.connect(motorGain);
  motorGain.connect(ctx.destination);
  motor.start(now);
  wobble.start(now);
  motor.stop(now + duration);
  wobble.stop(now + duration);

  /* paper: narrow band hiss, deliberately quieter than the motor */
  const hiss = ctx.createBufferSource();
  hiss.buffer = noiseBuffer(ctx, duration);
  const hissFilter = ctx.createBiquadFilter();
  hissFilter.type = 'bandpass';
  hissFilter.frequency.setValueAtTime(1700, now);
  hissFilter.Q.setValueAtTime(0.7, now);
  const hissGain = ctx.createGain();
  hissGain.gain.setValueAtTime(0.0001, now);
  hissGain.gain.linearRampToValueAtTime(peak * 0.42, now + 0.07);
  hissGain.gain.setValueAtTime(peak * 0.42, now + duration - 0.18);
  hissGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  hiss.connect(hissFilter);
  hissFilter.connect(hissGain);
  hissGain.connect(ctx.destination);
  hiss.start(now);
  hiss.stop(now + duration);
}

export function playThermalCompleteCue(volumeScale = 1) {
  const scale = Math.max(0, Math.min(1, volumeScale));
  if (scale === 0) return;
  const ctx = getCtx();
  const now = ctx.currentTime;
  const duration = 0.11;
  const peak = Math.max(0.0002, scale * 0.02);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1180, now);
  osc.frequency.exponentialRampToValueAtTime(1560, now + 0.05);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}
