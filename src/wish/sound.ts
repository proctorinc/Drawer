// Wishlist's own sounds, apart from the Daily Doodle's: soft, warm and short. Felt taps
// for pressing things, a breath of air for drawers, and a few plucked notes (F major
// pentatonic, so any two sit well together) for when something's done. Nothing bright,
// nothing bouncy, nothing that repeats on you. Built on the fly with Web Audio, so there's
// nothing to download, through its own quiet chain: a lowpass that takes the edge off
// everything and a soft, dark room.
//
// Always on: there's no switch for it. Best effort throughout: no Web Audio, a hidden
// tab, or audio not yet unlocked by a tap, and it quietly does nothing.

const hasWindow = typeof window !== 'undefined';

// ---- the chain ----

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let room: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function build(): AudioContext | null {
  if (!hasWindow) return null;
  if (ctx) return ctx;
  const loose = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = loose.AudioContext ?? loose.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    return null;
  }

  // A gentle limiter, so a chord never gets loud
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -20;
  glue.knee.value = 18;
  glue.ratio.value = 3;
  glue.attack.value = 0.01;
  glue.release.value = 0.3;
  glue.connect(ctx.destination);

  // Everything through a soft lowpass: warm, never brittle
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 5200;
  soften.Q.value = 0.5;
  soften.connect(glue);

  master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(soften);

  // A dark, quiet room: smoothed noise dying away over a couple of seconds
  const reverb = ctx.createConvolver();
  const seconds = 2.2;
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      smooth = smooth * 0.82 + (Math.random() * 2 - 1) * 0.18;
      data[i] = smooth * 2.4 * (1 - i / length) ** (channel ? 3.2 : 3.5);
    }
  }
  reverb.buffer = impulse;
  room = ctx.createGain();
  room.gain.value = 0.5;
  room.connect(reverb).connect(master);
  return ctx;
}

/** The running context, or null when nothing should sound right now */
function live(): AudioContext | null {
  if (hasWindow && document.visibilityState === 'hidden') return null;
  const audio = build();
  if (!audio || !master) return null;
  if (audio.state === 'suspended') void audio.resume().catch(() => {});
  // Anything queued while suspended would all go off at once on resume
  return audio.state === 'running' ? audio : null;
}

// Sounds follow taps, but wake the audio on the first touches anyway
if (hasWindow) {
  const events = ['pointerdown', 'touchend', 'click', 'keydown'];
  const unlock = () => {
    const audio = build();
    if (!audio) return;
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
    if (audio.state === 'running')
      events.forEach((type) => window.removeEventListener(type, unlock, true));
  };
  events.forEach((type) => window.addEventListener(type, unlock, true));
}

function noise(audio: AudioContext) {
  if (noiseBuffer?.sampleRate === audio.sampleRate) return noiseBuffer;
  const length = audio.sampleRate * 2;
  noiseBuffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

/** MIDI note to Hz (60 is middle C) */
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

// F major pentatonic, around the middle of a piano
const F3 = 53;
const F4 = 65;
const A4 = 69;
const C5 = 72;
const D5 = 74;
const F5 = 77;
const A5 = 81;

/** A touch of difference each time, so a run of taps doesn't sound canned */
const drift = (amount = 0.03) => 1 + (Math.random() - 0.5) * amount;

/** Connects a voice through a soft envelope to the master and, a little, the room */
function out(
  audio: AudioContext,
  node: AudioNode,
  start: number,
  {
    volume,
    attack,
    decay,
    wet = 0,
  }: { volume: number; attack: number; decay: number; wet?: number },
) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  node.connect(gain).connect(master!);
  if (wet && room) {
    const send = audio.createGain();
    send.gain.value = wet;
    gain.connect(send).connect(room);
  }
  return start + attack + decay;
}

/**
 * A soft plucked note, like a felt-hammered key: a sine with a quiet octave above that
 * fades first, and a rounded start (no click)
 */
function pluck(
  audio: AudioContext,
  note: number,
  { at = 0, volume = 0.06, decay = 0.9, wet = 0.35 } = {},
) {
  const start = audio.currentTime + 0.01 + at;
  const f = hz(note);
  const partials: Array<[number, OscillatorType, number, number]> = [
    [f, 'sine', volume, decay],
    [f * 2, 'triangle', volume * 0.18, decay * 0.35],
  ];
  for (const [freq, type, vol, length] of partials) {
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const end = out(audio, osc, start, {
      volume: vol,
      attack: 0.008,
      decay: length,
      wet,
    });
    osc.start(start);
    osc.stop(end + 0.05);
  }
}

/** Air: lowpassed noise sweeping up (something opening) or down (closing) */
function breath(
  audio: AudioContext,
  {
    at = 0,
    from = 300,
    to = 1400,
    length = 0.28,
    volume = 0.03,
    wet = 0.2,
  } = {},
) {
  const start = audio.currentTime + 0.01 + at;
  const source = audio.createBufferSource();
  source.buffer = noise(audio);
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.7;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + length);
  source.connect(filter);
  const end = out(audio, filter, start, {
    volume,
    attack: length * 0.5,
    decay: length * 0.5,
    wet,
  });
  source.start(start, Math.random() * 1.5);
  source.stop(end + 0.05);
}

