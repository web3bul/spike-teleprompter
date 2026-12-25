// Storage keys keep the app's first name: changing them would hide every saved script.
const KEY = 'spike.v1';

const SAMPLE = `Welcome to your teleprompter.

This is sample text, so you can test the mirror and your remote. Replace it with your own script whenever you are ready.

Tap the screen to pause. Tap again to carry on. Drag up or down to find your place.

Look straight into the lens, breathe, and speak as if you are talking to one person.

When the text reads correctly in the glass, you are ready to record.`;

export const DEFAULTS = {
  wpm: 130, size: 42, flipX: true, flipY: false,
  countdown: 3, bindings: {}, names: {}, capture: false,
};

export function load(storage = localStorage) {
  try { return { ...DEFAULTS, ...JSON.parse(storage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

/** Returns false when the phone refused to save (storage full or blocked). */
export function save(state, storage = localStorage) {
  try { storage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { return false; }
}

const SCRIPT = 'spike.script.';
const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** All scripts, each under its own storage key so one bad or large script cannot damage the rest. */
export class Library {
  constructor(storage = localStorage) {
    this.storage = storage;
    this.scripts = new Map();
    try {
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (!key.startsWith(SCRIPT)) continue;
        try {
          const s = JSON.parse(storage.getItem(key));
          if (typeof s?.text === 'string') this.scripts.set(s.id, s);
        } catch { /* skip an unreadable entry but leave it in storage */ }
      }
    } catch { /* storage blocked: scripts last until the app closes */ }
  }

  /** Moves the single script of older versions into the library. The old copy goes only once the new one is saved. */
  adopt(state) {
    const first = !this.scripts.size && !state.library;
    const text = typeof state.script === 'string' ? state.script : first ? SAMPLE : '';
    if (text.trim() && !this.put(this.create(text))) return;
    delete state.script;
    state.library = true;
    save(state, this.storage);
  }

  create(text = '', title = '') {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return { id, title, text, updated: Date.now() };
  }
  put(script) {
    this.scripts.set(script.id, script);
    try { this.storage.setItem(SCRIPT + script.id, JSON.stringify(script)); return true; }
    catch { return false; }
  }
  remove(id) {
    this.scripts.delete(id);
    try { this.storage.removeItem(SCRIPT + id); } catch { /* nothing stored */ }
  }
  /** Newest first; search ignores capitals and accents. */
  list(query = '') {
    const q = plain(query.trim());
    return [...this.scripts.values()]
      .filter((s) => !q || plain(`${titleOf(s)}\n${s.text}`).includes(q))
      .sort((a, b) => b.updated - a.updated);
  }
}

export function titleOf({ title, text }) {
  const line = title.trim() || text.split('\n').find((l) => l.trim())?.trim() || 'Untitled script';
  return line.length > 70 ? `${line.slice(0, 69).trimEnd()}…` : line;
}

export const countWords = (t) => (t.trim().match(/\S+/g) || []).length;
