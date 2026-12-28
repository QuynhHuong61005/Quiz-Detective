let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  return audioCtx;
}

export function playTone(kind: 'correct' | 'wrong' | 'clue' | 'tick' | 'win', enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  const now = ctx.currentTime;
  const playNote = (freq: number, startOffset: number, duration: number, type: OscillatorType = 'triangle', gainVal = 0.09) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(gainVal, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration);
  };

  if (kind === 'correct') {
    playNote(523.25, 0, 0.14);
    playNote(659.25, 0.1, 0.16);
    playNote(783.99, 0.2, 0.28);
  } else if (kind === 'wrong') {
    playNote(240, 0, 0.18, 'sawtooth', 0.06);
    playNote(185, 0.14, 0.28, 'sawtooth', 0.06);
  } else if (kind === 'clue') {
    playNote(440, 0, 0.12);
    playNote(554.37, 0.08, 0.12);
    playNote(880, 0.16, 0.35);
  } else if (kind === 'tick') {
    playNote(880, 0, 0.04, 'sine', 0.03);
  } else if (kind === 'win') {
    playNote(523.25, 0, 0.15);
    playNote(659.25, 0.12, 0.15);
    playNote(783.99, 0.24, 0.15);
    playNote(1046.5, 0.36, 0.45);
  }
}

export function speakVietnamese(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const clean = text.replace(/\$/g, ' ').replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 phần $2');
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'vi-VN';
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  } catch {}
}
