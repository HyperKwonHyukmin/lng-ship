// 증발가스 추적: heat through the tank insulation, the gas it makes, and who uses it.
import { h, s, put, num, ink, openPanel, section, topReading, slider, choice, clock, readings, details, Chart, pathOf, sceneState, calm, pacer, write } from './calc-ui.js';
import { INPUTS, FIXED, boilOff, wallTemperature } from './math/boiloff.js';
import { levelOf, TANK, TANKS } from './math/tank.js';
export { boilOff, wallTemperature };

export const meta = { id: 'boiloff', title: '증발가스 추적', about: '탱크로 스며든 열이 가스가 되어 어디로 가는지' };

const USERS = [
  { key: 'engine', name: '주기관 2대', color: 'accent', parts: ['main_engine_port', 'main_engine_stbd'] },
  { key: 'generator', name: '발전기 4대', color: 'ochre', parts: ['generator_1', 'generator_2', 'generator_3', 'generator_4'] },
  { key: 'reliq', name: '재액화', color: 'blue', parts: ['reliquefaction'] },
  { key: 'burnt', name: '연소 처리', color: 'teal', parts: ['gcu'] },
];
const perDay = (kgh) => kgh * 24 / 1000; // t/day
const DEPTH = FIXED.mastic + FIXED.t2 + FIXED.tb + FIXED.t1;

