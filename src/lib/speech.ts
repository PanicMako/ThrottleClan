// Voice guidance. Speech goes to the system output device — with a Sena or
// Cardo paired to the computer as the audio output it plays in the helmet.
let enabled = true;
let voiceName: string | null = null;
let volume = 1;

export function configureSpeech(opts: { enabled?: boolean; voice?: string | null; volume?: number }) {
  if (opts.enabled !== undefined) enabled = opts.enabled;
  if (opts.voice !== undefined) voiceName = opts.voice;
  if (opts.volume !== undefined) volume = opts.volume;
}

export function voices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
}

/** Hooks so group voice can duck remote audio while guidance speaks. */
export const speechEvents = { onStart: () => {}, onEnd: () => {} };

export function say(text: string, priority: 'normal' | 'urgent' = 'normal') {
  if (!enabled || typeof speechSynthesis === 'undefined') return;
  if (priority === 'urgent') speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.02;
  u.volume = volume;
  const v = voiceName ? speechSynthesis.getVoices().find((x) => x.name === voiceName) : undefined;
  if (v) u.voice = v;
  u.onstart = () => speechEvents.onStart();
  u.onend = () => speechEvents.onEnd();
  speechSynthesis.speak(u);
}
