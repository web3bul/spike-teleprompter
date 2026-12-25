const KEY = 'spike.v1';

const SAMPLE = `Welcome to your teleprompter.

This is sample text, so you can test the mirror and your remote. Replace it with your own script whenever you are ready.

Tap the screen to pause. Tap again to carry on. Drag up or down to find your place.

Look straight into the lens, breathe, and speak as if you are talking to one person.

When the text reads correctly in the glass, you are ready to record.`;

export const DEFAULTS = {
  script: SAMPLE, wpm: 130, size: 42, flipX: true, flipY: false,
  countdown: 3, bindings: {}, names: {}, capture: false,
};

export function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

/** Returns false when the phone refused to save (storage full or blocked). */
export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { return false; }
}

export const countWords = (t) => (t.trim().match(/\S+/g) || []).length;
