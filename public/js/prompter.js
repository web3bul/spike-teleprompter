import { countWords } from './store.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const GUIDE = 0.36; // reading line, as a share of screen height

export class Prompter {
  constructor(els, state, { onChange, onControls }) {
    Object.assign(this, { els, state, onChange, onControls });
    Object.assign(this, { open: false, playing: false, count: 0, pos: 0, height: 1, words: 1, velocity: 0, glide: null, fresh: true });
    this.frame = this.frame.bind(this);
    new ResizeObserver(() => this.measure()).observe(els.text);
    new ResizeObserver(() => this.measure()).observe(els.stage);
    this.bindTouch();
    document.addEventListener('visibilitychange', () => {
      if (!this.open) return;
      if (document.hidden) this.pause(); else this.keepAwake();
    });
  }

  show() {
    this.els.text.replaceChildren(...this.state.script.split(/\n+/).filter((l) => l.trim()).map((line) => {
      const p = document.createElement('p');
      p.dir = 'auto';
      p.textContent = line.trim();
      return p;
    }));
    this.words = Math.max(1, countWords(this.state.script));
    Object.assign(this, { open: true, playing: false, count: 0, pos: 0, velocity: 0, glide: null, fresh: true });
    this.apply();
    this.measure();
    this.keepAwake();
    this.controls(true);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  hide() {
    this.open = false;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.lock?.release().catch(() => {});
    this.lock = null;
  }

  async keepAwake() {
    let ok = false;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (this.open) { this.lock = lock; ok = true; } else lock.release();
    } catch { /* unsupported or refused, e.g. Low Power Mode */ }
    this.els.awake.hidden = ok;
  }

  apply() {
    const { flipX, flipY, size } = this.state;
    this.els.mirror.style.transform = `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`;
    this.els.text.style.fontSize = `${size}px`;
    this.controls();
  }

  measure() {
    if (!this.open) return;
    const h = this.els.text.offsetHeight;
    if (!h) return;
    this.pos = (this.pos / this.height) * h; // keep our place when size or rotation changes
    this.height = h;
    this.glide = null;
    this.draw();
  }

  draw() {
    const y = this.els.stage.clientHeight * GUIDE - this.pos;
    this.els.text.style.transform = `translate3d(0, ${y}px, 0)`;
    this.els.progress.style.transform = `scaleX(${clamp(this.pos / this.height, 0, 1)})`;
  }

  frame(now) {
    if (!this.open) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.count > 0) {
      this.count -= dt;
      this.els.count.textContent = this.count > 0 ? Math.ceil(this.count) : '';
      if (this.count <= 0) this.playing = true;
    }
    const target = this.playing && !this.dragging ? (this.height / this.words) * (this.state.wpm / 60) : 0;
    this.velocity += (target - this.velocity) * (1 - Math.exp(-dt * 10));
    if (this.glide !== null) {
      this.pos += (this.glide - this.pos) * (1 - Math.exp(-dt * 12));
      if (Math.abs(this.glide - this.pos) < 0.5) { this.pos = this.glide; this.glide = null; }
    } else if (!this.dragging) this.pos += this.velocity * dt;
    if (this.pos >= this.height) {
      this.pos = this.height;
      if (this.playing) { this.playing = false; this.fresh = true; this.toast('End of script'); this.controls(); }
    }
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  }

  get running() { return this.playing || this.count > 0; }

  play() {
    if (this.pos >= this.height - 1) this.pos = 0;
    if (this.fresh && this.state.countdown) this.count = this.state.countdown;
    else this.playing = true;
    this.fresh = false;
    this.controls();
  }

  pause() {
    if (this.count > 0) this.fresh = true;
    this.playing = false;
    this.count = 0;
    this.els.count.textContent = '';
    this.controls();
  }

  jump(dir) {
    const here = this.glide ?? this.pos;
    const tops = [...this.els.text.children].map((p) => p.offsetTop);
    const next = dir > 0 ? tops.find((t) => t > here + 4) : tops.filter((t) => t < here - 24).pop();
    this.glide = next ?? (dir > 0 ? this.height : 0);
  }

  set(key, value, message) {
    this.state[key] = value;
    this.apply();
    this.onChange();
    this.toast(message);
  }

  do(action) {
    if (!this.open) return;
    const s = this.state;
    switch (action) {
      case 'play': if (this.running) this.pause(); else this.play(); break;
      case 'faster': case 'slower': {
        const wpm = clamp(s.wpm + (action === 'faster' ? 10 : -10), 40, 300);
        this.set('wpm', wpm, `${wpm} words/min`); break;
      }
      case 'bigger': case 'smaller': {
        const size = clamp(s.size + (action === 'bigger' ? 4 : -4), 24, 120);
        this.set('size', size, `Text size ${size}`); break;
      }
      case 'mirror': this.set('flipX', !s.flipX, s.flipX ? 'Mirror off' : 'Mirror on'); break;
      case 'mirrorY': this.set('flipY', !s.flipY, s.flipY ? 'Upright' : 'Upside down'); break;
      case 'back': this.jump(-1); break;
      case 'forward': this.jump(1); break;
      case 'controls': this.controls(!this.controlsOn); break;
      case 'restart': this.pause(); this.glide = 0; this.fresh = true; break;
    }
  }

  toast(text) {
    this.els.toast.textContent = text;
    this.els.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.els.toast.classList.remove('on'), 1100);
  }

  controls(visible = this.controlsOn) {
    this.controlsOn = visible;
    this.onControls(visible, this.running);
  }

  bindTouch() {
    const { stage } = this.els;
    let start = null;
    stage.addEventListener('pointerdown', (e) => {
      if (start) return;
      start = { id: e.pointerId, y: e.clientY, pos: this.pos };
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', (e) => {
      if (e.pointerId !== start?.id) return;
      const dy = e.clientY - start.y;
      if (!this.dragging && Math.abs(dy) < 8) return;
      if (!this.dragging) { this.dragging = true; this.glide = null; start.y = e.clientY; start.pos = this.pos; return; }
      this.pos = clamp(start.pos - dy * (this.state.flipY ? -1 : 1), 0, this.height);
    });
    const end = (e) => {
      if (e.pointerId !== start?.id) return;
      const tapped = !this.dragging && e.type === 'pointerup';
      start = null;
      this.dragging = false;
      this.velocity = 0;
      if (tapped) this.tap();
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
  }

  // Controls only appear on touch, so pausing from the remote keeps the glass clean.
  tap() {
    if (this.running) { this.pause(); this.controls(true); }
    else if (!this.controlsOn) this.controls(true);
    else { this.controls(false); this.play(); }
  }
}