export async function create(host, hooks = {}) {
  const panel = openPanel(host, meta.id, hooks), pace = pacer(); await panel.ready;
  const input = Object.fromEntries(Object.entries(INPUTS).map(([k, v]) => [k, v.start]));
  let r = boilOff(input), tank = 1, picked = null, sailed = 0, running = false, flowing = 0;
  const send = (view = null) => {
    const left = 1 - r.usedShare / 100 * sailed, level = levelOf(FIXED.filled * left) - TANK.floor;
    panel.scene(sceneState({
      tanks: TANKS.map(() => ({ level, surface: null })), section: { axis: 'x', at: 0 }, view, highlight: picked ? USERS.find((u) => u.key === picked).parts : [],
      wallHeat: { tank, outside: input.outside, hull: r.hullT, barrier: r.barrierT, membrane: FIXED.tc, coffer: FIXED.coffer, cofferHull: r.bulkT, flux: r.flux, fluxCoffer: r.fluxC,
        side: r.tanks[tank].side / 1000, ends: r.tanks[tank].ends / 1000, tanks: r.tanks.map((t) => t.heat / 1000), mastic: FIXED.mastic, secondary: FIXED.t2, barrierThickness: FIXED.tb, primary: FIXED.t1 },
    }));
  };

  const top = topReading('하루에 증발하는 LNG (추정)');
  const flow = flowPicture((key) => { picked = picked === key ? null : key; flow.pick(picked); send(); });

  const change = (key) => (v) => { input[key] = v; refresh(); };
  const slide = (key, label, unit, digits = 0, hint) => slider({ id: `${meta.id}-${key}`, label, unit, digits, hint, ...INPUTS[key], value: input[key], onInput: change(key) });
  const speed = slide('speed', '선속', 'kn', 1), route = slide('route', '항해 거리', '해리');
  const controls = h('div', { class: 'calc-controls' }, speed.el, slide('outside', '바깥 온도', '°C').el, slide('foam', '단열재 열전도율', 'mW/m·K').el, route.el);

  const daily = (key) => (x) => perDay(boilOff({ ...input, speed: x })[key]);
  const bySpeed = new Chart({
    id: 'boiloff-by-speed', title: '선속별 가스 배분', lead: '자연 증발과 연료 수요가 만나는 속력보다 느리면 가스가 남고, 빠르면 모자랍니다. 끌어서 선속을 바꿉니다.', height: 236,
    x: { min: 10, max: 20, step: 0.5, digits: 1, label: '선속', unit: 'kn', rows: [10, 12, 14, 16, 17, 18, 19, 20] }, y: { unit: 't/일', min: 0, max: 90, readDigits: 1 },
    series: [{ name: '자연 증발', color: 'ink', get: daily('bog') }, { name: '연료 수요', color: 'accent', get: (x) => { const q = boilOff({ ...input, speed: x }); return perDay(q.engine + q.generator); } },
      { name: '재액화', color: 'blue', get: daily('reliq') }, { name: '연소 처리', color: 'teal', get: daily('burnt') }],
    onPick: (x) => { speed.set(x); change('speed')(x); },
  });

  const tanksBody = h('tbody'), tanksFoot = h('tfoot');
  const heatTable = h('table', { class: 'calc-table' }, h('thead', {}, h('tr', {}, ['탱크', '선체 쪽 벽 (kW)', '코퍼댐 쪽 벽 (kW)', '합계 (kW)', '증발 (t/\u2060일)'].map((t) => h('th', { scope: 'col', text: t })))), tanksBody, tanksFoot);
  const rowCells = TANKS.map((t, i) => { const c = [h('th', { scope: 'row', text: t.name }), h('td'), h('td'), h('td'), h('td')]; tanksBody.append(h('tr', {}, c)); return c; });
  const sumCells = [h('th', { scope: 'row', text: '합계' }), h('td'), h('td'), h('td'), h('td')]; tanksFoot.append(h('tr', {}, sumCells));
  const drops = resistancePicture();
  const pickTank = choice({ id: 'boiloff-tank', label: '3D에서 볼 탱크', cols: 4, value: 1, options: TANKS.map((t, i) => ({ value: i, label: t.name })), onPick(i) { tank = i; fillTanks(); send({ az: 0, el: 8, at: [0, (TANKS[i].y0 + TANKS[i].y1) / 2, 18], span: 70 }); } });

  const wall = new Chart({
    id: 'boiloff-wall', title: '단열벽 속 온도', lead: '온도 차이의 대부분을 폼 두 겹이 버팁니다. 2차 방벽은 약 1 mm로 얇아 선 하나로 그렸습니다.', height: 236,
    x: { min: 0, max: DEPTH * 1000, digits: 0, label: '안쪽 선체에서 잰 깊이', unit: 'mm', ticks: [0, 100, 200, 320, 421], rows: [0, 20, 100, 200, 320, 370, 421], knots: [20, 320, 321], step: 5 },
    y: { unit: '°C', min: -170, max: 50, count: 5, readDigits: 0, short: ' °C' },
    bands: [{ from: 20, to: 320, label: '2차 단열재', opacity: 0.05 }, { from: 321, to: 421, label: '1차 단열재', opacity: 0.1 }],
    refs: [{ x: 320.5, label: '2차 방벽', down: 60 }],
    series: [{ name: '선체 쪽', color: 'accent', label: false, get: (x) => wallTemperature(x / 1000, r, input.foam) }, { name: '코퍼댐 쪽', color: 'blue', dash: true, label: false, get: (x) => wallTemperature(x / 1000, r, input.foam, 'coffer') }],
  });

  const time = clock({ id: 'boiloff-voyage', label: '항해 경과', max: 1, step: 0.001, value: 0, start: '항해', words: (v) => `${num(v * r.days, 1)}일째, ${num(v * input.route)}해리`,
    onInput(v) { sailed = v; showVoyage(); send(); }, onToggle(on) { running = on; } });
  const used = (key) => (d) => r[key] * d * 24 / 1000;
  const voyage = new Chart({ id: 'boiloff-used', title: '항해 중 쓴 LNG', height: 200, stack: true,
    x: { min: 0, max: r.days, digits: 1, label: '경과', unit: '일' }, y: { unit: 't', min: 0, readDigits: 0 },
    series: [] });
  const usedBy = () => [{ name: '발전기', color: 'ochre', get: used('generator') }, { name: '주기관', color: 'accent', get: used('engine') }, ...(r.burnt > 1 ? [{ name: '연소 처리', color: 'teal', get: used('burnt') }] : [])];
  const trip = readings([{ key: 'days', label: '항해 일수' }, { key: 'used', label: '항해 중 쓰는 LNG' }, { key: 'back', label: '재액화로 되돌리는 LNG' }, { key: 'left', label: '지금 남은 LNG' }]);
  const facts = readings([{ key: 'heat', label: '스며드는 열' }, { key: 'flux', label: '선체 쪽 벽의 열유속' }, { key: 'hull', label: '안쪽 선체 온도' }, { key: 'barrier', label: '2차 방벽 온도' }, { key: 'power', label: '주기관 출력' }, { key: 'balance', label: '자연 증발과 연료 수요가 같은 선속' }]);

  panel.add(
    top.el,
    section('가스가 가는 곳', '띠의 굵기가 하루 가스량입니다. 오른쪽 이름을 누르면 3D 모델에서 그 장비가 드러납니다.', 'wide', flow.el),
    section('운항 조건', null, 'wide', controls),
    h('section', { class: 'calc-sec' }, bySpeed.el),
    section('항해 동안', '화물이 연료로 줄어드는 양입니다. 재액화로 되돌린 가스는 쓴 양에 넣지 않습니다.', time.el, time.marks, voyage.el, trip.el),
    section('열이 들어오는 곳', '바깥과 닿는 선체 쪽 벽과, 5 °C로 데워 두는 코퍼댐 쪽 벽을 나누어 계산했습니다.', heatTable, pickTank.el, drops.el),
    h('section', { class: 'calc-sec' }, wall.el, facts.el),
    details('계산 조건과 한계',
      '벽을 지나는 정상 상태 열전도로 구한 추정값입니다. 엔진 출력, 재액화 한도, 단열재 열전도율은 가정한 값이고 실제 장비의 보증값이 아닙니다.',
      '매스틱, 돔, 펌프 타워 받침, 모서리로 더 새는 열과 화물이 출렁여 늘어나는 증발은 넣지 않았습니다. 그래서 같은 두께의 실제 배에서 흔히 보증하는 하루 0.085 % 안팎(추정)보다 작게 나옵니다.',
      h('dl', { class: 'calc-read' }, [['화물', '174,000 m³의 98.5 %, 450 kg/m³'], ['증발 잠열', '510 kJ/kg'], ['단열재 두께 (Mark III Flex)', '2차 300 mm, 1차 100 mm'], ['선체 쪽 열전달', '2.5 W/m²·K'], ['주기관', '19.5 kn에서 21 MW, 140 g/kWh'], ['선내 전력', '2 MW, 160 g/kWh'], ['재액화 전력', '0.7 kWh/kg'], ['재액화 한도', '36 t/일']].map(([a, b]) => h('div', {}, h('dt', { text: a }), h('dd', { text: b })))),
      '주기관 연료는 선속의 세제곱으로 늘어난다고 보았습니다. 가스가 모자라면 LNG를 더 기화시키고, 재액화 한도를 넘으면 가스연소장치에서 태웁니다.'),
  );

  function fillTanks() {
    r.tanks.forEach((t, i) => { [t.side / 1000, t.ends / 1000, t.heat / 1000].forEach((v, k) => write(rowCells[i][k + 1], num(v, 1))); write(rowCells[i][4], num(perDay(t.bog), 1)); rowCells[i][0].parentNode.setAttribute('aria-selected', String(i === tank)); });
    const add = (f) => r.tanks.reduce((a, t) => a + f(t), 0);
    [add((t) => t.side) / 1000, add((t) => t.ends) / 1000, r.heat / 1000].forEach((v, k) => write(sumCells[k + 1], num(v, 1))); write(sumCells[4], num(perDay(r.bog), 1));
  }
  function showVoyage() {
    voyage.mark(sailed * r.days);
    trip.set('left', `${num((r.cargo - r.used * sailed) / 1000)} t (${num(100 - r.usedShare * sailed, 1)} %)`);
  }
  function refresh() {
    r = boilOff(input);
    const sentence = r.short > 1 ? `자연 증발만으로는 연료가 모자라 하루 ${num(perDay(r.short), 1)} t을 더 기화시켜야 합니다.`
      : r.burnt > 1 ? `재액화 한도를 넘은 ${num(perDay(r.burnt), 1)} t은 가스연소장치에서 태워 없앱니다.`
        : `연료로 쓰고 남은 ${num(perDay(r.reliq), 1)} t을 다시 액체로 만들어 탱크로 돌려보냅니다.`;
    top.set(num(perDay(r.bog), 1), 't/일', `화물의 ${num(r.rate, 3)} %/일`, sentence);
    flow.draw(r); drops.draw(r, input);
    bySpeed.update({ refs: r.balance > 10 && r.balance < 20 ? [{ x: r.balance, label: `${num(r.balance, 1)} kn`, down: 116, keep: r.balance < 18.6 }] : [] }); bySpeed.mark(input.speed);
    fillTanks(); wall.draw();
    voyage.update({ series: usedBy(), x: { ...voyage.o.x, max: r.days } }); showVoyage(); write(time.el.querySelector('.calc-clock-now'), `${num(sailed * r.days, 1)}일째, ${num(sailed * input.route)}해리`);
    trip.set('days', `${num(r.days, 1)}일`); trip.set('used', `${num(r.used / 1000)} t (${num(r.usedShare, 1)} %)`); trip.set('back', `${num(r.returned / 1000)} t`);
    facts.set('heat', `${num(r.heat / 1000)} kW`); facts.set('flux', `${num(r.flux, 1)} W/m²`); facts.set('hull', `${num(r.hullT, 0)} °C`); facts.set('barrier', `${num(r.barrierT, 0)} °C`); facts.set('power', `${num(r.enginePower / 1000, 1)} MW`); facts.set('balance', `${num(r.balance, 1)} kn`);
    send();
  }
  refresh(); send({ az: 0, el: 6, at: [0, 0, 18], span: 320 });

  return panel.screen({
    step(dt) {
      if (running) { const d = pace(dt); if (d) time.run(d / 16); }
      if (!calm()) { flowing = (flowing + dt * 26) % 1800; flow.move(flowing); }
    },
    resize() { flow.draw(r); drops.draw(r, input); for (const c of [bySpeed, wall, voyage]) c.draw(); },
  });
}

