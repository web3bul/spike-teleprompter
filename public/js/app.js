import { load, save, countWords, titleOf, Library } from './store.js';
import { Prompter } from './prompter.js';
import { applyRestore, backupName, buildBackup, parseBackup, planRestore } from './backup.js';
import { ACTIONS, DEFAULT_KEYS, ULANZI, Decoder, Dispatcher, Learner, PadReader, Setup, bind, keySignal, label, migrate } from './remote.js';

const $ = (id) => document.getElementById(id);
const state = load();
state.bindings = migrate(state.bindings);
const library = new Library();
library.adopt(state);
let view = 'home';
const usesRemote = () => view === 'prompter' || view === 'remote';

const persist = () => save(state);

const readingTime = (words) => {
  const secs = Math.round((words / state.wpm) * 60);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
};

/** A status line with an optional Undo. */
function notice(prefix) {
  let undo = null;
  const say = (message, onUndo = null) => {
    undo = onUndo;
    $(`${prefix}-message`).textContent = message;
    $(`${prefix}-undo`).hidden = !onUndo;
    $(`${prefix}-status`).hidden = !message;
  };
  $(`${prefix}-undo`).addEventListener('click', () => { const u = undo; say(''); u?.(); });
  return say;
}

async function readImport(file) {
  let mod;
  try { mod = await import('./importer.js'); }
  catch { throw new Error('Import is not ready yet. Connect to the internet once, then try again.'); }
  try { return await mod.readFile(file); }
  catch (err) { throw new Error(err instanceof mod.ImportError ? err.message : 'That file could not be read.'); }
}

/* ---------- Library ---------- */
const sayHome = notice('home');
let current = null;

