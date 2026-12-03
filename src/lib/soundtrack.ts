/**
 * MoneyMoves soundtrack — synthesised in the browser with the Web Audio API.
 *
 * No audio files, no CDN, no copyrighted music: every note is generated
 * from oscillators and filtered noise at runtime, so the story works fully
 * offline from the bundle. The sound differs per persona (tempo, key, chord
 * progression, drum energy and waveform all change), and the intensity
 * rises on the big moments (biggest-spend slide) by opening the filter,
 * adding hats and lifting the drum layer.
 *
 * Sound starts ONLY after the user starts the story. The AudioContext is
 * unlocked by the upload tap itself (see unlockAudio): the file picker
 * breaks the gesture chain, so a context created when the story mounts
 * arrives suspended on iOS Safari and never makes a sound. Volume is set
 * to be clearly audible on a phone speaker: the music sits under the
 * story, but it must actually be heard.
 */

export type SoundMood =
  | "driving" // Big Spender, GigaSpender, Baller, Main Character: loud, driving, upbeat
  | "chill" // Saver, Steady Hand, Ghost: calm, mellow
  | "night" // Night Owl, Vampire: late-night smooth
  | "warm"; // Generous One, Foodie, Weekend Warrior: warm and upbeat

/** Persona name -> soundtrack mood. */
export function moodForPersona(personaName: string): SoundMood {
  switch (personaName) {
    case "The Big Spender":
    case "The GigaSpender":
    case "The Baller":
    case "The Main Character":
      return "driving";
    case "The Saver":
    case "The Steady Hand":
    case "The Ghost":
      return "chill";
    case "The Night Owl":
    case "The Vampire":
      return "night";
    case "The Generous One":
    case "The Foodie":
    case "The Weekend Warrior":
      return "warm";
    default:
      return "chill";
  }
}

interface MoodConfig {
  bpm: number;
  /** Root note as a MIDI number. */
  root: number;
  /** Semitone offsets for the chord progression (one chord per bar). */
  progression: number[][];
  /** Chord tones, semitone offsets from the chord root. */
  chordTones: number[];
  /** Scale for the pluck melody, semitone offsets from root. */
  scale: number[];
  padWave: OscillatorType;
  bassWave: OscillatorType;
  /** 0..1: how busy the hats are. */
  hatDensity: number;
  /** 0..1: how present the kick is. */
  kickLevel: number;
  /** Lowpass cutoff for the pad, Hz. */
  padCutoff: number;
  /** Swing: 0 = straight, ~0.2 = swung hats. */
  swing: number;
}

const MOODS: Record<SoundMood, MoodConfig> = {
  driving: {
    bpm: 126,
    root: 45, // A2
    progression: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 1, 5, 8], [-4, 0, 3, 10]],
    chordTones: [0, 3, 7, 10],
    scale: [0, 3, 5, 7, 10, 12, 15],
    padWave: "sawtooth",
    bassWave: "square",
    hatDensity: 1,
    kickLevel: 1,
    padCutoff: 1400,
    swing: 0,
  },
  chill: {
    bpm: 72,
    root: 48, // C3
    progression: [[0, 4, 7, 11], [-3, 0, 4, 7], [-5, -1, 2, 5], [-3, 0, 4, 10]],
    chordTones: [0, 4, 7, 11],
    scale: [0, 2, 4, 7, 9, 12, 14],
    padWave: "triangle",
    bassWave: "sine",
    hatDensity: 0.25,
    kickLevel: 0.25,
    padCutoff: 800,
    swing: 0,
  },
  night: {
    bpm: 88,
    root: 43, // G2
    progression: [[0, 3, 7, 10], [-2, 2, 5, 8], [-4, 0, 3, 7], [-7, -4, 0, 3]],
    chordTones: [0, 3, 7, 10],
    scale: [0, 3, 5, 6, 7, 10, 12],
    padWave: "triangle",
    bassWave: "sine",
    hatDensity: 0.5,
    kickLevel: 0.5,
    padCutoff: 1000,
    swing: 0.18,
  },
  warm: {
    bpm: 102,
    root: 50, // D3
    progression: [[0, 4, 7, 11], [-2, 2, 5, 9], [-4, 0, 3, 7], [-5, -1, 2, 7]],
    chordTones: [0, 4, 7, 11],
    scale: [0, 2, 4, 7, 9, 12, 16],
    padWave: "triangle",
    bassWave: "triangle",
    hatDensity: 0.6,
    kickLevel: 0.6,
    padCutoff: 1200,
    swing: 0.08,
  },
};

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Testable summary of a mood's audible character (tempo, key, energy). */
export function describeMood(mood: SoundMood): {
  bpm: number;
  root: number;
  hatDensity: number;
  kickLevel: number;
  padCutoff: number;
  padWave: OscillatorType;
} {
  const m = MOODS[mood];
  return {
    bpm: m.bpm,
    root: m.root,
    hatDensity: m.hatDensity,
    kickLevel: m.kickLevel,
    padCutoff: m.padCutoff,
    padWave: m.padWave,
  };
}

