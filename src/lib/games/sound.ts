/**
 * Zero-dependency Web Audio API synthesizer for subtle, tactile game audio.
 * Respects user mute preference stored in localStorage.
 */

const MUTE_KEY = "cc_games_muted";

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (isGamesMuted()) return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === "suspended") {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function isGamesMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setGamesMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // ignore storage failures
  }
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = "sine",
  gainPeak = 0.08,
  delay = 0,
  freqEnd?: number,
) {
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const gameSound = {
  move() {
    playTone(210, 0.08, "triangle", 0.1, 0, 120);
  },
  capture() {
    playTone(320, 0.07, "triangle", 0.11, 0, 140);
    playTone(170, 0.09, "sine", 0.08, 0.035, 95);
  },
  check() {
    playTone(587.33, 0.14, "sine", 0.08, 0);
    playTone(880, 0.22, "sine", 0.07, 0.07);
  },
  dice() {
    for (let i = 0; i < 4; i++) {
      playTone(280 + i * 70, 0.045, "square", 0.025, i * 0.04, 180);
    }
  },
  hop() {
    playTone(340, 0.07, "sine", 0.06, 0, 520);
  },
  ladder() {
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      playTone(f, 0.16, "sine", 0.07, i * 0.065);
    });
  },
  snake() {
    [520, 420, 320, 210].forEach((f, i) => {
      playTone(f, 0.14, "triangle", 0.06, i * 0.065, f * 0.85);
    });
  },
  card() {
    playTone(480, 0.06, "triangle", 0.05, 0, 260);
  },
  uno() {
    playTone(659.25, 0.12, "triangle", 0.1, 0);
    playTone(987.77, 0.26, "sine", 0.1, 0.09);
  },
  penalty() {
    playTone(240, 0.14, "sawtooth", 0.035, 0, 150);
    playTone(180, 0.22, "sawtooth", 0.035, 0.1, 120);
  },
  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone(f, 0.36, "sine", 0.09, i * 0.095);
    });
  },
  reaction() {
    playTone(720, 0.09, "sine", 0.04, 0, 960);
  },
};
