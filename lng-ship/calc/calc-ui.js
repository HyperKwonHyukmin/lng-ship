// Shared parts of the calculation panels: page elements, sliders, readings, and line charts drawn as SVG at true pixel size.
import { tablesOf, clamp } from './math/table.js';
export { clamp };

const HERE = new URL('.', import.meta.url);
const SVG = 'http://www.w3.org/2000/svg';

// ---------- elements
function build(node, attrs, children) {
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'text') node.textContent = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, q] of Object.entries(v)) node.style.setProperty(p, q);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
export const h = (tag, attrs, ...children) => build(document.createElement(tag), attrs, children);
export const s = (tag, attrs, ...children) => build(document.createElementNS(SVG, tag), attrs, children);
export const put = (node, attrs) => { for (const k in attrs) node.setAttribute(k, attrs[k]); return node; };
export const ink = (name) => `var(--c-${name})`;

const plain = new Map();
/** A number for people: grouped digits, a true minus sign, never "-0". */
export function num(v, digits = 0) {
  if (!Number.isFinite(v)) return '–';
  if (!plain.has(digits)) plain.set(digits, new Intl.NumberFormat('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  const text = plain.get(digits).format(Math.abs(v));
  return v < 0 && /[1-9]/.test(text) ? '−' + text : text;
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- data and page
const loaded = new Map();
export async function loadTables(...names) {
  const files = await Promise.all(names.map((name) => {
    if (!loaded.has(name)) {
      loaded.set(name, fetch(new URL(`../data/${name}.json`, HERE)).then((r) => { if (!r.ok) throw new Error(`${name}.json: ${r.status}`); return r.json(); }).then(tablesOf)
        .catch((e) => { loaded.delete(name); throw e; }));
    }
    return loaded.get(name);
  }));
  return Object.assign({}, ...files);
}

let styled;
function loadStyle() {
  styled ??= new Promise((done) => {
    const href = new URL('calc-ui.css', HERE).href;
    if ([...document.styleSheets].some((x) => x.href === href)) return done();
    document.head.append(h('link', { rel: 'stylesheet', href, onload: done, onerror: done }));
  });
  return styled;
}

const shown = new WeakMap(); // host -> its present panel
/**
 * Sets up an empty panel for `host` at once; wait for `ready` before measuring anything. A newer panel in the same host closes this one,
 * so two screens opened quickly after each other never stand side by side. A closed panel can still be filled, but only off the page.
 */
export function openPanel(host, id, hooks = {}) {
  shown.get(host)?.close();
  const inner = h('div', { class: 'calc-in' }), root = h('div', { class: 'calc', id: `${id}-panel` }, inner), ends = [() => root.remove()];
  let closed = false;
  const me = {
    root, inner, ready: loadStyle(),
    get closed() { return closed; },
    add(...nodes) { inner.append(...nodes.filter(Boolean)); if (!closed && !root.isConnected) host.append(root); return nodes[0]; },
    scene(state) { if (!closed) hooks.scene?.(state); },
    onEnd: (f) => (closed ? f() : ends.push(f)),
    onTheme(f) { // canvases need to know when the colours change
      if (closed) return;
      const dark = matchMedia('(prefers-color-scheme: dark)'), watch = new MutationObserver(f);
      dark.addEventListener('change', f); watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
      ends.push(() => { dark.removeEventListener('change', f); watch.disconnect(); });
    },
    close() { closed = true; for (const f of ends.splice(0).reverse()) f(); if (shown.get(host) === me) shown.delete(host); },
    /** What a screen hands to the page: nothing here does anything after `destroy`. */
    screen: ({ step, resize }) => ({ step(dt) { if (!closed) step(dt); }, resize() { if (!closed) resize(); }, destroy: me.close }),
  };
  shown.set(host, me);
  return me;
}

/** Time for the moving parts of a screen. Where less motion is wanted it comes in single steps, one a second, at the same average pace. */
export function pacer(every = 1) {
  let held = 0;
  return (dt) => { if (!calm()) { held = 0; return dt; } held += dt; if (held < every) return 0; const all = held; held = 0; return all; };
}

/** The present value of a theme colour as [r, g, b], for canvases. */
export function rgbOf(root, name) {
  const c = document.createElement('canvas'); c.width = c.height = 1;
  const x = c.getContext('2d'); x.fillStyle = getComputedStyle(root).getPropertyValue(`--c-${name}`).trim() || '#888'; x.fillRect(0, 0, 1, 1);
  return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
}

// ---------- pieces of a panel
export function section(title, lead, ...children) {
  const wide = children[0] === 'wide'; if (wide) children.shift();
  return h('section', { class: 'calc-sec' + (wide ? ' calc-wide' : '') }, title && h('h3', { text: title }), lead && h('p', { class: 'calc-lead', text: lead }), ...children);
}

/** The main figure: label, large value with its unit, and a sentence on what it means. */
export function topReading(label) {
  const value = h('span'), unit = h('span', { class: 'calc-top-unit' }), more = h('span', { class: 'calc-top-more' }), say = h('p', { class: 'calc-say', role: 'status' });
  const el = h('header', { class: 'calc-top' }, h('div', { class: 'calc-top-label', text: label }), h('div', { class: 'calc-top-row' }, h('span', { class: 'calc-top-value' }, value, unit), more), say);
  return { el, set(v, u, extra, sentence, tone) {
    write(value, v); write(unit, u); write(more, extra ?? '');
    write(say, sentence ?? ''); if (tone) say.dataset.tone = tone; else delete say.dataset.tone;
  } };
}
export const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export function readings(items) {
  const cells = {};
  const el = h('dl', { class: 'calc-read' }, items.map(({ key, label, note }) => h('div', {}, h('dt', { text: label }), cells[key] = h('dd'), note && h('small', { text: note }))));
  return { el, set(key, text, tone) { write(cells[key], text); if (tone) cells[key].dataset.tone = tone; else delete cells[key].dataset.tone; } };
}

export function details(title, ...children) {
  return h('details', {}, h('summary', { text: title }), h('div', { class: 'calc-notes' }, children.map((c) => (typeof c === 'string' ? h('p', { text: c }) : c))));
}

/** A slider with a number box. `zones` marks stretches of the track: [{from, to}]. */
export function slider({ id, label, unit = '', min, max, step, value, digits = 0, hint, zones = [], onInput }) {
  const share = (v) => (v - min) / (max - min) * 100;
  const snap = (v) => clamp(Math.round((v - min) / step) * step + min, min, max);
  const done = h('div', { class: 'calc-done' });
  const range = h('input', { type: 'range', id, min, max, step, 'aria-label': label });
  const box = h('input', { type: 'number', id: `${id}-num`, min, max, step, inputmode: min < 0 ? 'text' : 'decimal', 'aria-label': `${label}${unit ? `, ${unit}` : ''}` });
  const show = (v, typing) => { range.value = v; done.style.width = share(v) + '%'; range.setAttribute('aria-valuetext', `${num(v, digits)} ${unit}`); if (!typing) box.value = v.toFixed(digits); };
  const take = (v, typing) => { me.value = v; show(v, typing); onInput?.(v); };
  range.addEventListener('input', () => take(snap(Number(range.value))));
  box.addEventListener('input', () => { const v = parseFloat(box.value); if (Number.isFinite(v) && v >= min && v <= max) take(snap(v), true); });
  box.addEventListener('change', () => { const v = parseFloat(box.value); if (Number.isFinite(v)) take(snap(v)); else show(me.value); });
  const me = { value,
    el: h('div', { class: 'calc-slider' },
      h('div', { class: 'calc-slider-head' }, h('label', { for: id, text: label }), h('span', { class: 'calc-num' }, box, unit && h('span', { text: unit }))),
      h('div', { class: 'calc-track' }, zones.map((z) => h('div', { class: 'calc-zone', style: { left: share(z.from) + '%', width: share(z.to) - share(z.from) + '%' } })), done, range),
      hint && h('p', { class: 'calc-hint', text: hint })),
    set(v) { me.value = snap(v); show(me.value); } };
  show(value);
  return me;
}

/** One of several: buttons in a grid. */
export function choice({ id, label, options, value, cols = 3, onPick }) {
  const buttons = options.map((o) => h('button', { type: 'button', id: `${id}-${o.value}`, onclick: () => { set(o.value); onPick(o.value); }, text: o.label }));
  const set = (v) => options.forEach((o, i) => buttons[i].setAttribute('aria-pressed', String(o.value === v)));
  set(value);
  return { el: h('fieldset', { class: 'calc-choice', id, style: { '--cols': cols } }, h('legend', { text: label }), h('div', {}, buttons)), set };
}

export function playButton({ id, start, stop, onToggle }) {
  const shape = s('path', { fill: 'currentColor' }), words = h('span');
  const el = h('button', { type: 'button', class: 'calc-btn', id, onclick: () => { me.set(!me.on); onToggle(me.on); } }, s('svg', { width: 12, height: 14, 'aria-hidden': 'true' }, shape), words);
  const me = { el, on: false, set(on) { me.on = on; shape.setAttribute('d', on ? 'M1 1h3.5v12H1zM7.5 1H11v12H7.5z' : 'M1 .5 11.5 7 1 13.5z'); words.textContent = on ? stop : start; el.setAttribute('aria-pressed', String(on)); } };
  me.set(false); return me;
}

/** Time bar: play button, the present moment in words, a slider, and named stops under it. */
export function clock({ id, label, min = 0, max, step, value, start = '재생', stops = [], words, onInput, onToggle }) {
  const play = playButton({ id: `${id}-play`, start, stop: '멈춤', onToggle: (on) => { if (on && me.value >= me.max - 1e-6) me.move(min); onToggle?.(on); } });
  const now = h('span', { class: 'calc-clock-now' }), done = h('div', { class: 'calc-done' });
  const range = h('input', { type: 'range', id, min, max, step, 'aria-label': label });
  const marks = h('div', { class: 'calc-stops', 'aria-hidden': 'true' });
  range.addEventListener('input', () => { play.set(false); onToggle?.(false); me.move(Number(range.value)); });
  const me = { value, max, play,
    el: h('div', { class: 'calc-clock' }, play.el, now, h('div', { class: 'calc-track' }, done, range)), marks,
    move(v) { me.value = clamp(v, min, me.max); range.value = me.value; done.style.width = (me.value - min) / (me.max - min) * 100 + '%'; const text = words(me.value); write(now, text); range.setAttribute('aria-valuetext', text); onInput?.(me.value); },
    span(newMax) { const share = me.value / me.max; me.max = newMax; range.max = newMax; me.value = share * newMax; me.stops(stops); },
    stops(list) { marks.replaceChildren(...list.map((q) => { const p = (q.at - min) / (me.max - min) * 100; return h('span', { text: q.label, style: { left: p + '%', transform: `translateX(${p < 4 ? 0 : p > 96 ? -100 : -50}%)` } }); })); },
    /** Runs on; returns false when it has reached the end. */
    run(d) { me.move(me.value + d); if (me.value >= me.max - 1e-9) { play.set(false); onToggle?.(false); return false; } return true; } };
  me.stops(stops); range.value = value; done.style.width = (value - min) / (max - min) * 100 + '%';
  return me;
}

/** Tick or cross with a word, so that a result never rests on colour alone. */
export const verdict = (met, yes = '충족', no = '미달') => h('span', { class: 'calc-mark' },
  s('svg', { width: 13, height: 13, 'aria-hidden': 'true' }, s('path', { d: met ? 'M1.5 7 5 10.5 11.5 3' : 'M2.5 2.5l8 8M10.5 2.5l-8 8', fill: 'none', stroke: ink(met ? 'good' : 'bad'), 'stroke-width': 2 })), met ? yes : no);

// ---------- charts
export function niceTicks(lo, hi, want = 5) {
  const raw = (hi - lo) / want, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p, step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
  const out = []; for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { ticks: out, step, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}
export const textWidth = (t) => [...String(t)].reduce((w, c) => w + (c > '\u2fff' ? 13 : c === ' ' || c === '.' || c === ',' ? 4 : 7.6), 0);
export const pathOf = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/**
 * Line chart. x: {min, max, label, unit, digits, step, ticks}; y: {unit, min, max, digits};
 * series: [{name, color, dash, get(x), area}] (stack: true piles up the areas); bands: [{from, to, label}] over x; refs: [{y | x, label}].
 * Hovering or touching reads values off; with `onPick` it also sets the input that x stands for.
 */
export class Chart {
  constructor(options) {
    this.o = { height: 190, samples: 121, series: [], bands: [], refs: [], ...options };
    const { id, title, lead } = this.o;
    this.key = h('div', { class: 'calc-key' });
    this.svg = s('svg', { role: 'img', tabindex: 0, class: 'pick', 'aria-label': title });
    this.plot = h('div', { class: 'calc-plot' }, this.o.backdrop && (this.canvas = h('canvas', { 'aria-hidden': 'true' })), this.svg);
    this.table = h('div', { hidden: true });
    this.toggle = h('button', { type: 'button', class: 'calc-as-table', id: `${id}-table`, 'aria-pressed': 'false', 'aria-label': `${title}, 표로 보기`, text: '표', onclick: () => this.showTable(this.table.hidden) });
    this.el = h('figure', { class: 'calc-fig', id }, title && h('div', { class: 'calc-fig-head' }, h('figcaption', {}, h('div', { class: 'calc-fig-title', text: title }), lead && h('p', { class: 'calc-lead', text: lead })), this.toggle), this.key, this.plot, this.table);
    this.hoverX = null;
    if (this.o.group) this.o.group.add(this);
    const spot = (e) => { const r = this.svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const at = (e) => {
      const [px, py] = spot(e), x = clamp(this.xFrom(px), this.o.x.min, this.o.x.max);
      if (this.o.onPick && (e.buttons || e.type === 'pointerdown')) { this.hover(null); this.o.onPick(this.snap(x), this.yFrom(py)); } else this.hover(x);
    };
    this.svg.addEventListener('pointerdown', (e) => { if (e.button) return; this.held = true; at(e); });
    this.svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || this.held) at(e); });
    for (const end of ['pointerup', 'pointercancel']) this.svg.addEventListener(end, (e) => { this.held = false; if (e.pointerType !== 'mouse' && this.o.onPick) this.hover(null); });
    this.svg.addEventListener('pointerleave', () => { this.held = false; this.hover(null); });
    this.svg.addEventListener('blur', () => this.hover(null));
    this.svg.addEventListener('keydown', (e) => {
      const up = this.markY === undefined ? 0 : { ArrowDown: -1, ArrowUp: 1 }[e.key];
      if (up) { e.preventDefault(); this.o.onPick(this.markX, clamp(this.markY + up * (this.o.y.step ?? 1), this.o.y.min, this.o.y.max)); return; }
      const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!way) return; e.preventDefault();
      const { min, max, step = (max - min) / 40 } = this.o.x, from = this.hoverX ?? this.markX ?? min, x = clamp(from + way * step * (e.shiftKey ? 5 : 1), min, max);
      if (this.o.onPick) this.o.onPick(this.snap(x), this.markY); else this.hover(x);
    });
  }

  snap(x) { const { min, max, step } = this.o.x; return step ? clamp(Math.round((x - min) / step) * step + min, min, max) : x; }
  xTo(x) { const { min, max } = this.o.x; return this.left + (x - min) / (max - min) * this.wide; }
  xFrom(p) { const { min, max } = this.o.x; return min + (p - this.left) / this.wide * (max - min); }
  yTo(y) { return this.top + (this.y1 - y) / (this.y1 - this.y0) * this.tall; }
  yFrom(p) { return this.y1 - (p - this.top) / this.tall * (this.y1 - this.y0); }

  update(change) { Object.assign(this.o, change); this.draw(); return this; }
  /** Puts the standing marker at x (and at y in a map). */
  mark(x, y) { this.markX = x; this.markY = y; this.drawMark(); }
  hover(x) { for (const c of this.o.group ?? [this]) { c.hoverX = x === null || !c.o.x ? null : clamp(x, c.o.x.min, c.o.x.max); c.drawMark(); } }

  draw() {
    const { x, y, height, series, samples, bands, refs, stack } = this.o;
    const width = Math.max(240, Math.round(this.plot.clientWidth || this.width || 348)); this.width = width;
    const xs = Array.from({ length: samples }, (_, i) => x.min + (x.max - x.min) * i / (samples - 1));
    if (x.knots) xs.push(...x.knots.filter((k) => k > x.min && k < x.max)), xs.sort((a, b) => a - b);
    let base = xs.map(() => 0);
    this.lines = series.map((q) => {
      let ys = xs.map((v) => q.get(v)), low = null;
      if (stack) { low = base; ys = ys.map((v, i) => v + base[i]); base = ys; }
      return { ...q, ys, low };
    });
    // vertical scale
    const all = this.lines.flatMap((l) => l.ys).concat(refs.map((r) => r.y)).filter(Number.isFinite);
    let lo = y.min ?? Math.min(0, ...all), hi = y.max ?? Math.max(...all);
    if (!(hi > lo)) hi = lo + 1; if (y.min === undefined && lo > -0.02 * hi) lo = 0; // a trace below zero needs no room of its own
    if (y.max === undefined) hi += (hi - lo) * (y.room ?? 0.06); if (y.min === undefined && lo < 0) lo -= (hi - lo) * 0.06;
    const scale = niceTicks(lo, hi, y.count ?? Math.max(2, Math.round((height - 44) / 38))); this.y0 = lo; this.y1 = hi; if (y.max === undefined) this.y1 = Math.max(hi, scale.ticks.at(-1));
    const digits = y.digits ?? scale.digits, xScale = x.ticks ? { ticks: x.ticks, digits: x.tickDigits ?? 0 } : niceTicks(x.min, x.max, width > 460 ? 8 : 5);
    this.valueDigits = y.readDigits ?? digits;
    // margins
    const labels = this.lines.filter((l) => l.name && l.label !== false);
    this.left = this.o.left ?? Math.ceil(Math.max(...scale.ticks.map((t) => textWidth(num(t, digits)))) + 8);
    this.right = this.o.right ?? Math.ceil(Math.max(10, ...labels.map((l) => textWidth(l.short ?? l.name) + 10)));
    this.top = this.o.bare ? 6 : 24; const foot = x.hide ? 8 : 42;
    this.wide = width - this.left - this.right; this.tall = height - this.top - foot;
    put(this.svg, { width, height, viewBox: `0 0 ${width} ${height}` });

    const line = (a) => s('line', { stroke: ink('line'), 'stroke-width': 1, ...a }), crisp = (v) => Math.round(v) + 0.5;
    const bottom = this.top + this.tall, out = [];
    for (const b of bands) {
      const a = this.xTo(Math.max(b.from, x.min)), c = this.xTo(Math.min(b.to, x.max));
      out.push(s('rect', { x: a, y: this.top, width: Math.max(0, c - a), height: this.tall, fill: ink(b.color ?? 'ink'), 'fill-opacity': b.opacity ?? 0.07 }));
    }
    if (!this.o.backdrop) for (const t of scale.ticks) out.push(line({ x1: this.left, x2: this.left + this.wide, y1: crisp(this.yTo(t)), y2: crisp(this.yTo(t)) }));
    for (const t of scale.ticks) out.push(s('text', { x: this.left - 7, y: this.yTo(t) + 4.5, 'text-anchor': 'end', text: num(t, digits) }));
    if (this.y0 < 0) out.push(line({ x1: this.left, x2: this.left + this.wide, y1: crisp(this.yTo(0)), y2: crisp(this.yTo(0)), stroke: ink('ink2') }));
    else out.push(line({ x1: this.left, x2: this.left + this.wide, y1: crisp(bottom), y2: crisp(bottom), stroke: ink('ink2') }));
    if (!this.o.bare) out.push(s('text', { x: 0, y: 13, text: y.label ?? y.unit }));
    if (!x.hide) {
      let last = -99;
      for (const t of xScale.ticks) {
        const p = this.xTo(t), text = x.tickText?.(t) ?? num(t, xScale.digits), half = textWidth(text) / 2;
        out.push(line({ x1: crisp(p), x2: crisp(p), y1: bottom, y2: bottom + 4, stroke: ink('ink2') }));
        if (p - half > last + 6) { out.push(s('text', { x: clamp(p, half, width - half), y: bottom + 18, 'text-anchor': 'middle', text })); last = p + half; }
      }
      out.push(s('text', { x: this.left + this.wide / 2, y: bottom + 36, 'text-anchor': 'middle', text: x.label + (x.unit ? ` (${x.unit})` : '') }));
    }
    for (const b of bands) if (b.label) { const a = this.xTo(Math.max(b.from, x.min)), c = this.xTo(Math.min(b.to, x.max)); if (c - a > textWidth(b.label) + 6) out.push(s('text', { x: (a + c) / 2, y: b.foot ? bottom - 8 : this.top + 14, 'text-anchor': 'middle', class: 'halo', text: b.label })); }

    // lines and areas
    const place = (ys) => { const parts = []; let run = []; ys.forEach((v, i) => { if (Number.isFinite(v)) run.push([this.xTo(xs[i]), this.yTo(clamp(v, this.y0 - 9e9, 9e9))]); else if (run.length) { parts.push(run); run = []; } }); if (run.length) parts.push(run); return parts; };
    const clip = `${this.o.id}-clip`;
    const marks = s('g', { 'clip-path': `url(#${clip})` });
    out.unshift(s('defs', {}, s('clipPath', { id: clip }, s('rect', { x: this.left - 1, y: this.top - 1, width: this.wide + 2, height: this.tall + 2 }))));
    for (const l of this.lines) {
      const runs = place(l.ys); if (!runs.length) continue;
      if (l.low) { const under = place(l.low)[0].slice().reverse(); marks.append(s('path', { d: pathOf(runs[0].concat(under)) + 'Z', fill: ink(l.color), 'fill-opacity': 0.24, stroke: 'none' })); }
      else if (l.area) for (const r of runs) { const zero = this.yTo(clamp(0, this.y0, this.y1)); marks.append(s('path', { d: pathOf([...r, [r.at(-1)[0], zero], [r[0][0], zero]]) + 'Z', fill: ink(l.color), 'fill-opacity': 0.12 })); }
    }
    for (const r of refs) if (r.y !== undefined) marks.append(s('line', { x1: this.left, x2: this.left + this.wide, y1: this.yTo(r.y), y2: this.yTo(r.y), stroke: ink(r.color ?? 'ink2'), 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
      else marks.append(s('line', { x1: this.xTo(r.x), x2: this.xTo(r.x), y1: this.top, y2: bottom, stroke: ink(r.color ?? 'ink2'), 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
    for (const l of this.lines) for (const r of place(l.ys)) marks.append(s('path', { d: pathOf(r), fill: 'none', stroke: ink(l.color), 'stroke-width': l.dash ? 1.5 : 2, 'stroke-dasharray': l.dash ? '6 4' : null, 'stroke-linejoin': 'round', 'stroke-linecap': l.dash ? 'butt' : 'round' }));
    const free = s('g'); this.o.extra?.(marks, this, free); // free: not cut off at the frame
    out.push(marks, free);
    for (const r of refs) if (r.label) {
      if (r.y !== undefined) out.push(s('text', { x: r.side === 'right' ? this.left + this.wide - 4 : r.side === 'middle' ? this.left + this.wide * 0.64 : this.left + 6, y: this.yTo(r.y) + (r.below ? 16 : -6), 'text-anchor': { right: 'end', middle: 'middle' }[r.side] ?? 'start', class: 'halo', text: r.label }));
      else { const p = this.xTo(r.x), w = textWidth(r.label), flip = !r.keep && p + w + 8 > this.left + this.wide; out.push(s('text', { x: p + (flip ? -5 : 5), y: this.top + (r.down ?? 14), 'text-anchor': flip ? 'end' : 'start', class: 'halo', text: r.label })); }
    }
    // names at the right ends, moved apart with a thin leader where lines meet
    const names = labels.map((l) => {
      let i = l.ys.length - 1; while (i >= 0 && !Number.isFinite(l.ys[i])) i--; if (i < 0) return null;
      const y = clamp(this.yTo(l.low ? (l.ys[i] + l.low[i]) / 2 : l.ys[i]), this.top, bottom); return { l, x: this.xTo(xs[i]), y, at: y };
    }).filter(Boolean).sort((a, b) => a.y - b.y);
    for (let i = 1; i < names.length; i++) names[i].at = Math.max(names[i].at, names[i - 1].at + 16);
    const over = names.length ? names.at(-1).at - (bottom - 1) : 0;
    if (over > 0) { names.at(-1).at -= over; for (let i = names.length - 2; i >= 0; i--) names[i].at = Math.min(names[i].at, names[i + 1].at - 16); }
    for (const n of names) {
      const edge = this.left + this.wide;
      if (Math.abs(n.at - n.y) > 2 && n.x > edge - 2) out.push(s('path', { d: `M${edge + 1} ${n.y.toFixed(1)}L${edge + 7} ${n.at.toFixed(1)}`, fill: 'none', stroke: ink(n.l.color), 'stroke-width': 1 }));
      out.push(s('text', { x: edge + 9, y: n.at + 4.5, text: n.l.short ?? n.l.name }));
    }
    this.spot = s('g', { 'pointer-events': 'none' }); out.push(this.spot);
    this.svg.replaceChildren(...out);
    if (this.canvas) { const r = window.devicePixelRatio || 1; put(this.canvas, { width: Math.round(this.wide * r), height: Math.round(this.tall * r) }); Object.assign(this.canvas.style, { left: this.left + 'px', top: this.top + 'px', width: this.wide + 'px', height: this.tall + 'px' }); this.o.backdrop(this.canvas, this); }
    this.drawMark(); if (!this.table.hidden) this.fillTable();
  }

  valueOf(line, x) { return line.get(x); }

  drawMark() {
    if (!this.spot || !this.lines) return;
    const at = this.hoverX ?? this.markX, { x, y } = this.o; if (at === undefined || at === null) { this.spot.replaceChildren(); this.writeKey(null); return; }
    const p = this.xTo(at), bits = [s('line', { x1: p, x2: p, y1: this.top, y2: this.top + this.tall, stroke: ink('ink'), 'stroke-width': 1, 'stroke-opacity': this.hoverX === null ? 0.55 : 0.9 })];
    let base = 0; const values = [];
    for (const l of this.lines) {
      const v = l.get(at); values.push(v); if (!Number.isFinite(v)) continue; const shown = l.low ? (base += v) : v;
      if (shown >= this.y0 - 1e-9 && shown <= this.y1 + 1e-9 && l.dot !== false) bits.push(s('circle', { cx: p, cy: this.yTo(shown), r: 4, fill: ink(l.color), stroke: ink('panel'), 'stroke-width': 2 }));
    }
    if (this.markY !== undefined && this.hoverX === null) { const q = this.yTo(this.markY); bits.push(s('line', { x1: this.left, x2: this.left + this.wide, y1: q, y2: q, stroke: ink('ink'), 'stroke-width': 1, 'stroke-opacity': 0.55 }), s('circle', { cx: p, cy: q, r: 6, fill: ink('panel'), stroke: ink('ink'), 'stroke-width': 2 })); }
    this.spot.replaceChildren(...bits); this.writeKey(at, values);
  }

  /** The line over the chart: where the marker is, and every value there. */
  writeKey(at, values = []) {
    const { x, y } = this.o; if (this.o.keyless) return;
    const parts = this.lines.map((l) => l);
    if (this.keys?.length !== parts.length || parts.some((l, i) => this.keys[i].name !== l.name)) {
      this.keys = parts.map((l) => ({ name: l.name, value: h('b') })); this.keyX = h('b');
      this.key.replaceChildren(h('span', {}, this.keyX), ...parts.map((l, i) => h('span', {}, h('i', { 'data-dash': !!l.dash, 'data-box': !!l.low, style: l.low ? { background: ink(l.color) } : { 'border-color': ink(l.color) } }), l.name + ' ', this.keys[i].value)));
    }
    this.keyX.parentNode.hidden = at === null;
    write(this.keyX, at === null ? '' : x.word ? x.word(at) : `${num(at, x.digits ?? 0)} ${x.unit ?? ''}`.trim());
    parts.forEach((l, i) => write(this.keys[i].value, at === null ? '' : `${num(values[i], l.digits ?? this.valueDigits)}${y.short ?? ''}`));
  }

  showTable(on) { this.table.hidden = !on; this.plot.hidden = on; this.key.hidden = on; this.toggle.textContent = on ? '그림' : '표'; this.toggle.setAttribute('aria-pressed', String(on)); if (on) this.fillTable(); else this.draw(); }
  fillTable() {
    const { x, y } = this.o, rows = x.rows ?? x.ticks ?? niceTicks(x.min, x.max, 9).ticks;
    this.table.replaceChildren(h('table', { class: 'calc-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: `${x.label}${x.unit ? ` (${x.unit})` : ''}` }), this.lines.map((l) => h('th', { scope: 'col', text: `${l.name}${y.unit ? ` (${y.unit})` : ''}` })))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row', text: x.tickText?.(r) ?? num(r, x.digits ?? 0) }), this.lines.map((l) => h('td', { text: num(l.get(r), l.digits ?? this.valueDigits) })))))));
  }
}

// ---------- the ship on the page
/** What every screen sends to the 3D scene, with the values that a screen does not touch. */
export const sceneState = (change) => ({
  draught: 11.1, trim: 0, heel: 0, heave: 0, sea: null, tanks: [0, 1, 2, 3].map(() => ({ level: 0, surface: null })),
  section: null, floodedTanks: [], wallHeat: null, view: null, highlight: [], ...change,
});

/** Cuts a polygon [[x, z]...] and keeps the part where a*x + b*z <= c. */
export function keepBelow(poly, a, b, c) {
  const out = [], side = ([x, z]) => a * x + b * z - c;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp <= 0) out.push(p);
    if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
