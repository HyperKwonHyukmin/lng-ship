// 복원성 확인: righting lever, IMO criteria, flooding, and rolling in waves from the side.
import { h, s, put, num, ink, openPanel, loadTables, section, topReading, slider, choice, playButton, readings, details, verdict, Chart, pathOf, sceneState, keepBelow, pacer, clamp, write } from './calc-ui.js';
import { INPUTS, SECTION_AT, PIVOT, LBP, stability, attitude, seaAt, leverAt, leverFixed, gmWith, gmWithout, shellHalf } from './math/stability.js';
import { TANK, tankOutline } from './math/tank.js';
import { AVOID } from './math/slosh.js';
import { RAD } from './math/table.js';
export { stability, attitude, leverAt };

export const meta = { id: 'stability', title: '복원성', about: '기울기, 파도, 침수에 배가 버티는 정도' };

const ZONES = [
  { value: 0, label: '침수 없음', flooded: [], span: 100 }, { value: 1, label: '선수 탱크', flooded: ['FP'], span: 90 },
  { value: 2, label: '좌현 1번', flooded: ['WB1P'] }, { value: 3, label: '좌현 2번', flooded: ['WB2P'] }, { value: 4, label: '좌현 3번', flooded: ['WB3P'] }, { value: 5, label: '좌현 4번', flooded: ['WB4P'] },
  { value: 6, label: '좌현 2·3번', flooded: ['WB2P', 'WB3P'] }, { value: 7, label: '기관실', flooded: ['ER'] },
];
const LOADS = [{ value: 'full', label: '만재', fill: 98.5, ballast: 0 }, { value: 'part', label: '절반 적재', fill: 50, ballast: 50 }, { value: 'empty', label: '평형수 항해 (화물 없음)', fill: 0, ballast: 98 }];
const TOP_OF_WINGS = 24.05;