const MUTE_KEY = "moneymoves-muted";

/** Master gain: clearly audible on a phone speaker (was 0.14, too quiet
 *  to hear at all on iOS). Individual voices stay small relative to it. */
const MASTER_GAIN = 0.5;

/** A context unlocked by a real user gesture, shared with the engine. */
let unlockedCtx: AudioContext | null = null;

/**
 * Create (or resume) the shared AudioContext. MUST be called from a real
 * user gesture — the upload tap — because the file picker breaks the
 * gesture chain: by the time the story mounts, the file-change event
 * carries no gesture, and iOS Safari leaves a context created there
 * suspended forever. Calling this on the tap means the story starts on
 * a context that is already running.
 */
export function unlockAudio(): void {
  try {
    if (!unlockedCtx || unlockedCtx.state === "closed") {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      unlockedCtx = new AC();
    }
    if (unlockedCtx.state === "suspended") {
      void unlockedCtx.resume().catch(() => undefined);
    }
  } catch {
    // No Web Audio here: the story just plays silent.
  }
}

export function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // private mode: choice just doesn't persist
  }
}

/**
 * Generative soundtrack engine. One instance per story session; call
 * start() from a user gesture, setIntensity() on big slides, stop() on exit.
 */
export class SoundtrackEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private mood: MoodConfig = MOODS.chill;
  private intensity = 0; // 0..1, raised on big moments
  private muted = false;
  private bar = 0;
  private nextBarTime = 0;
  private step = 0;

  /** Create the AudioContext. Must be called from a user gesture. */
  start(mood: SoundMood, muted: boolean) {
    this.stop();
    this.mood = MOODS[mood];
    this.muted = muted;
    this.bar = 0;
    this.step = 0;
    // Prefer the context the upload tap already unlocked (running); only
    // create one here as a fallback — that path may stay suspended on
    // iOS until the next tap, and the story shows a "Tap for sound" pill.
    if (unlockedCtx && unlockedCtx.state !== "closed") {
      this.ctx = unlockedCtx;
    } else {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      unlockedCtx = this.ctx;
    }
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = muted ? 0 : MASTER_GAIN;
    this.master.connect(ctx.destination);

    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = "lowpass";
    this.padFilter.frequency.value = this.mood.padCutoff;
    this.padFilter.connect(this.master);

    // 1s of white noise, reused for hats.
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.nextBarTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 100);
    this.playIntro();
  }

  /** Short two-note chime on story start, so it is instantly obvious
   *  that sound is on. Skipped when muted. If the context is still
   *  suspended it plays the moment it resumes (currentTime stands still
   *  while suspended, so the notes wait). */
  private playIntro() {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const t = ctx.currentTime + 0.05;
    this.tone({
      freq: midiToFreq(this.mood.root + 24),
      at: t,
      dur: 0.5,
      type: "sine",
      vol: 0.3,
      attack: 0.01,
      dest: this.master,
    });
    this.tone({
      freq: midiToFreq(this.mood.root + 31),
      at: t + 0.14,
      dur: 0.7,
      type: "sine",
      vol: 0.3,
      attack: 0.01,
      dest: this.master,
    });
  }

  /** 0 = calm, 1 = peak moment (biggest spend). */
  setIntensity(v: number) {
    this.intensity = Math.max(0, Math.min(1, v));
    if (this.padFilter && this.ctx) {
      const target = this.mood.padCutoff * (1 + this.intensity * 1.6);
      this.padFilter.frequency.setTargetAtTime(target, this.ctx.currentTime, 0.4);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, this.ctx.currentTime, 0.15);
    }
  }

  /** Resume a context the autoplay policy left suspended. Call from any
   *  user gesture (tap, keypress) and on unmute. */
  resume() {
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  /** Test hook: force the context suspended — the iOS condition
   *  headless browsers cannot reproduce (their contexts start running). */
  suspend() {
    if (this.ctx && this.ctx.state === "running") {
      void this.ctx.suspend().catch(() => undefined);
    }
  }

  /** Test/diagnostics accessors. */
  state(): string {
    return this.ctx ? this.ctx.state : "closed";
  }
  isMuted(): boolean {
    return this.muted;
  }
  barsPlayed(): number {
    return this.bar;
  }
  currentMood(): SoundMood {
    return (Object.keys(MOODS) as SoundMood[]).find((k) => MOODS[k] === this.mood) ?? "chill";
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      if (this.ctx === unlockedCtx) unlockedCtx = null;
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.master = null;
    this.padFilter = null;
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx) return;
    const barLen = (60 / this.mood.bpm) * 4;
    // Schedule up to ~0.4s ahead.
    while (this.nextBarTime < ctx.currentTime + 0.4) {
      this.scheduleBar(this.nextBarTime, this.bar);
      this.nextBarTime += barLen;
      this.bar++;
    }
  }

  private scheduleBar(t: number, barIndex: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.padFilter) return;
    const m = this.mood;
    const beatLen = 60 / m.bpm;
    const chord = m.progression[barIndex % m.progression.length];
    const rootMidi = m.root + 12; // pad sits an octave up

    // Pad: one soft chord per bar, slow attack, slow release.
    for (const tone of chord) {
      this.tone({
        freq: midiToFreq(rootMidi + tone),
        at: t,
        dur: (60 / m.bpm) * 4 * 1.05,
        type: m.padWave,
        vol: 0.05,
        attack: 0.8,
        dest: this.padFilter,
      });
      // Gentle detune shimmer, a few cents apart.
      this.tone({
        freq: midiToFreq(rootMidi + tone) * 1.003,
        at: t,
        dur: (60 / m.bpm) * 4 * 1.05,
        type: m.padWave,
        vol: 0.03,
        attack: 0.8,
        dest: this.padFilter,
      });
    }

    // Bass: root on beats 1 and 3 (and 4 when intense).
    const bassNotes = [0, 2];
    if (this.intensity > 0.5) bassNotes.push(3);
    for (const beat of bassNotes) {
      this.tone({
        freq: midiToFreq(m.root + chord[0]),
        at: t + beat * beatLen,
        dur: beatLen * 0.9,
        type: m.bassWave,
        vol: 0.16,
        attack: 0.01,
        dest: this.master,
      });
    }

    // Kick: four on the floor for driving, softer pulse otherwise.
    const kickBeats = m.kickLevel >= 1 ? [0, 1, 2, 3] : m.kickLevel >= 0.5 ? [0, 2] : [0];
    for (const beat of kickBeats) {
      this.kick(t + beat * beatLen, 0.5 * m.kickLevel + this.intensity * 0.3);
    }

    // Hats: 8th notes, density by mood, all of them when intense.
    const hatSteps = 8;
    for (let s = 0; s < hatSteps; s++) {
      const onBeat = s % 2 === 0;
      const densityGate = onBeat || Math.random() < m.hatDensity + this.intensity * 0.5;
      if (!densityGate) continue;
      let at = t + (s * beatLen) / 2;
      if (m.swing > 0 && s % 2 === 1) at += beatLen * m.swing * 0.5;
      this.hat(at, onBeat ? 0.10 : 0.05);
    }

    // Pluck melody: sparse, pentatonic, one or two notes per bar.
    const melodyNotes = this.intensity > 0.5 ? 2 : 1;
    for (let i = 0; i < melodyNotes; i++) {
      if (Math.random() < 0.35) continue;
      const scaleTone = m.scale[Math.floor(Math.random() * m.scale.length)];
      const beat = i === 0 ? 1 : 3;
      this.tone({
        freq: midiToFreq(m.root + 24 + scaleTone),
        at: t + beat * beatLen + (m.swing > 0 ? beatLen * m.swing * 0.25 : 0),
        dur: beatLen * 1.4,
        type: "sine",
        vol: 0.10,
        attack: 0.01,
        dest: this.master,
      });
    }
  }

  private tone(opts: {
    freq: number;
    at: number;
    dur: number;
    type: OscillatorType;
    vol: number;
    attack: number;
    dest: AudioNode;
  }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.value = opts.freq;
    gain.gain.setValueAtTime(0, opts.at);
    gain.gain.linearRampToValueAtTime(opts.vol, opts.at + opts.attack);
    gain.gain.setTargetAtTime(0, opts.at + opts.attack + opts.dur * 0.4, opts.dur * 0.25);
    osc.connect(gain);
    gain.connect(opts.dest);
    osc.start(opts.at);
    osc.stop(opts.at + opts.dur + 0.5);
  }

  private kick(at: number, vol: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    gain.gain.setValueAtTime(Math.min(0.5, vol), at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(at);
    osc.stop(at + 0.25);
  }

  private hat(at: number, vol: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 7000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(at, Math.random() * 0.5);
    src.stop(at + 0.08);
  }
}