/** Bands from the four tanks to the users of the gas, as thick as the daily amount. */
function flowPicture(onPick) {
  const svg = s('svg', { role: 'group', 'aria-label': '탱크에서 나온 가스가 주기관, 발전기, 재액화, 연소 처리로 가는 양' }), el = h('div', { class: 'calc-plot' }, svg);
  let dashes = [], nodes = [], chosen = null;
  const band = (x0, y0, x1, y1, w) => { const m = (x0 + x1) / 2, a = w / 2; return `M${x0} ${y0 - a}C${m} ${y0 - a} ${m} ${y1 - a} ${x1} ${y1 - a}V${y1 + a}C${m} ${y1 + a} ${m} ${y0 + a} ${x0} ${y0 + a}Z`; };
  const mid = (x0, y0, x1, y1) => `M${x0} ${y0}C${(x0 + x1) / 2} ${y0} ${(x0 + x1) / 2} ${y1} ${x1} ${y1}`;
  return { el,
    draw(r) {
      const width = Math.max(240, Math.round(el.clientWidth || 348)), px = 1.45, gap = 9, x0 = 68, x1 = Math.round(x0 + (width - 68 - 104) * 0.46), x2 = width - 104;
      const from = r.tanks.map((t, i) => ({ name: `${TANKS[i].name} 탱크`, amount: perDay(t.bog), color: 'blue' }));
      if (r.short > 1) from.push({ name: '강제 기화', amount: perDay(r.short), color: 'ink2', forced: true });
      const total = from.reduce((a, f) => a + f.amount, 0), to = USERS.map((u) => ({ ...u, amount: perDay(r[u.key]) }));
      const tallFrom = from.reduce((a, f) => a + Math.max(30, f.amount * px) + gap, -gap), tallTo = to.reduce((a, u) => a + Math.max(38, u.amount * px) + 6, -6);
      const height = 250, out = [], trunk = height / 2; dashes = []; nodes = [];
      put(svg, { width, height, viewBox: `0 0 ${width} ${height}` });
      let y = (height - tallFrom) / 2, at = trunk - total * px / 2;
      for (const f of from) {
        const w = f.amount * px, room = Math.max(30, w), c = y + room / 2;
        out.push(s('path', { d: band(x0, c, x1, at + w / 2, w), fill: ink(f.color), 'fill-opacity': 0.26 }));
        const d = s('path', { d: mid(x0, c, x1, at + w / 2), fill: 'none', stroke: ink(f.color), 'stroke-width': 1.5, 'stroke-dasharray': '3 15', 'stroke-opacity': 0.8 }); dashes.push(d); out.push(d);
        out.push(s('text', { x: 0, y: c - 2, text: f.name }), s('text', { x: 0, y: c + 13, class: 'strong', text: num(f.amount, 1) }));
        y += room + gap; at += w;
      }
      let used = trunk - total * px / 2; y = (height - tallTo) / 2;
      for (const u of to) {
        const w = u.amount * px, room = Math.max(38, w), c = y + room / 2;
        if (w > 0.05) {
          out.push(s('path', { d: band(x1 + 7, used + w / 2, x2, c, w), fill: ink(u.color), 'fill-opacity': 0.34 }));
          const d = s('path', { d: mid(x1 + 7, used + w / 2, x2, c), fill: 'none', stroke: ink(u.color), 'stroke-width': 1.5, 'stroke-dasharray': '3 15' }); dashes.push(d); out.push(d);
        }
        out.push(s('rect', { x: x2, y: c - Math.max(1, w / 2), width: 4, height: Math.max(2, w), fill: ink(u.color) }));
        const label = [s('rect', { x: x2 + 4, y: c - 22, width: 100, height: 44, fill: 'transparent' }), s('text', { x: x2 + 12, y: c - 3, text: u.name }), s('text', { x: x2 + 12, y: c + 14, class: 'strong', text: `${num(u.amount, 1)} t/일` })];
        const act = () => onPick(u.key);
        const node = u.parts.length ? s('g', { class: 'calc-node', role: 'button', tabindex: 0, id: `boiloff-use-${u.key}`, 'aria-pressed': String(chosen === u.key), 'aria-label': `${u.name} ${num(u.amount, 1)} t/일, 3D에서 보기`, onclick: act, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } } }, label) : s('g', {}, label);
        node.dataset.key = u.key; nodes.push(node); out.push(node);
        y += room + 6; used += w;
      }
      const t0 = trunk - total * px / 2;
      out.push(s('rect', { x: x1, y: t0, width: 7, height: total * px, fill: ink('ink') }), s('text', { x: x1 + 3, y: t0 - 10, 'text-anchor': 'middle', class: 'strong halo', text: `${num(total, 1)} t/일` }));
      const focus = svg.contains(document.activeElement) ? document.activeElement.id : null;
      svg.replaceChildren(...out); if (focus) document.getElementById(focus)?.focus();
    },
    pick(key) { chosen = key; for (const n of nodes) if (n.hasAttribute('role')) n.setAttribute('aria-pressed', String(n.dataset.key === key)); },
    move(at) { for (const d of dashes) d.setAttribute('stroke-dashoffset', -at.toFixed(1)); },
  };
}