export async function create(host, hooks = {}) {
  const panel = openPanel(host, meta.id, hooks), pace = pacer(), T = await loadTables('stability', 'stability-roll'); await panel.ready;
  const input = { zone: 0, fill: 98.5, ballast: 0, heel: 0, height: 6, period: 12 };
  let r, wave = 0, waving = false, strength = 0;

  const top = topReading('초기 GM (메타센터 높이, 추정)');
  const section3 = sectionPicture(T);
  const play = playButton({ id: 'stability-play', start: '파도에 띄우기', stop: '파도 멈추기', onToggle: (on) => { waving = on; } });
  const pose = h('span', { class: 'calc-clock-now' });
  const set = (key) => (v) => { input[key] = v; if (key === 'fill' || key === 'ballast') loads.set(LOADS.find((l) => l.fill === input.fill && l.ballast === input.ballast)?.value); refresh(); };
  const slide = (key, label, unit, digits = 0, hint) => slider({ id: `stability-${key}`, label, unit, digits, hint, ...INPUTS[key], value: input[key], onInput: set(key) });
  const fill = slide('fill', '화물 적재율', '%', 1), ballast = slide('ballast', '평형수', '%'), heel = slide('heel', '강제로 기울이기 (좌현)', '°', 0, '0이면 배가 스스로 멈추는 자세로 둡니다.');
  const loads = choice({ id: 'stability-load', label: '적재 상태', options: LOADS, value: 'full', onPick(v) { const l = LOADS.find((q) => q.value === v); input.fill = l.fill; input.ballast = l.ballast; fill.set(l.fill); ballast.set(l.ballast); refresh(); } });
  const zones = choice({ id: 'stability-zone', label: '물이 들어온 구역', options: ZONES, cols: 4, value: 0, onPick(v) { input.zone = v; refresh(view()); } });
  const view = () => ({ az: -90, el: 5, at: [0, SECTION_AT[input.zone], 14], span: ZONES[input.zone].span ?? 90 });

  const way = () => (r.phi0 < -0.05 ? -1 : 1); // levers are read towards the side she leans to
  const lever = new Chart({
    id: 'stability-gz', title: '복원정 곡선 (GZ)', height: 262, samples: 121, lead: '기울었을 때 배를 바로 세우는 힘의 팔 길이입니다. 0 아래로 가면 스스로 일어나지 못합니다.',
    x: { min: 0, max: 60, step: 1, label: '횡경사', unit: '°', ticks: [0, 10, 20, 30, 40, 50, 60], rows: [0, 5, 10, 15, 20, 25, 30, 40, 50, 60], word: (v) => `${num(v)}°` }, y: { unit: 'm', readDigits: 2, short: ' m', room: 0.17 },
    series: [], onPick: (x) => { heel.set(x); set('heel')(x); },
  });
  const rules = h('tbody'), ruleHead = h('p', { class: 'calc-lead' });
  const table = h('table', { class: 'calc-table', id: 'stability-criteria' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: '기준' }), h('th', { scope: 'col', text: '값' }), h('th', { scope: 'col', text: '기준값' }), h('th', { scope: 'col', text: '여유' }), h('th', { scope: 'col', text: '비교' }))), rules);

  const rolling = new Chart({ id: 'stability-roll', title: '파 주기별 횡동요 진폭', height: 200, lead: '파 주기가 배의 고유 횡동요 주기에 가까우면 크게 흔들립니다.',
    x: { min: 6, max: 20, step: 0.5, digits: 1, label: '파 주기', unit: 's', ticks: [6, 8, 10, 12, 14, 16, 18, 20] }, y: { unit: '°', min: 0, readDigits: 1, short: '°' },
    series: [{ name: '진폭', color: 'accent', label: false, get: (x) => T.ampt.at(input.zone, input.fill, input.ballast, x, input.height) }], onPick: (x) => { period.set(x); set('period')(x); } });
  const period = slide('period', '파 주기', 's', 1), height = slide('height', '파고', 'm', 1);
  const waves = readings([{ key: 'amp', label: '횡동요 진폭' }, { key: 'own', label: '고유 횡동요 주기 (침수 전)' }, { key: 'length', label: '파장' }, { key: 'height', label: '실제로 쓴 파고' }]);
  const gmChart = new Chart({ id: 'stability-gm', title: '적재율별 GM', height: 200, lead: '반쯤 찬 탱크는 액면이 함께 기울어 GM을 깎습니다.',
    x: { min: 0, max: 98.5, step: 0.5, digits: 1, label: '화물 적재율', unit: '%', ticks: [0, 20, 40, 60, 80, 98.5], tickDigits: 0, tickText: (v) => (v > 98 ? '98.5' : num(v)) }, y: { unit: 'm', min: 0, readDigits: 2, short: ' m' },
    series: [{ name: '자유표면 반영', color: 'blue', label: false, get: (x) => gmWith(x, input.ballast, T) }, { name: '자유표면 무시', color: 'ink2', dash: true, label: false, get: (x) => gmWithout(x, input.ballast, T) }], onPick: (x) => { fill.set(x); set('fill')(x); } });
  const facts = readings([{ key: 'draught', label: '흘수 (배 중앙)' }, { key: 'trim', label: '트림 (+ 선미)' }, { key: 'weight', label: '배수량' }, { key: 'kg', label: '무게중심 높이 KG' }, { key: 'km', label: '메타센터 높이 KM' }, { key: 'fs', label: '자유표면으로 잃는 GM' }]);

  panel.add(
    top.el,
    h('section', { class: 'calc-sec calc-wide' }, section3.el, h('div', { class: 'calc-row', style: { 'align-items': 'center' } }, play.el, pose)),
    section('적재와 침수', null, 'wide', loads.el, h('div', { class: 'calc-controls', style: { 'margin-top': '10px' } }, fill.el, ballast.el), zones.el, h('div', { style: { 'margin-top': '12px' } }, heel.el)),
    h('section', { class: 'calc-sec' }, lever.el),
    h('section', { class: 'calc-sec' }, h('h3', { text: '국제 기준과 비교' }), ruleHead, table),
    section('옆에서 오는 파도', null, height.el, period.el, rolling.el, waves.el),
    section('무게와 높이', null, gmChart.el, facts.el),
    details('계산 조건과 한계',
      '모델의 선형과 추정 중량으로 구한 추정값입니다. 이 숫자만으로 실제 배가 안전한지, 규칙에 맞는지 판단할 수 없습니다. 실제 배에서는 승인된 복원성 자료를 쓰고, 자격 있는 사람과 선급이 확인해야 합니다.',
      '만재 상태는 적하 화면과 같습니다. 배수량 약 120,370 t, 흘수 11.1 m(설계 흘수, 추정), 트림은 거의 0입니다. 선체의 만재흘수선 12.35 m는 허용되는 가장 깊은 흘수이며 이 상태에서는 닿지 않습니다.',
      '경하중량 35,000 t, 무게중심 높이 17.2 m, 연료와 저장품 3,500 t은 어림한 값입니다. LNG 밀도는 0.45 t/m³이고 탱크 4개를 같은 높이로 채운다고 봅니다. 선수의 트림용 평형수 4,100~2,000 t도 들어 있습니다.',
      '모델의 선체는 실제 배보다 통통합니다. 방형계수가 흘수 11.1 m에서 약 0.80이고, 이 크기의 실제 배는 0.75 안팎으로 봅니다(추정). 같은 무게라면 실제 배는 약 0.7 m 더 깊이 뜨고, 물에 잠긴 모양이 날씬해 메타센터 높이도 달라집니다.',
      '맨 위의 GM은 복원정 곡선이 시작하는 기울기이고, 적재율별 GM은 KM에서 KG와 자유표면 몫을 뺀 값이라 조금 다릅니다. 평형수의 자유표면은 채움 0, 25, 50, 75, 98 %에서 계산하고 그 사이는 직선으로 이었습니다.',
      '침수는 평형수 탱크 사이의 늑판과 중심선 거더가 수밀이라고 보고, 물이 들어온 구역만 바다와 통한다고 계산했습니다. 바람 기준과 상부 개구로 들어오는 물은 넣지 않았고, 복원정은 60°까지만 계산했습니다.',
      '침수 전 기준은 IMO 2008 IS Code A편 2.2의 여섯 항목, 침수 후 기준은 IGC Code의 네 항목입니다.'),
  );

  /** Whether the tanks are filled to a height that ships keep out of at sea. */
  const avoided = () => { const high = input.fill > 0 ? (T.lngt.at(input.fill, 0) - TANK.bottom) / (TANK.top - TANK.bottom) * 100 : 0; return high > AVOID[0] && high < AVOID[1]; };

  function refresh(newView = null) {
    r = stability(input, T); const wet = input.zone > 0, side = way(), q = (f) => (x) => side * f(side * x, input, T);
    const lean = Math.abs(r.phi0) < 0.05 ? '0.0' : num(Math.abs(r.phi0), 1), name = ZONES[input.zone].label;
    const say = (wet ? `${name}에 물이 들어오면 ${Math.abs(r.phi0) < 0.05 ? '옆으로는 기울지 않고' : `${side > 0 ? '좌현' : '우현'}으로 ${lean}° 기운 채 멈추고`} 흘수가 ${num(r.draught, 1)} m가 됩니다. ${side < 0 && input.ballast > 0 ? '평형수가 찬 탱크는 바다와 통하면 수면 높이까지 비어 반대쪽이 무거워집니다. ' : ''}` : '')
      + (r.fails ? `비교한 ${r.criteria.length}개 기준 가운데 ${r.fails}개를 벗어납니다.` : `비교한 ${r.criteria.length}개 기준값 안에 듭니다.`)
      + (wet ? ' 다만 규칙이 가정하는 손상보다 작은 침수입니다.' : '') + (avoided() ? ' 이만큼 채운 탱크는 바다에서 크게 출렁이므로 보통 피합니다.' : '');
    top.set(num(r.gm, 2), 'm', `기울기 ${lean}°${lean === '0.0' ? '' : side > 0 ? ' 좌현' : ' 우현'}`, say, r.fails ? 'bad' : null);

    const before = { ...input, zone: 0 }, peak = r.peakAt, series = [{ name: '현재', color: 'accent', get: q(leverAt) }, { name: '액면 고정', color: 'blue', dash: true, get: q(leverFixed) }];
    if (wet) series.push({ name: '침수 전', color: 'ink2', dash: true, get: (x) => side * leverAt(side * x, before, T) });
    lever.update({ series, x: { ...lever.o.x, label: side > 0 ? '횡경사, 좌현 쪽' : '횡경사, 우현 쪽' },
      bands: wet ? [] : [{ from: 0, to: 30, label: '0~30° 면적', color: 'accent', opacity: 0.07 }, { from: 30, to: 40, color: 'accent', opacity: 0.15 }],
      refs: [{ y: wet ? 0.1 : 0.2, label: `기준 ${wet ? '0.10' : '0.20'} m`, side: 'right' }, ...(wet && Math.abs(r.phi0) > 0.5 ? [{ x: Math.abs(r.phi0), label: `평형 ${lean}°`, down: 14 }] : [])],
      extra: (g, c, free) => { // slope at the start: GM read off at one radian
        const x0 = wet ? Math.abs(r.phi0) : 0, x1 = Math.min(60, x0 + c.y1 * 0.5 / r.gm / RAD); if (r.gm > 0) g.append(s('line', { x1: c.xTo(x0), y1: c.yTo(0), x2: c.xTo(x1), y2: c.yTo(r.gm * (x1 - x0) * RAD), stroke: ink('ink2'), 'stroke-width': 1 })), free.append(s('text', { x: c.xTo(x1) + 5, y: c.yTo(r.gm * (x1 - x0) * RAD) + 6, class: 'halo', text: `GM ${num(r.gm, 1)} m` }));
        const top = q(leverAt)(peak); if (!wet) g.append(s('circle', { cx: c.xTo(peak), cy: c.yTo(top), r: 4, fill: ink('accent'), stroke: ink('panel'), 'stroke-width': 2 })), free.append(s('text', { x: c.xTo(peak), y: c.yTo(top) - 9, 'text-anchor': 'middle', class: 'halo strong', text: `최대 ${num(top, 2)} m, ${num(peak)}°` }));
      } });
    write(ruleHead, wet ? '침수 후: IGC Code의 네 항목과 비교한 추정값입니다. 규칙은 옆에서 배 폭의 5분의 1(9.28 m) 깊이, 길이 약 14.4 m의 손상을 가정하고 화물창까지 뚫리는 경우도 봅니다. 여기서는 평형수 탱크나 기관실만 물에 잠기므로 규칙의 계산을 대신하지 못합니다.' : '침수 전: IMO 2008 IS Code의 여섯 항목과 비교한 추정값입니다.');
    rules.replaceChildren(...r.criteria.map((c) => h('tr', { 'data-tone': c.met ? null : 'bad' }, h('th', { scope: 'row' }, `${c.name} `, h('span', { text: c.unit })), h('td', { text: num(c.value, digits(c)) }), h('td', { text: num(c.limit, digits(c)) }),
      h('td', { text: signed(c.way === 'max' ? c.limit - c.value : c.value - c.limit, digits(c)) }), h('td', {}, verdict(c.met, '기준 안', '기준 밖')))));
    rolling.update({ refs: r.ownPeriod < 20 ? [{ x: r.ownPeriod, label: `고유 ${num(r.ownPeriod, 1)} s` }] : [] }); rolling.mark(input.period);
    waves.set('amp', `±${num(r.amp, 1)}°`); waves.set('own', `${num(r.ownPeriod, 1)} s`); waves.set('length', `${num(r.waveLength)} m`); waves.set('height', `${num(r.waveHeight, 1)} m${r.waveHeight < input.height - 0.01 ? ' (부서지는 한계)' : ''}`);
    gmChart.draw(); gmChart.mark(input.fill);
    facts.set('draught', `${num(r.draught, 2)} m`); facts.set('trim', `${r.trim > 0.005 ? '+' : ''}${num(r.trim, 2)} m`); facts.set('weight', `${num(r.weight)} t`); facts.set('kg', `${num(r.kg, 2)} m`); facts.set('km', `${num(r.km, 2)} m`); facts.set('fs', `${num(r.freeSurface, 2)} m`);
    section3.shape(input); show(newView);
  }

  function show(newView = null) {
    const forced = input.heel > 0 ? input : { ...input, heel: -90 }; // not forced: she lies at her own equilibrium, to either side
    const a = attitude(forced, wave, r, T, strength), eta = (x) => seaAt(x, wave, r, strength);
    section3.draw(a, input, eta); lever.mark(Math.min(60, Math.abs(a.phi)));
    write(pose, `${a.phi > 0.05 ? '좌현' : a.phi < -0.05 ? '우현' : '직립'} ${num(Math.abs(a.phi), 1)}°, GZ ${num(Math.abs(a.gz), 2)} m`);
    const turn = a.phi * RAD, flat = input.fill > 0 ? Array.from({ length: 21 }, (_, i) => { const x = -TANK.half + TANK.half * i / 10; return clamp((a.lngt + x * Math.sin(turn)) / Math.cos(turn), TANK.bottom, TANK.top) - TANK.floor; }) : null;
    const level = input.fill > 0 ? clamp(T.lngt.at(input.fill, 0), TANK.bottom, TANK.top) - TANK.floor : 0;
    panel.scene(sceneState({
      draught: a.keel, trim: a.slope * LBP, heel: a.phi, heave: a.heave, sea: strength > 0 ? { height: r.waveHeight * strength, period: input.period, dir: 90, phase: wave * 360 } : null,
      tanks: [0, 1, 2, 3].map(() => ({ level, surface: flat ? { from: 'side', eta: flat } : null })), section: { axis: 'y', at: a.at },
      floodedTanks: ZONES[input.zone].flooded, view: newView, ballast: [0, 1, 2, 3].map(() => T.blt.at(input.ballast)),
      highlight: input.zone === 7 ? ['main_engine_port', 'main_engine_stbd', 'generator_1', 'generator_2', 'generator_3', 'generator_4'] : [],
    }));
  }

  refresh(view());
  return panel.screen({
    step(real) {
      const want = waving ? 1 : 0; if (!waving && strength === 0) return;
      const dt = pace(real); if (!dt) return;
      strength = clamp(strength + Math.sign(want - strength) * dt / input.period * 1.6, 0, 1); if (!waving && strength < 0.01) strength = 0;
      wave = strength === 0 ? 0 : wave + dt / input.period; show();
    },
    resize() { section3.shape(input); for (const c of [lever, rolling, gmChart]) c.draw(); show(); },
  });
}