function when(time) {
  const d = new Date(time);
  const today = d.toDateString() === new Date().toDateString();
  return today ? `Today ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}
function drawLibrary() {
  const total = library.scripts.size;
  $('search-row').hidden = total < 4 && !$('search').value;
  const found = library.list($('search').value);
  $('empty').hidden = found.length > 0;
  $('empty').textContent = total ? 'No scripts match that search.' : 'No scripts yet. Start a new one, or import a PDF, Word or text file.';
  $('scripts').replaceChildren(...found.map((script) => {
    const words = countWords(script.text);
    const li = document.createElement('li');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'open';
    const title = document.createElement('strong');
    title.dir = 'auto';
    title.textContent = titleOf(script);
    const meta = document.createElement('small');
    meta.textContent = `${readingTime(words)} · ${words} ${words === 1 ? 'word' : 'words'} · ${when(script.updated)}`;
    open.append(title, meta);
    open.addEventListener('click', () => edit(script));
    const play = document.createElement('button');
    play.type = 'button';
    play.textContent = 'Play';
    play.disabled = !words;
    play.setAttribute('aria-label', `Play ${titleOf(script)}`);
    play.addEventListener('click', () => { current = script; go('prompter'); });
    li.append(open, play);
    return li;
  }));
}
$('search').addEventListener('input', drawLibrary);
$('new').addEventListener('click', () => { edit(library.create()); $('script').focus(); });
$('import-new').addEventListener('click', () => $('files').click());
$('files').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  $('import-new').disabled = true;
  const problems = [];
  let added = 0;
  for (const file of files) {
    sayHome(`Reading ${file.name}…`);
    try {
      const script = library.create(await readImport(file), file.name.replace(/\.[^.]+$/, ''));
      if (!library.put(script)) { library.remove(script.id); throw new Error('Your phone is out of space for scripts.'); }
      added += 1;
    } catch (err) { problems.push(`${file.name}: ${err.message}`); }
  }
  $('import-new').disabled = false;
  if (added) $('search').value = '';
  sayHome([added && `Imported ${added} ${added === 1 ? 'script' : 'scripts'}.`, ...problems].filter(Boolean).join(' '));
  drawLibrary();
});

/* ---------- Editor ---------- */
const say = notice('script');
let replaced = null; // text removed by the last import, paste or clear

function edit(script) {
  current = script;
  go('edit');
}
function saveCurrent() {
  current.updated = Date.now();
  $('save-error').hidden = library.put(current);
}
function drawEditor() {
  const words = countWords(current.text);
  $('stats').textContent = words ? `${words} words, about ${readingTime(words)} at ${state.wpm} words/min` : 'Paste or type your script to begin.';
  $('start').disabled = !words;
  $('name').placeholder = titleOf({ title: '', text: current.text });
  drawSettings();
}
function openEditor() {
  $('name').value = current.title;
  $('script').value = current.text;
  $('save-error').hidden = true;
  $('keyboard-help').hidden = true;
  replaced = null;
  say('');
  drawEditor();
}
/** Leaving an emptied script always offers its text back; a script with no name either is dropped. */
function leaveEditor() {
  if (current.text.trim()) return;
  const script = current;
  const text = replaced;
  const named = script.title.trim();
  if (!named) library.remove(script.id);
  if (text) {
    sayHome(named ? `“${titleOf(script)}” is now empty.` : 'Removed an empty script.',
      () => { script.text = text; library.put(script); drawLibrary(); });
  }
}
function replaceScript(text, message) {
  const old = current.text;
  const script = current;
  current.text = $('script').value = text;
  $('script').scrollTop = 0;
  replaced = old.trim() ? old : null;
  saveCurrent(); drawEditor();
  say(message, replaced && (() => { if (current === script) { replaceScript(old, ''); say(''); replaced = null; } }));
}
$('script').addEventListener('input', (e) => { current.text = e.target.value; replaced = null; say(''); saveCurrent(); drawEditor(); });
$('name').addEventListener('input', (e) => { current.title = e.target.value; saveCurrent(); });
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const target = current;
  $('import').disabled = true;
  say(`Reading ${file.name}…`);
  try {
    const text = await readImport(file);
    if (view === 'edit' && current === target) replaceScript(text, `Imported ${file.name}.`);
  } catch (err) { say(err.message); }
  $('import').disabled = false;
});
$('paste').addEventListener('click', async () => {
  let text = '';
  try { text = await navigator.clipboard.readText(); }
  catch { say('Paste was not allowed. Touch and hold the script box, then choose Paste.'); return; }
  if (text.trim()) replaceScript(text, 'Pasted.'); else say('There is no text to paste. Copy your script first.');
});
$('clear-script').addEventListener('click', () => { replaceScript('', 'Cleared.'); $('script').focus(); });
$('duplicate').addEventListener('click', () => {
  const copy = library.create(current.text, `${titleOf(current)} copy`);
  if (!library.put(copy)) { library.remove(copy.id); say('Your phone is out of space for scripts.'); return; }
  edit(copy);
  say('This is the copy.');
});
$('delete').addEventListener('click', () => {
  const script = current;
  library.remove(script.id);
  replaced = null;
  current = null;
  go('home');
  sayHome(`Deleted “${titleOf(script)}”.`, () => { library.put(script); drawLibrary(); });
});

function drawSettings() {
  for (const b of document.querySelectorAll('[data-flip]')) {
    b.setAttribute('aria-pressed', String(b.dataset.flip === `${+state.flipX}${+state.flipY}`));
  }
  $('countdown').value = String(state.countdown);
}
$('countdown').addEventListener('change', (e) => { state.countdown = Number(e.target.value); persist(); });
for (const b of document.querySelectorAll('[data-flip]')) {
  b.addEventListener('click', () => {
    state.flipX = b.dataset.flip[0] === '1';
    state.flipY = b.dataset.flip[1] === '1';
    persist(); drawSettings();
  });
}

// iOS hides its keyboard while a Bluetooth one is connected, and the remote counts as one.
const vv = window.visualViewport;
const keyboardShowing = () => !vv || innerHeight - vv.height * vv.scale > 120;
$('script').addEventListener('focus', () => setTimeout(() => {
  $('keyboard-help').hidden = document.activeElement !== $('script') || !matchMedia('(pointer: coarse)').matches || keyboardShowing();
}, 900));
vv?.addEventListener('resize', () => { if (keyboardShowing()) $('keyboard-help').hidden = true; });

/* ---------- Backup ---------- */
const sayBackup = (message) => { $('backup-message').textContent = message; };
let restore = null;

function drawBackup() {
  const scripts = library.list();
  const changed = scripts.filter((s) => s.updated > (state.lastBackup || 0)).length;
  $('backup-now').disabled = !scripts.length;
  $('backup-last').textContent = state.lastBackup
    ? `Last backup: ${when(state.lastBackup)}. ${changed ? `${changed} ${changed === 1 ? 'script' : 'scripts'} added or changed since.` : 'Nothing has changed since.'}`
    : 'You have not made a backup yet.';
  $('restore-plan').hidden = !restore;
  $('restore-pick').hidden = !!restore;
}
$('backup-now').addEventListener('click', async () => {
  const now = new Date();
  const file = new File([buildBackup(library, state, now)], backupName(now), { type: 'application/json' });
  const touch = matchMedia('(pointer: coarse)').matches;
  try {
    if (touch && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      sayBackup('Backup created. Check that it is where you saved it.');
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      sayBackup(`Downloaded ${file.name}.`);
    }
    state.lastBackup = +now;
    persist();
  } catch (err) {
    sayBackup(err.name === 'AbortError' ? 'Backup cancelled. Nothing was saved.' : 'The backup could not be saved. Please try again.');
  }
  drawBackup();
});
$('restore-pick').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  sayBackup('');
  try {
    if (file.size > 40e6) throw new Error('That file is too large to be a BullCue backup.');
    const backup = parseBackup(await file.text());
    if (view !== 'backup') return;
    const plan = planRestore(library, backup.scripts);
    restore = { plan, settings: backup.settings };
    const n = (count, text) => count && `${count} ${text}`;
    $('restore-title').textContent = backup.created ? `Backup from ${when(backup.created)}` : 'Backup';
    $('restore-detail').textContent = `${[
      n(plan.add.length, 'to add'), n(plan.copies.length, 'different from yours, added as separate copies'), n(plan.same, 'already here'),
    ].filter(Boolean).join(', ') || 'It has no scripts'}.`;
    // On a phone that has not been set up yet, the old settings are wanted too.
    $('restore-settings').checked = !Object.keys(state.bindings).length;
  } catch (err) { restore = null; sayBackup(err.message); }
  drawBackup();
});
$('restore-cancel').addEventListener('click', () => { restore = null; drawBackup(); });
$('restore-go').addEventListener('click', () => {
  const { plan, settings } = restore;
  const count = plan.add.length + plan.copies.length;
  restore = null;
  if (!applyRestore(library, plan)) sayBackup('Your phone is out of space, so nothing was restored.');
  else {
    const withSettings = $('restore-settings').checked;
    if (withSettings) { Object.assign(state, settings); state.bindings = migrate(state.bindings); persist(); $('capture').checked = state.capture; }
    sayBackup(`${count ? `Restored ${count} ${count === 1 ? 'script' : 'scripts'}` : 'No scripts needed restoring'}${withSettings ? ', and your settings.' : '.'}`);
  }
  drawBackup();
});

/* ---------- Prompter ---------- */
const prompter = new Prompter({
  stage: $('stage'), mirror: $('mirror'), text: $('text'), count: $('count'),
  toast: $('toast'), progress: $('progress'), awake: $('awake'),
}, state, {
  onChange: persist,
  onControls(visible, running) {
    $('controls').hidden = !visible;
    $('play').textContent = running ? 'Pause' : 'Play';
    $('wpm').textContent = state.wpm;
    $('size').textContent = state.size;
    $('flip-x').setAttribute('aria-pressed', String(state.flipX));
    $('flip-y').setAttribute('aria-pressed', String(state.flipY));
  },
});
for (const b of document.querySelectorAll('[data-do]')) {
  b.addEventListener('click', () => {
    if (b.dataset.do === 'play' && !prompter.running) prompter.controls(false);
    prompter.do(b.dataset.do);
  });
}

/* ---------- Remote screen ---------- */
const seen = new Map();
let learner = null;
let learning = null;
let setup = null;

function stopLearning() { learner?.cancel(); learner = null; learning = null; setup = null; drawSetup(); }

function record(signal, detail) {
  const row = seen.get(signal) || { n: 0, detail };
  row.n += 1;
  seen.set(signal, row);
  $('last').textContent = label(signal, state.names);
  $('last-note').textContent = 'Your iPhone can hear this button.';
  drawSeen();
  learner?.press(signal);
  if (setup) { setup.press(signal); if (setup) drawSetup(); }
}
function drawSetup(done = false) {
  $('setup-idle').hidden = !!setup;
  $('setup-active').hidden = !setup;
  $('setup-done').hidden = !done;
  if (!setup?.step) return;
  $('setup-step').textContent = `Button ${setup.i + 1} of ${setup.steps.length}`;
  $('setup-ask').textContent = `Press ${setup.step[2]}`;
  $('setup-note').textContent = setup.note;
}
$('setup-start').addEventListener('click', () => {
  stopLearning();
  setup = new Setup(ULANZI, (bindings, names) => {
    const found = Object.keys(names).length > 0;
    if (found) { state.bindings = bindings; state.names = names; persist(); }
    setup = null;
    drawSetup(found); drawSeen(); drawActions();
  });
  drawActions(); drawSetup();
});
$('setup-skip').addEventListener('click', () => { setup.next(); if (setup) drawSetup(); });
$('setup-cancel').addEventListener('click', stopLearning);

function drawSeen() {
  $('seen').replaceChildren(...[...seen].map(([signal, r]) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = label(signal, state.names);
    const n = document.createElement('span');
    n.textContent = `${r.n}×`;
    li.append(name, n);
    return li;
  }));
  $('copy').hidden = $('clear').hidden = !seen.size;
}
function drawActions() {
  $('actions').replaceChildren(...ACTIONS.map(([action, title]) => {
    const custom = Object.entries(state.bindings).find(([, a]) => a === action)?.[0];
    const defaults = Object.keys(DEFAULT_KEYS)
      .filter((k) => k.startsWith('key:') && DEFAULT_KEYS[k] === action && !state.bindings[`${k}|1`]);
    const li = document.createElement('li');
    const text = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = title;
    const small = document.createElement('small');
    const active = learning === action;
    if (active) small.textContent = 'Press the button now, once or twice quickly.';
    else if (custom) {
      const [signal, presses] = custom.split('|');
      small.textContent = label(signal, state.names) + (presses === '2' ? ', pressed twice' : '');
    } else small.textContent = defaults.length ? defaults.map((d) => label(d, state.names)).slice(0, 2).join(' or ') : 'Not set';
    text.append(strong, small);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'small';
    btn.textContent = active ? 'Cancel' : 'Set';
    btn.setAttribute('aria-label', `${btn.textContent}: ${title}`);
    btn.addEventListener('click', () => {
      stopLearning();
      if (!active) {
        learning = action;
        learner = new Learner((signal, presses) => {
          state.bindings = bind(state.bindings, action, signal, presses);
          stopLearning(); persist(); drawActions();
        });
      }
      drawActions();
    });
    li.classList.toggle('active', active);
    li.append(text, btn);
    return li;
  }));
}
$('clear').addEventListener('click', () => {
  seen.clear(); drawSeen();
  $('last').textContent = 'Waiting';
  $('last-note').textContent = 'Press any button on the remote.';
});
$('copy').addEventListener('click', async () => {
  const text = [...seen].map(([s, r]) => `${s} (${r.detail}) x${r.n}`).join('\n');
  try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; }
  catch { $('copy').textContent = 'Could not copy'; }
  setTimeout(() => { $('copy').textContent = 'Copy results'; }, 1500);
});
$('reset-buttons').addEventListener('click', () => { stopLearning(); state.bindings = {}; state.names = {}; persist(); drawSeen(); drawActions(); });
$('capture').checked = state.capture;
$('capture').addEventListener('change', (e) => { state.capture = e.target.checked; persist(); grabFocus(); });

/* ---------- Remote input ---------- */
const dispatcher = new Dispatcher(() => state.bindings, (a) => prompter.do(a));
const trap = $('trap');
// Backup listening: some remotes only reach a focused text field.
function grabFocus() {
  if (state.capture && usesRemote()) trap.focus({ preventScroll: true });
  else trap.blur();
}
const decoder = new Decoder();
let lastKeyAt = 0;
function signalIn(signal, detail, repeat = false) {
  if (view === 'remote' && !repeat) record(signal, detail);
  if (view === 'prompter') dispatcher.press(signal, repeat);
}
addEventListener('keydown', (e) => {
  if (!usesRemote() || e.metaKey || e.ctrlKey || e.altKey) return;
  lastKeyAt = performance.now();
  const signal = decoder.read(keySignal(e));
  if (!signal) { e.preventDefault(); return; } // release codes and duplicates
  const onButton = document.activeElement?.matches('button:focus-visible, summary:focus-visible, input[type=checkbox]:focus-visible');
  if (onButton && !learner && !setup && ['Enter', 'Space'].includes(e.code)) return; // keyboard users pressing a control
  if (learner || setup || (view === 'remote' ? e.code !== 'Tab' : dispatcher.handles(signal))) e.preventDefault();
  signalIn(signal, `key=${e.key} code=${e.code} keyCode=${e.keyCode}`, e.repeat);
});
trap.addEventListener('input', () => {
  const typed = trap.value;
  trap.value = '';
  if (typed && performance.now() - lastKeyAt > 60) signalIn(`key:${typed}`, 'text only');
});
const pads = new PadReader((s) => signalIn(s, 'game controller'));
(function poll() { if (usesRemote()) pads.poll(); requestAnimationFrame(poll); })();
// Drop focus after a tap so the remote's Enter or Space never re-presses that button.
addEventListener('click', (e) => {
  if (!usesRemote() || e.detail === 0) return;
  if (document.activeElement !== trap) document.activeElement?.blur();
  grabFocus();
});

/* ---------- Navigation ---------- */
let cameFrom = 'home'; // where closing the prompter returns to
function go(next) {
  if (view === 'prompter') { prompter.hide(); dispatcher.cancel(); }
  if (view === 'edit' && next === 'home' && current) leaveEditor();
  if (next === 'prompter') cameFrom = view;
  if (next !== 'home') sayHome('');
  stopLearning();
  view = next;
  for (const v of ['home', 'edit', 'prompter', 'remote', 'backup']) $(v).hidden = v !== next;
  document.activeElement?.blur();
  scrollTo(0, 0);
  if (next === 'home') drawLibrary();
  if (next === 'edit') openEditor();
  if (next === 'backup') { restore = null; sayBackup(''); drawBackup(); }
  if (next === 'remote') { drawSeen(); drawActions(); }
  if (next === 'prompter') prompter.show(current.text);
  grabFocus();
}
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => go(b.dataset.go === 'back' ? cameFrom : b.dataset.go));

const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = !!installed;
drawLibrary();
navigator.storage?.persist?.().catch(() => {}); // ask the phone not to clear scripts to free space
if ('serviceWorker' in navigator) {
  // Load a new release straight away, but never while prompting or setting up the remote.
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating && view === 'home') location.reload(); });
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
