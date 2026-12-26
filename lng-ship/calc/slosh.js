// 출렁임 보기: LNG moving in tank 2 as the ship rolls and pitches.
import { h, s, put, num, ink, openPanel, loadTables, section, topReading, slider, playButton, readings, details, Chart, pathOf, sceneState, calm, pacer, rgbOf, clamp, write } from './calc-ui.js';
import { INPUTS, BOTTOM, TOP, HALF, AFT, FORE, MIDDLE, AVOID, slosh, motion, levelFor, halfAt, acrossWave, alongWave, columnPressure } from './math/slosh.js';
import { TANK, tankOutline } from './math/tank.js';
import { RAD } from './math/table.js';
export { slosh, motion, columnPressure };

export const meta = { id: 'slosh', title: '슬로싱', about: '화물창 속 LNG가 파도에 얼마나 출렁이는지' };

const STEPS = [0.5, 1, 2, 3, 4.5, 6]; // m, edges of the colours in the map
const LBP = 284.3, MID_Z = 16, ACROSS = 41, ALONG = 41;
const xs = Array.from({ length: ACROSS }, (_, i) => -HALF + 2 * HALF * i / (ACROSS - 1));
const ys = Array.from({ length: ALONG }, (_, i) => FORE + (AFT - FORE) * i / (ALONG - 1));