const digits = (c) => (c.id === 'restArea' ? 4 : c.digits), signed = (v, d) => (v > 0 ? '+' : '') + num(v, d);

/** The ship cut across, floating at her angle, with the two forces and the lever between them. */
function sectionPicture(T) {
  const svg = s('svg', { role: 'img', 'aria-label': '선체 단면, 물에 뜬 자세와 무게, 부력, 복원정' }), el = h('div', { class: 'calc-plot', style: { 'margin-top': '0' } }, svg);
  svg.classList.add('cut');
  const part = (a) => { const p = s('path', a); return p; };
  const sea = part({ fill: ink('blue'), 'fill-opacity': 0.16 }), top = part({ fill: 'none', stroke: ink('blue'), 'stroke-width': 1.5 }), hull = part({ fill: ink('panel') }), ballast = part({ fill: ink('teal'), 'fill-opacity': 0.4, 'fill-rule': 'evenodd' }), wet = part({ fill: ink('accent'), 'fill-opacity': 0.42 }),
    lng = part({ fill: ink('blue'), 'fill-opacity': 0.42 }), hold = part({ fill: ink('panel'), stroke: ink('ink2'), 'stroke-width': 1 }), shell = part({ fill: 'none', stroke: ink('ink'), 'stroke-width': 2, 'stroke-linejoin': 'round' }), mid = part({ stroke: ink('ink2'), 'stroke-width': 1, fill: 'none' }), forces = s('g'), words = s('g');
  svg.append(sea, top, hull, ballast, wet, hold, lng, shell, mid, forces, words);
  let body = [], port = [], both = [], width = 348, k = 5, base = 0, height = 0, cx = 174, tanked = true, room = false;
  const HOLD = [[-15.25, 3.08], [15.25, 3.08], [19.72, 7.55], [19.72, 24.05], [11.25, 32.52], [-11.25, 32.52], [-19.72, 24.05], [-19.72, 7.55]];
  const arrow = (x, z0, z1, color, text, side) => { const d = Math.sign(z1 - z0) * 5, y0 = base - z0 * k, y1 = base - z1 * k, X = cx + x * k; return [s('path', { d: `M${X} ${y0}V${y1}M${X - 4.5} ${y1 + d * 1.5}L${X} ${y1}L${X + 4.5} ${y1 + d * 1.5}`, fill: 'none', stroke: ink(color), 'stroke-width': 2, 'stroke-linejoin': 'round' }), s('circle', { cx: X, cy: y0, r: 4, fill: ink(color), stroke: ink('panel'), 'stroke-width': 2 }), s('text', { x: X + side * 9, y: (y0 + y1) / 2 + 5, 'text-anchor': side > 0 ? 'start' : 'end', class: 'halo strong', text })]; };
  return { el,
    shape({ zone }) {
      width = Math.max(240, Math.round(el.clientWidth || 348)); k = Math.min(8.4, width / 64); cx = width / 2; height = Math.round(48 * k); base = Math.round(29.5 * k); put(svg, { width, height, viewBox: `0 0 ${width} ${height}` });
      const zs = [0, 0.1, 0.5, 1.3, 2.1, 3.3, 4.5, 6.1, 7.7, 9.3, 10.9, 12.5, 14.1, 15.7, 17.3, 18.9, 20.5, 22.1, 24.05, 25.3, 26.45], right = zs.map((z) => [Math.max(0, shellHalf(zone, z, T)), z]);
      tanked = zone === 0 || (zone > 1 && zone < 7); room = zone === 1 || zone === 7;
      const deck = tanked ? [[19.646, 26.5], [11.7, 34.4], [-11.7, 34.4], [-19.646, 26.5]] : [];
      body = [...right, ...deck, ...right.slice().reverse().map(([x, z]) => [-x, z])];
      const upTo = zone === 7 ? 17.4 : TOP_OF_WINGS, low = right.filter(([, z]) => z <= upTo + 0.01); if (low.at(-1)[1] < upTo) low.push([shellHalf(zone, upTo, T), upTo]);
      const hollow = [[0, 3.08], [15.25, 3.08], [19.72, 7.55], [19.72, 24.05]];
      port = tanked ? [[0, 0], ...low, ...hollow.slice().reverse()] : low; both = [...low, ...low.slice().reverse().map(([x, z]) => [-x, z])];
    },
    draw(a, input, eta) {
      const c = Math.cos(a.phi * RAD), n = Math.sin(a.phi * RAD), out = PIVOT * n;
      const up = (p) => [p[0] * c + p[1] * n - out, -p[0] * n + p[1] * c - a.depth + a.heave]; // from the ship to the picture: metres, z over still water
      const dot = ([x, z]) => [cx + x * k, base - z * k], path = (pts) => (pts.length ? pathOf(pts.map(dot)) + 'Z' : ''), turned = (pts) => pts.map(up);
      const edge = width / 2 / k, wavy = Array.from({ length: 41 }, (_, i) => { const x = -edge + 2 * edge * i / 40; return [x, eta(x)]; }), outline = turned(body);
      const surface = pathOf(wavy.map(dot)), wing = tanked ? [port, port.map(([x, z]) => [-x, z])] : [], flooded = input.zone === 0 ? [] : room ? [both] : [port];
      const under = path([...wavy, [edge, -30], [-edge, -30]]);
      put(hull, { d: path(outline) }); put(shell, { d: path(outline) }); put(top, { d: surface }); put(sea, { d: under });
      const dry = input.zone > 1 && input.zone < 7 ? [wing[1]] : wing, zb = T.blt.at(input.ballast);
      put(ballast, { d: tanked && input.ballast > 0 ? dry.map((w) => path(turned(keepBelow(w, 0, 1, zb)))).join('') : '' });
      put(wet, { d: flooded.map((w) => path(keepBelow(turned(w), 0, 1, 0))).join('') });
      put(hold, { d: tanked ? path(turned(HOLD)) : '', fill: ink('panel') }); const liquid = tanked && input.fill > 0 ? keepBelow(turned(tankOutline()), 0, 1, a.lngt - a.depth + a.heave) : []; put(lng, { d: path(liquid) });
      const keel = dot(up([0, 0])), high = dot(up([0, tanked ? 34.4 : 26.5])); put(mid, { d: `M${keel}L${high}`, 'stroke-dasharray': '8 3 2 3' });
      const xG = a.xG - out, xB = a.xB - out, right = a.gz >= 0 ? 1 : -1, far = Math.abs(a.gz) > 0.15, long = clamp((a.zG - a.zB) / 2 - 0.5, 2, 5);
      forces.replaceChildren(...arrow(xG, a.zG, a.zG - long, 'ochre', '무게 G', -right), ...arrow(xB, a.zB, a.zB + long, 'teal', '부력 B', right));
      if (far) { const [x0, y0] = dot([xG, a.zG]), [x1] = dot([xB, a.zG]); forces.prepend(s('path', { d: `M${x1} ${y0 - 12}V${dot([0, a.zB + long])[1]}`, stroke: ink('teal'), 'stroke-width': 1 }), s('path', { d: `M${x0} ${y0}H${x1}`, stroke: ink('accent'), 'stroke-width': 3 })); }
      words.replaceChildren(s('text', { x: 0, y: 14, text: '우현' }), s('text', { x: width, y: 14, 'text-anchor': 'end', text: '좌현' }), s('text', { x: 0, y: base - 6, class: 'halo', text: '수면' }), far && s('text', { x: cx + (xG + xB) / 2 * k, y: base - a.zG * k - 14, 'text-anchor': 'middle', class: 'halo strong', text: `GZ ${num(Math.abs(a.gz), 2)} m` }) || '');
    },
  };
}