/** A low, soft swell under something filling the screen */
function swell(
  audio: AudioContext,
  note: number,
  { at = 0, volume = 0.04, attack = 0.35, decay = 1.2 } = {},
) {
  const start = audio.currentTime + 0.01 + at;
  const osc = audio.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = hz(note);
  const end = out(audio, osc, start, { volume, attack, decay, wet: 0.4 });
  osc.start(start);
  osc.stop(end + 0.05);
}

/** A rounded, woody tock: a sine that drops a little, and a breath of felt on top */
function tock(
  audio: AudioContext,
  { at = 0, pitch = 560, volume = 0.05, length = 0.06 } = {},
) {
  const start = audio.currentTime + 0.005 + at;
  const f = pitch * drift();
  const osc = audio.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(f, start);
  osc.frequency.exponentialRampToValueAtTime(f * 0.72, start + length * 0.6);
  const end = out(audio, osc, start, {
    volume,
    attack: 0.003,
    decay: length,
  });
  osc.start(start);
  osc.stop(end + 0.05);

  const felt = audio.createBufferSource();
  felt.buffer = noise(audio);
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1600 * drift(0.1);
  felt.connect(filter);
  const feltEnd = out(audio, filter, start, {
    volume: volume * 0.35,
    attack: 0.002,
    decay: 0.018,
  });
  felt.start(start, Math.random() * 1.5);
  felt.stop(feltEnd + 0.05);
}

/** Plays a sound now, if it should; an old browser's missing node is skipped */
const sound =
  <TArgs extends Array<unknown>>(draw: (audio: AudioContext, ...args: TArgs) => void) =>
  (...args: TArgs) => {
    const audio = live();
    if (!audio) return;
    try {
      draw(audio, ...args);
    } catch {
      // Skip it
    }
  };

// ---- the sounds ----

/** Pressing anything: a quiet felt tock */
export const tap = sound((audio) => tock(audio));

/** Picking something (a chip, a choice): a small high note */
export const pick = sound((audio) => {
  tock(audio, { pitch: 640, volume: 0.035 });
  pluck(audio, A5, { volume: 0.028, decay: 0.35, wet: 0.25 });
});

/** Unpicking it: the same, lower and quieter */
export const unpick = sound((audio) => {
  tock(audio, { pitch: 480, volume: 0.035 });
  pluck(audio, D5, { volume: 0.02, decay: 0.25, wet: 0.2 });
});

/** A drawer or sheet coming up */
export const open = sound((audio) =>
  breath(audio, { from: 260, to: 1300, length: 0.3, volume: 0.032 }),
);

/** And going away */
export const close = sound((audio) =>
  breath(audio, { from: 1100, to: 240, length: 0.24, volume: 0.026 }),
);

/** Buying: air rising under the color as it fills the screen */
export const buying = sound((audio) => {
  breath(audio, { from: 200, to: 900, length: 0.6, volume: 0.04, wet: 0.3 });
  swell(audio, F3, { volume: 0.035, attack: 0.4, decay: 1.4 });
});

/** Bought, confirmed: a soft chord, gently strummed, and a high note over it */
export const bought = sound((audio) => {
  [F4, A4, C5].forEach((note, i) =>
    pluck(audio, note, { at: i * 0.045, volume: 0.05, decay: 1.7, wet: 0.5 }),
  );
  pluck(audio, F5, { at: 0.16, volume: 0.035, decay: 1.4, wet: 0.55 });
});

/** The color drawing back into its place: a low, soft landing */
export const land = sound((audio) =>
  tock(audio, { pitch: 230, volume: 0.06, length: 0.2 }),
);

/** A list made: a slow rising arpeggio, like a harp */
export const made = sound((audio) => {
  breath(audio, { from: 220, to: 1000, length: 0.6, volume: 0.03, wet: 0.3 });
  [F4, C5, F5, A5].forEach((note, i) =>
    pluck(audio, note, {
      at: 0.25 + i * 0.11,
      volume: 0.045 - i * 0.004,
      decay: 1.5,
      wet: 0.55,
    }),
  );
});

/** Things put on the list: two notes up */
export const added = sound((audio) => {
  pluck(audio, C5, { volume: 0.045, decay: 0.6 });
  pluck(audio, F5, { at: 0.085, volume: 0.04, decay: 0.8 });
});

/** A change saved: one settled pair of notes */
export const saved = sound((audio) => {
  pluck(audio, F4, { volume: 0.045, decay: 0.8 });
  pluck(audio, C5, { at: 0.02, volume: 0.035, decay: 0.7 });
});

/** Something taken off, or let go of: two notes down, and a little air */
export const removed = sound((audio) => {
  pluck(audio, C5, { volume: 0.035, decay: 0.45, wet: 0.25 });
  pluck(audio, F4, { at: 0.09, volume: 0.03, decay: 0.6, wet: 0.25 });
  breath(audio, { from: 900, to: 220, length: 0.26, volume: 0.018 });
});

/**
 * The sound for pressing an element: picking or unpicking for a pressable that turns
 * on and off (it says which way it's about to go), a tap for anything else
 */
export const pressSound = (el: Element) => {
  const state =
    el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed');
  if (state === 'false') pick();
  // A radio already picked stays picked: just a tap
  else if (state === 'true' && el.getAttribute('role') !== 'radio') unpick();
  else tap();
};