/** Where the temperature falls between the outside and the cargo. */
function resistancePicture() {
  const svg = s('svg', { role: 'img' }), key = h('p', { class: 'calc-hint', style: { 'margin-top': '4px' } }), el = h('figure', { class: 'calc-fig', style: { 'margin-top': '16px' } }, h('div', { class: 'calc-fig-title', text: '온도 차이를 버티는 층' }), h('div', { class: 'calc-plot' }, svg), key);
  return { el, draw(r, input) {
    const width = Math.max(240, Math.round(svg.parentNode.clientWidth || 348)), k = input.foam / 1000, all = r.wall;
    const parts = [['선체 표면', 1 / FIXED.film, 'ink2'], ['2차 단열재', FIXED.t2 / k, 'ochre'], ['1차 단열재', FIXED.t1 / k, 'teal']].map(([name, q, color]) => ({ name, share: q / all, drop: r.flux * q, color }));
    put(svg, { width, height: 52, viewBox: `0 0 ${width} 52`, 'aria-label': parts.map((p) => `${p.name} ${num(p.drop)} K`).join(', ') });
    let x = 0; const out = [];
    for (const p of parts) {
      const w = p.share * (width - 4), text = `${p.name} ${num(p.drop)} K`; out.push(s('rect', { x, y: 4, width: Math.max(1, w), height: 16, fill: ink(p.color), rx: 1 }));
      if (w > textWidthOf(text)) out.push(s('text', { x, y: 38, text })); x += w + 2;
    }
    svg.replaceChildren(...out); write(key, `바깥 ${num(input.outside)}\u00a0°C와 화물 −163\u00a0°C의 차이 ${num(input.outside + 163)}\u00a0K 가운데 선체 표면이 맡는 것은 ${num(parts[0].drop)}\u00a0K뿐입니다.`);
  } };
}
const textWidthOf = (t) => [...t].reduce((w, c) => w + (c > '\u2fff' ? 13 : 7), 4);
