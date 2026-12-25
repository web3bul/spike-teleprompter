// One JSON file with every script and setting. Restoring only adds scripts; it never overwrites one.
import { ACTIONS } from './remote.js';

// The app's first name. It stays in the file so that older backups can still be restored.
const APP = 'spike-teleprompter';

const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));

export function buildBackup(library, state, now = new Date()) {
  const { wpm, size, flipX, flipY, countdown, bindings, names, capture } = state;
  return JSON.stringify({
    app: APP, version: 1, created: now.toISOString(),
    settings: { wpm, size, flipX, flipY, countdown, bindings, names, capture },
    scripts: library.list(),
  }, null, 1);
}

export function backupName(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `bullcue-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.json`;
}

/** Checks a chosen file and keeps only values the app understands. */
export function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('That is not a BullCue backup, or the file is damaged.'); }
  if (raw?.app !== APP || !Array.isArray(raw.scripts)) throw new Error('That is not a BullCue backup file.');
  if (!(raw.version <= 1)) throw new Error('That backup was made by a newer version of BullCue. Update the app, then try again.');
  const scripts = raw.scripts
    .filter((s) => isObject(s) && typeof s.text === 'string')
    .map((s) => ({
      id: /^[a-z0-9]{1,40}$/.test(s.id) ? s.id : '',
      title: typeof s.title === 'string' ? s.title.slice(0, 200) : '',
      text: s.text,
      updated: Number.isFinite(s.updated) ? Math.min(s.updated, Date.now()) : Date.now(),
    }))
    .filter((s) => s.text.trim() || s.title.trim());
  const created = new Date(raw.created);
  return { scripts, settings: cleanSettings(raw.settings), created: Number.isNaN(+created) ? null : created };
}

function cleanSettings(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  if (Number.isFinite(raw.wpm)) out.wpm = clamp(raw.wpm, 40, 300);
  if (Number.isFinite(raw.size)) out.size = clamp(raw.size, 24, 120);
  for (const k of ['flipX', 'flipY', 'capture']) if (typeof raw[k] === 'boolean') out[k] = raw[k];
  if ([0, 3, 5, 10].includes(raw.countdown)) out.countdown = raw.countdown;
  const known = new Set(ACTIONS.map(([a]) => a));
  if (isObject(raw.bindings)) out.bindings = Object.fromEntries(Object.entries(raw.bindings).filter(([k, a]) => /\|[12]$/.test(k) && known.has(a)));
  if (isObject(raw.names)) out.names = Object.fromEntries(Object.entries(raw.names).filter(([, n]) => typeof n === 'string' && n.length <= 20));
  return out;
}

/** Sorts backup scripts into new ones, different versions of ones here, and ones already here. */
export function planRestore(library, scripts) {
  const here = library.list();
  const has = (title, text) => here.some((s) => s.text === text && s.title === title);
  const plan = { add: [], copies: [], same: 0 };
  const ids = new Set(here.map((s) => s.id));
  for (const s of scripts) {
    const copyTitle = `${s.title.trim() || s.text.trim().split('\n')[0].slice(0, 60)} (backup)`;
    if (has(s.title, s.text) || has(copyTitle, s.text)) plan.same += 1;
    else if (s.id && !ids.has(s.id)) { ids.add(s.id); plan.add.push(s); }
    else if (!s.id) plan.add.push({ ...s, id: library.create().id });
    else plan.copies.push({ ...s, id: library.create().id, title: copyTitle });
  }
  return plan;
}

/** Adds everything or nothing, so running out of space cannot leave half a restore behind. */
export function applyRestore(library, plan) {
  const done = [];
  for (const s of [...plan.add, ...plan.copies]) {
    done.push(s.id);
    if (!library.put(s)) { done.forEach((id) => library.remove(id)); return false; }
  }
  return true;
}
