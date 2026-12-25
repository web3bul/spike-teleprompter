import { load, save, countWords } from './store.js';
import { Prompter } from './prompter.js';
import { ACTIONS, DEFAULT_KEYS, ULANZI, Decoder, Dispatcher, Learner, PadReader, Setup, bind, keySignal, label, migrate } from './remote.js';

const $ = (id) => document.getElementById(id);
const state = load();
state.bindings = migrate(state.bindings);
let view = 'home';

const persist = () => { $('save-error').hidden = save(state); };

/* ---------- Script screen ---------- */
function drawHome() {
  const words = countWords(state.script);
  const secs = Math.round((words / state.wpm) * 60);
  $('stats').textContent = words
    ? `${words} words, about ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} at ${state.wpm} words/min`
    : 'Paste or type your script to begin.';
  $('start').disabled = !words;
  for (const b of document.querySelectorAll('[data-flip]')) {
    b.setAttribute('aria-pressed', String(b.dataset.flip === `${+state.flipX}${+state.flipY}`));
  }
  $('countdown').value = String(state.countdown);
}
$('script').value = state.script;
$('script').addEventListener('input', (e) => { say(''); state.script = e.target.value; persist(); drawHome(); });
$('countdown').addEventListener('change', (e) => { state.countdown = Number(e.target.value); persist(); });
for (const b of document.querySelectorAll('[data-flip]')) {
  b.addEventListener('click', () => {
    state.flipX = b.dataset.flip[0] === '1';
    state.flipY = b.dataset.flip[1] === '1';
    persist(); drawHome();
  });
}

// Every replacement can be undone, so an import never costs the user a script.
let previous = null;
function say(message, undo = null) {
  previous = undo;
  $('script-message').textContent = message;
  $('undo').hidden = undo === null;
  $('script-status').hidden = !message;
}
function replaceScript(text, message) {
  const old = state.script;
  state.script = $('script').value = text;
  $('script').scrollTop = 0;
  persist(); drawHome();
  say(message, old.trim() ? old : null);
}
$('undo').addEventListener('click', () => { if (previous !== null) replaceScript(previous, ''); say(''); });
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  $('import').disabled = true;
  say(`Reading ${file.name}…`);
  try {
    const { readFile, ImportError } = await import('./importer.js');
    try { replaceScript(await readFile(file), `Imported ${file.name}.`); }
    catch (err) { say(err instanceof ImportError ? err.message : 'That file could not be read.'); }
  } catch { say('Import is not ready yet. Connect to the internet once, then try again.'); }
  $('import').disabled = false;
});
$('paste').addEventListener('click', async () => {
  let text = '';
  try { text = await navigator.clipboard.readText(); }
  catch { say('Paste was not allowed. Touch and hold the script box, then choose Paste.'); return; }
  if (text.trim()) replaceScript(text, 'Pasted.'); else say('There is no text to paste. Copy your script first.');
});
$('clear-script').addEventListener('click', () => { replaceScript('', 'Cleared.'); $('script').focus(); });

// iOS hides its keyboard while a Bluetooth one is connected, and the remote counts as one.
const vv = window.visualViewport;
const keyboardShowing = () => !vv || innerHeight - vv.height * vv.scale > 120;
$('script').addEventListener('focus', () => setTimeout(() => {
  $('keyboard-help').hidden = document.activeElement !== $('script') || !matchMedia('(pointer: coarse)').matches || keyboardShowing();
}, 900));
vv?.addEventListener('resize', () => { if (keyboardShowing()) $('keyboard-help').hidden = true; });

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
  if (state.capture && view !== 'home') trap.focus({ preventScroll: true });
  else trap.blur();
}
const decoder = new Decoder();
let lastKeyAt = 0;
function signalIn(signal, detail, repeat = false) {
  if (view === 'remote' && !repeat) record(signal, detail);
  if (view === 'prompter') dispatcher.press(signal, repeat);
}
addEventListener('keydown', (e) => {
  if (view === 'home' || e.metaKey || e.ctrlKey || e.altKey) return;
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
(function poll() { if (view !== 'home') pads.poll(); requestAnimationFrame(poll); })();
// Drop focus after a tap so the remote's Enter or Space never re-presses that button.
addEventListener('click', (e) => {
  if (view === 'home' || e.detail === 0) return;
  if (document.activeElement !== trap) document.activeElement?.blur();
  grabFocus();
});

/* ---------- Navigation ---------- */
function go(next) {
  if (view === 'prompter') { prompter.hide(); dispatcher.cancel(); }
  stopLearning();
  view = next;
  for (const v of ['home', 'prompter', 'remote']) $(v).hidden = v !== next;
  document.activeElement?.blur();
  scrollTo(0, 0);
  if (next === 'home') drawHome();
  if (next === 'remote') { drawSeen(); drawActions(); }
  if (next === 'prompter') prompter.show();
  grabFocus();
}
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => go(b.dataset.go));

const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = !!installed;
drawHome();
if ('serviceWorker' in navigator) {
  // Load a new release straight away, but never while prompting or setting up the remote.
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating && view === 'home') location.reload(); });
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