export async function create(host, hooks = {}) {
  const panel = openPanel(host, meta.id, hooks), pace = pacer(), T = await loadTables('slosh', 'slosh-waves'); await panel.ready;
  const input = Object.fromEntries(Object.entries(INPUTS).map(([k, v]) => [k, v.start]));
  let r = slosh(input, T), beat = 0.12, running = !calm(), across, along;

  const top = topReading('벽에서 액면이 오르는 높이 (추정)');
  const play = playButton({ id: 'slosh-play', start: '움직이기', stop: '멈춤', onToggle: (on) => { running = on; } });
  play.set(running);
  const moment = h('span', { class: 'calc-clock-now' });
  const tanks = tankPicture();
  const change = (key) => (v) => { input[key] = v; refresh(key); };
  const slide = (key, label, unit, digits, more) => slider({ id: `slosh-${key}`, label, unit, digits, ...INPUTS[key], value: input[key], onInput: change(key), ...more });
  const fill = slide('fill', '채운 높이', '%', 0, { zones: [{ from: AVOID[0], to: AVOID[1] }], hint: '색칠한 16~70 %는 멤브레인형 LNG 운반선이 바다에서 보통 피하는 범위입니다. 아래쪽 한계는 탱크 길이의 10 %(약 4.6 m)이고, 이를 탱크 높이로 나눈 값이 16 %입니다.' });
  const period = slide('period', '만나는 파도 주기', 's', 1);

  const facts = readings([
    { key: 'side', label: '좌우 벽 액면 상승' }, { key: 'end', label: '앞뒤 벽 액면 상승' }, { key: 'gap', label: '천장까지 남은 높이' },
    { key: 'own1', label: '좌우 고유 주기' }, { key: 'own2', label: '앞뒤 고유 주기' }, { key: 'load', label: '2번 탱크에 담긴 양' },
    { key: 'press', label: '오른 액체의 무게로 생기는 압력' }]);

  const map = new Chart({
    id: 'slosh-map', title: '채운 높이와 파도 주기에 따른 액면 상승', height: 272, keyless: true, right: 12,
    lead: '파란색이 강할수록 벽에서 액면이 높이 오릅니다. 누르거나 끌어서 조건을 옮깁니다.',
    x: { min: 7, max: 95, step: 1, label: '채운 높이', unit: '%', ticks: [10, 30, 50, 70, 90] }, y: { label: '파도 주기 (s)', unit: 's', min: 5, max: 16, step: 0.5, readDigits: 1 },
    refs: [{ x: AVOID[0] }, { x: AVOID[1] }],
    series: [{ name: '좌우 고유 주기', color: 'accent', label: false, dot: false, get: (x) => T.period_across.at(x) }, { name: '앞뒤 고유 주기', color: 'ochre', label: false, dot: false, get: (x) => T.period_along.at(x) }],
    backdrop: (canvas, chart) => paint(canvas, chart),
    onPick: (x, y) => { const p = clamp(Math.round(y * 2) / 2, 5, 16); input.period = p; period.set(p); fill.set(x); input.fill = x; refresh('fill'); },
    extra: (g, c) => { // name the two ridges on the map itself
      const tag = (f, x, text, dy) => g.append(s('text', { x: c.xTo(x), y: c.yTo(f.at(x)) + dy, class: 'halo strong', text }));
      tag(T.period_along, 36, '앞뒤 고유 주기', -9); tag(T.period_across, 30, '좌우 고유 주기', 45);
    },
  });
  const scale = h('div', { class: 'calc-scale', role: 'img', 'aria-label': '색 눈금: 액면 상승 0에서 6 m 이상' }, [0, ...STEPS].map((v, i, all) => h('span', { style: { '--tone': tone(i / (all.length - 1)) }, text: i === all.length - 1 ? `${v}~ m` : String(v) })));

  const rise = (table, turn) => (x) => T[table].at(x, input.period, input[turn]);
  const byFill = new Chart({ id: 'slosh-by-fill', title: '채운 높이별 액면 상승', lead: '적게 채우거나 거의 가득 채우면 액체가 크게 움직일 자리가 줄어듭니다.',
    x: { min: 7, max: 95, step: 1, label: '채운 높이', unit: '%', ticks: [10, 30, 50, 70, 90], word: (v) => `${num(v)} %` }, y: { unit: 'm', min: 0, max: 12, readDigits: 1, short: ' m' },
    bands: [{ from: AVOID[0], to: AVOID[1], label: '피하는 범위', color: 'ochre', opacity: 0.13 }],
    series: [{ name: '좌우', color: 'accent', get: rise('roll_rise', 'roll') }, { name: '앞뒤', color: 'ochre', get: rise('pitch_rise', 'pitch') }], onPick: (x) => { fill.set(x); change('fill')(x); } });
  const byPeriod = new Chart({ id: 'slosh-by-period', title: '파도 주기별 액면 상승', lead: '파도 주기가 액체의 고유 주기와 겹치면 액면이 크게 오릅니다.',
    x: { min: 5, max: 16, step: 0.5, digits: 1, label: '만나는 파도 주기', unit: 's', ticks: [5, 7, 9, 11, 13, 16] }, y: { unit: 'm', min: 0, max: 12, readDigits: 1, short: ' m' },
    series: [{ name: '좌우', color: 'accent', get: (x) => T.roll_rise.at(input.fill, x, input.roll) }, { name: '앞뒤', color: 'ochre', get: (x) => T.pitch_rise.at(input.fill, x, input.pitch) }], onPick: (x) => { period.set(x); change('period')(x); } });

  panel.add(
    top.el,
    h('section', { class: 'calc-sec calc-wide' }, tanks.el, h('div', { class: 'calc-row', style: { 'align-items': 'center' } }, play.el, moment)),
    section('조건', null, 'wide', h('div', { class: 'calc-controls' }, fill.el, period.el, slide('roll', '좌우 흔들림', '°', 1).el, slide('pitch', '앞뒤 흔들림', '°', 2).el)),
    h('section', { class: 'calc-sec' }, map.el, scale),
    section('결과', '2번 화물창을 배의 움직임과 함께 따로 떼어 본 값입니다.', facts.el),
    h('section', { class: 'calc-sec' }, byFill.el), h('section', { class: 'calc-sec' }, byPeriod.el),
    details('계산 방법과 한계',
      '가로 단면과 세로 단면을 2차원 입자법으로 따로 풀어 겹친 추정값입니다. 고유 주기는 이론값과 약 7 % 안에서 맞았습니다.',
      '벽에 튀는 충격 압력, 증기, 벽의 탄성, 펌프 타워의 저항은 계산하지 않았습니다. 표의 압력은 오른 만큼의 LNG가 가만히 서 있을 때의 무게일 뿐이고, 실제 충격 압력은 이보다 훨씬 클 수 있습니다.',
      '흩날리는 물보라는 평균에 묻힙니다. 고유 주기와 12 % 안쪽으로 가까우면 겹친 것으로 봅니다.',
      '피하는 범위는 흔히 쓰는 채움 제한에서 가져온 값입니다. 실제 배의 제한은 화물창 기술 보유사와 선급이 배마다 정합니다.'),
  );
  panel.onTheme(() => map.draw());

  function paint(canvas, chart) { // coloured steps of the larger of the two run-ups
    const g = canvas.getContext('2d'), w = canvas.width, tall = canvas.height; if (!w || !tall) return;
    const paper = rgbOf(panel.root, 'panel'), blue = rgbOf(panel.root, 'blue'), tones = Array.from({ length: STEPS.length + 1 }, (_, i) => { const t = share(i / STEPS.length); return paper.map((p, k) => Math.round(p + (blue[k] - p) * t)); });
    const axF = T.roll_rise.axes[0], axP = T.roll_rise.axes[1], a = [], b = [];
    axF.forEach((f, i) => { a.push([]); b.push([]); axP.forEach((p) => { a[i].push(T.roll_rise.at(f, p, input.roll)); b[i].push(T.pitch_rise.at(f, p, input.pitch)); }); });
    const spot = (axis, v) => { let k = 0; while (k < axis.length - 2 && axis[k + 1] <= v) k++; return [k, clamp((v - axis[k]) / (axis[k + 1] - axis[k]), 0, 1)]; };
    const cols = Array.from({ length: w }, (_, i) => spot(axF, 7 + 88 * (i + 0.5) / w)), image = g.createImageData(w, tall);
    for (let j = 0; j < tall; j++) {
      const [q, u] = spot(axP, chart.y1 - (chart.y1 - chart.y0) * (j + 0.5) / tall);
      for (let i = 0; i < w; i++) {
        const [k, t] = cols[i], mix = (m) => (m[k][q] * (1 - u) + m[k][q + 1] * u) * (1 - t) + (m[k + 1][q] * (1 - u) + m[k + 1][q + 1] * u) * t;
        const v = Math.max(mix(a), mix(b)); let c = 0; while (c < STEPS.length && v >= STEPS[c]) c++;
        image.data.set([...tones[c], 255], (j * w + i) * 4);
      }
    }
    g.putImageData(image, 0, 0);
  }

  function refresh(changed) {
    r = slosh(input, T);
    // highest the surface gets at each place in one wave
    const beats = Array.from({ length: 25 }, (_, i) => i / 24);
    across = xs.map((x) => Math.max(...beats.map((b) => acrossWave(x, b, input, T)))); along = ys.map((y) => Math.max(...beats.map((b) => alongWave(y, b, input, T))));
    const near = [r.nearAcross > 0 && '좌우', r.nearAlong > 0 && '앞뒤'].filter(Boolean).join('·');
    const say = r.gap < 0.1 ? '출렁인 액체가 탱크 천장에 닿습니다.' : near ? `파도 주기가 ${near} 고유 주기와 가까워 크게 출렁입니다.` : '파도 주기가 고유 주기와 떨어져 있어 출렁임이 작은 편입니다.';
    top.set(num(r.worst, 1), 'm', `액면 ${num(r.level - BOTTOM, 1)} m 위로`, say + (r.avoided ? ' 바다에서 피하는 채움 범위입니다.' : ''), r.gap < 0.1 || near || r.avoided ? 'bad' : null);
    facts.set('side', `${num(r.sideRise, 1)} m`); facts.set('end', `${num(r.endRise, 1)} m`); facts.set('gap', `${num(r.gap, 1)} m`, r.gap < 0.1 ? 'bad' : null);
    facts.set('own1', `${num(r.ownAcross, 1)} s${r.nearAcross > 0 ? ', 파도와 겹침' : ''}`, r.nearAcross > 0 ? 'bad' : null); facts.set('own2', `${num(r.ownAlong, 1)} s${r.nearAlong > 0 ? ', 파도와 겹침' : ''}`, r.nearAlong > 0 ? 'bad' : null);
    facts.set('load', `${num(r.volume)} m³`); facts.set('press', `${num(columnPressure(r.worst))} kPa`);
    if (changed !== 'fill' && changed !== 'period') map.draw(); map.mark(input.fill, input.period);
    if (changed !== 'fill') byFill.draw(); byFill.mark(input.fill); if (changed !== 'period') byPeriod.draw(); byPeriod.mark(input.period);
    tanks.layout(); show();
  }

  function show(view = null) {
    const now = motion(beat, input), level = levelFor(input.fill);
    const side = xs.map((x) => clamp(level + acrossWave(x, beat, input, T), BOTTOM, Math.min(TOP, 43.02 - Math.abs(x)))), end = ys.map((y) => clamp(level + alongWave(y, beat, input, T), BOTTOM, TOP));
    tanks.draw(now, side, end);
    write(moment, `파도 한 주기 중 ${num(beat * input.period, 1)} s, 좌현 ${num(now.roll, 1)}°`);
    const still = { level: level - TANK.floor, surface: null };
    panel.scene(sceneState({
      heel: now.roll, trim: -Math.tan(now.pitch * RAD) * LBP, section: { axis: 'y', at: MIDDLE }, view,
      tanks: [still, { level: level - TANK.floor, surface: { from: 'side', eta: side.map((z) => z - TANK.floor), along: end.map((z) => z - level) } }, still, still],
    }));
  }

  /** Two sections of the tank at one scale, tilted with the ship. */
  function tankPicture() {
    const svg = s('svg', { role: 'img', 'aria-label': '2번 화물창의 가로 단면과 세로 단면에서 움직이는 액면' }), el = h('div', { class: 'calc-plot', style: { 'margin-top': '0' } }, svg);
    const make = (color) => { const g = s('g'), wall = s('path', { fill: 'none', stroke: ink('ink'), 'stroke-width': 2, 'stroke-linejoin': 'round' }), body = s('path', { fill: ink('blue'), 'fill-opacity': 0.3 }), line = s('path', { fill: 'none', stroke: ink('blue'), 'stroke-width': 2, 'stroke-linejoin': 'round' }),
      still = s('path', { fill: 'none', stroke: ink('ink2'), 'stroke-width': 1 }), crest = s('path', { fill: 'none', stroke: ink(color), 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }); g.append(body, still, crest, line, wall); return { g, wall, body, line, still, crest }; };
    const one = make('accent'), two = make('ochre'), words = s('g'); svg.append(one.g, two.g, words);
    let k = 4, w1 = 0, w2 = 0, base = 0;
    const outline = tankOutline(), box = [[FORE, BOTTOM], [AFT, BOTTOM], [AFT, TOP], [FORE, TOP]];
    const spot = (cx) => ([a, z]) => [cx + a * k, base - (z - MID_Z) * k];
    return { el,
      layout() {
        const width = Math.max(240, Math.round(el.clientWidth || 348)), small = width < 340, gap = 14; k = Math.min(8.2, (width - gap - 6) / (2 * HALF + 46.18));
        const span = (2 * HALF + 46.18) * k + gap, x0 = (width - span) / 2; w1 = x0 + HALF * k; w2 = x0 + 2 * HALF * k + gap + 23.09 * k; base = 26 + 17.6 * k; const height = Math.round(base + 14 * k + 44);
        put(svg, { width, height, viewBox: `0 0 ${width} ${height}` });
        const closed = (pts) => pathOf(pts) + 'Z', lie = (z, half) => pathOf([[-half, z], [half, z]].map(spot(w1)));
        const a = spot(w1), b = (p) => spot(w2)([p[0] - MIDDLE, p[1]]);
        put(one.wall, { d: closed(outline.map(a)) }); put(two.wall, { d: closed(box.map(b)) });
        put(one.still, { d: lie(r.level, halfAt(r.level)) }); put(two.still, { d: pathOf([[FORE, r.level], [AFT, r.level]].map(b)) });
        const roof = (x) => Math.min(TOP, 43.02 - Math.abs(x));
        put(one.crest, { d: pathOf(xs.map((x, i) => [x, clamp(r.level + across[i], BOTTOM, roof(x))]).filter(([x, z]) => Math.abs(x) <= halfAt(z) + 0.6).map(a)) }); put(two.crest, { d: pathOf(ys.map((y, i) => [y, clamp(r.level + along[i], BOTTOM, TOP)]).map(b)) });
        const foot = base + 14 * k + 20;
        words.replaceChildren(s('text', { x: w1, y: 13, 'text-anchor': 'middle', class: 'strong', text: small ? '가로, 오른쪽 좌현' : '가로 단면, 오른쪽이 좌현' }), s('text', { x: w2, y: 13, 'text-anchor': 'middle', class: 'strong', text: small ? '세로, 오른쪽 선미' : '세로 단면, 오른쪽이 선미' }),
          s('text', { x: w1, y: foot, 'text-anchor': 'middle', text: `좌우 벽에서 ${num(r.sideRise, 1)} m` }), s('text', { x: w2, y: foot, 'text-anchor': 'middle', text: `앞뒤 벽에서 ${num(r.endRise, 1)} m` }),
          s('text', { x: 0, y: foot + 20, text: small ? '점선: 가장 높이 오른 액면 (평균 파형)' : '점선: 한 주기 동안 가장 높이 오른 액면 (평균 파형)' }));
      },
      draw(now, side, end) {
        const a = spot(w1), b = (p) => spot(w2)([p[0] - MIDDLE, p[1]]);
        const inside = xs.map((x, i) => { const z = side[i], half = halfAt(z); return [clamp(x, -half, half), z]; }).filter(([x], i, all) => i === 0 || x > all[i - 1][0]);
        const foot = outline.filter(([, z]) => z < Math.min(side[0], side[ACROSS - 1])), right = foot.filter(([x]) => x > 0).sort((p, q) => q[1] - p[1]), left = foot.filter(([x]) => x < 0).sort((p, q) => p[1] - q[1]);
        const surface = inside.map(a);
        put(one.line, { d: pathOf(surface) }); put(one.body, { d: pathOf([...surface, ...right.map(a), ...left.map(a)]) + 'Z' });
        const long = ys.map((y, i) => b([y, end[i]])); put(two.line, { d: pathOf(long) }); put(two.body, { d: pathOf([...long, b([AFT, BOTTOM]), b([FORE, BOTTOM])]) + 'Z' });
        one.g.setAttribute('transform', `rotate(${now.roll.toFixed(2)} ${w1.toFixed(1)} ${base.toFixed(1)})`); two.g.setAttribute('transform', `rotate(${(-now.pitch).toFixed(2)} ${w2.toFixed(1)} ${base.toFixed(1)})`);
      } };
  }

  refresh(); show({ az: -53, el: 18, at: [0, MIDDLE, 18], span: 72 });
  return panel.screen({
    step(dt) { const d = running ? pace(dt) : 0; if (d) { beat = (beat + d / input.period) % 1; show(); } },
    resize() { tanks.layout(); show(); for (const c of [map, byFill, byPeriod]) c.draw(); },
  });
}
const share = (t) => 0.03 + 0.87 * t;
const tone = (t) => `color-mix(in srgb, var(--c-blue) ${Math.round(share(t) * 100)}%, var(--c-panel))`;
