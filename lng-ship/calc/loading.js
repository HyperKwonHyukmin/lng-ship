// 화물 싣기: filling and emptying the tanks, the ballast that moves the other way, draughts and hull bending.
import { h, s, put, num, ink, openPanel, loadTables, section, topReading, slider, choice, clock, readings, details, Chart, pathOf, sceneState, pacer, clamp } from './calc-ui.js';
import { INPUTS, HOG_MAX, SAG_MAX, MIN_AFT, MAIN_DECK, TRUNK_DECK, AXIS, INERTIA, LOAD_END, CLOCK_END, COOLING, loading, momentAt, shearAt, stressAt, cargoLevel, ballastLevel, cooling, clockTo } from './math/loading.js';
import { TANK, TANKS } from './math/tank.js';
export { loading, momentAt, shearAt, stressAt };

export const meta = { id: 'loading', title: '화물 싣기', about: '탱크를 채우고 비울 때 흘수와 선체 굽힘' };

const STEP = 0.25, HOURS = Array.from({ length: CLOCK_END / STEP + 1 }, (_, i) => i * STEP);
const BAYS = [[-100.8, -60], [-60, -10.2], [-10.2, 39.6], [39.6, 90.8]];
const HULL = [[-149.5, 26.5], [-143.5, 14], [-141.5, 9.2], [-145.5, 6], [-146, 2.4], [-142, 0], [104, 0], [131, 6.4], [141, 11.3], [149.5, 13.2], [149.5, 26.5]];
const TRUNK = [[-101, 26.5], [-93, 34.5], [90.8, 34.5], [90.8, 26.5]], HOUSE = [[93, 26.5], [93, 50], [108, 50], [108, 45], [124, 45], [124, 26.5]];

export async function create(host, hooks = {}) {
  const panel = openPanel(host, meta.id, hooks), pace = pacer(), T = await loadTables('loading'); await panel.ready;
  const plan = { order: 0, lag: 0, rho: 450 };
  let hour = 20, now, course, running = false, ready = false, say = '', tone = null;
  const at = (hour, p = plan) => loading({ ...clockTo(hour), ...p }, T);
  const track = (p) => HOURS.map((t) => at(t, p));
  const usual = track({ order: 0, lag: 0, rho: 450 });
  const read = (list, f) => (t) => { const q = clamp(t, 0, CLOCK_END) / STEP, i = Math.min(Math.floor(q), list.length - 2); return f(list[i]) + (f(list[i + 1]) - f(list[i])) * (q - i); };

  const top = topReading('굽힘 한도 사용률 (추정)');
  const phase = (t) => (t < COOLING ? `예냉 ${num(t, 1)} h` : t <= LOAD_END ? `적하 ${num(t - COOLING, 1)} h` : `하역 ${num(t - LOAD_END, 1)} h`);
  const time = clock({ id: 'loading-time', label: '작업 시각', max: CLOCK_END, step: STEP, value: hour, start: '작업', stops: [{ at: 0, label: '예냉' }, { at: COOLING, label: '적하' }, { at: LOAD_END, label: '하역' }, { at: CLOCK_END, label: '44 h' }],
    words: (t) => `${num(t, 1)} h, ${phase(t)}`, onInput(t) { hour = t; if (ready) show(); }, onToggle(on) { running = on; } });

  // the ship along its length, with shear force and bending moment under it on the same scale
  const LEFT = 40, RIGHT = 34, together = new Set();
  const side = profile(LEFT, RIGHT), ends = { min: -149.5, max: 149.5 };
  const along = { ...ends, label: '배 길이 방향 위치', unit: 'm', digits: 0, ticks: [-150, -100, -50, 0, 50, 100, 150].map((v) => clamp(v, -149.5, 149.5)), tickText: (v) => (v <= -149 ? '선수' : v >= 149 ? '선미' : num(v)), rows: [-120, -90, -60, -30, 0, 30, 60, 90, 120], step: 1, word: (v) => `중앙에서 ${num(Math.abs(v))} m ${v < 0 ? '앞' : '뒤'}` };
  const shear = new Chart({ id: 'loading-shear', title: '전단력', height: 148, left: LEFT, right: RIGHT, group: together, samples: 120, x: { ...along, hide: true }, y: { unit: 'MN', min: -40, max: 40, count: 4, readDigits: 1, short: ' MN' }, series: [{ name: '전단력', color: 'blue', area: true, label: false, get: (y) => shearAt(y, now, T) }] });
  const bend = new Chart({ id: 'loading-bend', title: '굽힘모멘트', height: 214, left: LEFT, right: RIGHT, group: together, samples: 120, x: along, y: { unit: 'GN·m', min: -4.5, max: 5, count: 5, readDigits: 2, short: ' GN·m' },
    refs: [{ y: HOG_MAX, label: `호깅 한도 ${num(HOG_MAX, 1)}`, color: 'bad' }, { y: -SAG_MAX, label: `새깅 한도 ${num(SAG_MAX, 1)}`, color: 'bad' }],
    series: [{ name: '굽힘모멘트', color: 'accent', area: true, label: false, get: (y) => momentAt(y, now, T) }] });

  const recount = (key) => (v) => { plan[key] = v; replan(); };
  const order = slider({ id: 'loading-order', label: '한쪽부터 싣는 정도', digits: 2, ...INPUTS.order, value: 0, onInput(v) { plan.order = v; ways.set(Number.isInteger(v) ? v : null); replan(); }, hint: '0은 네 탱크를 함께, +1은 선수 1번부터, −1은 선미 4번부터 하나씩 채우고 비웁니다.' });
  const ways = choice({ id: 'loading-way', label: '싣는 순서', cols: 3, value: 0, options: [{ value: 1, label: '선수부터' }, { value: 0, label: '네 탱크 함께' }, { value: -1, label: '선미부터' }], onPick(v) { order.set(v); plan.order = v; replan({ az: 0, el: 4, at: [0, 0, 16], span: 320 }); } });
  const lag = slider({ id: 'loading-lag', label: '평형수가 늦는 시간', unit: 'h', digits: 2, ...INPUTS.lag, value: 0, onInput: recount('lag') });
  const rho = slider({ id: 'loading-rho', label: 'LNG 밀도', unit: 'kg/m³', ...INPUTS.rho, value: 450, onInput: recount('rho') });

  const facts = readings([
    { key: 'hog', label: '최대 호깅' }, { key: 'sag', label: '최대 새깅' }, { key: 'shear', label: '최대 전단력' }, { key: 'stress', label: '상갑판 종굽힘응력 (추정)' }, { key: 'trunk', label: '트렁크 갑판 종굽힘응력 (추정)' }, { key: 'rise', label: '중앙부 휨 (추정)' },
    { key: 'ends', label: '선수·선미 흘수' }, { key: 'draught', label: '평균 흘수' }, { key: 'trim', label: '트림 (+ 선미)' },
    { key: 'cargo', label: '실린 LNG' }, { key: 'ballast', label: '평형수' }, { key: 'weight', label: '배수량' }, { key: 'cool', label: '예냉에 쓴 LNG (이론 최소)' }]);

  // everything over the 44 hours, on one clock
  const clockwork = new Set(), hours = { min: 0, max: CLOCK_END, step: STEP, digits: 1, label: '작업 시각', unit: 'h', ticks: [0, 12, 20, 28, 36, 44], rows: [0, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 44] };
  const setTime = (t) => { time.play.set(false); running = false; time.move(t); };
  const over = (o) => new Chart({ group: clockwork, samples: HOURS.length, onPick: setTime, x: { ...hours, ...o.x }, ...o, bands: [{ from: 0, to: COOLING, opacity: 0.05, foot: true, label: o.phases && '예냉' }, { from: LOAD_END, to: CLOCK_END, opacity: 0.05, foot: true, label: o.phases && '하역' }] });
  const useChart = over({ id: 'loading-use', title: '시간별 굽힘 한도 사용률', height: 196, phases: true, y: { unit: '%', min: 0, readDigits: 0, short: ' %' }, refs: [{ y: 100, label: '한도 100 %', color: 'bad' }],
    series: [{ name: '현재 순서', color: 'accent', get: read([], () => 0) }, { name: '네 탱크 함께', color: 'ink2', dash: true, get: read(usual, (q) => q.used * 100) }] });
  const swapChart = over({ id: 'loading-swap', title: '화물과 평형수 맞바꿈', height: 196, y: { unit: '천 t', min: 0, max: 85, readDigits: 1 }, series: [{ name: 'LNG', color: 'blue', get: read([], () => 0) }, { name: '평형수', color: 'teal', get: read([], () => 0) }] });
  const tankChart = over({ id: 'loading-tanks', title: '탱크별 채움', height: 196, y: { unit: '%', min: 0, max: 100, readDigits: 0, short: ' %' }, series: ['accent', 'ochre', 'teal', 'blue'].map((color, i) => ({ name: TANKS[i].name, color, get: read([], () => 0) })) });
  const draughtChart = over({ id: 'loading-draught', title: '선수·선미 흘수', height: 196, y: { unit: 'm', min: 4, max: 12, count: 4, readDigits: 2 }, refs: [{ y: MIN_AFT, label: `프로펠러 잠김 한계 ${num(MIN_AFT, 1)} m`, below: true, side: 'middle' }], series: [{ name: '선수', color: 'blue', get: read([], () => 0) }, { name: '선미', color: 'accent', get: read([], () => 0) }] });
  const coolChart = new Chart({ id: 'loading-cool', title: '예냉 중 탱크 벽 온도', height: 196, lead: '적하 전에 멤브레인을 −130 °C까지 천천히 식힙니다.', x: { min: 0, max: LOAD_END, step: 0.5, digits: 1, label: '작업 시각', unit: 'h', ticks: [0, 4, 8, 12, 20, 28] }, y: { unit: '°C', min: -170, max: 40, count: 5, readDigits: 0, short: ' °C' },
    series: [{ name: '멤브레인', color: 'blue', get: (t) => cooling(t, T).membrane }, { name: '2차 방벽', color: 'ochre', get: (t) => cooling(t, T).barrier }] });

  panel.add(
    top.el,
    h('section', { class: 'calc-sec calc-wide' }, time.el, time.marks),
    section('배 길이를 따라 본 하중', '무게와 부력이 어긋나는 만큼 선체가 휩니다. 가운데가 위로 휘면 호깅, 아래로 휘면 새깅입니다. 세 그림의 가로 위치는 같습니다.', 'wide', side.el, shear.el, bend.el),
    section('작업 순서', '평형수를 제때 빼고 넣지 못하면 한쪽에 무게가 몰려 굽힘이 커집니다.', 'wide', ways.el, h('div', { class: 'calc-controls', style: { 'margin-top': '10px' } }, order.el, lag.el, rho.el)),
    section('작업 전체', '아무 그림이나 끌면 그 시각으로 옮깁니다.', useChart.el),
    h('section', { class: 'calc-sec' }, draughtChart.el),
    h('section', { class: 'calc-sec' }, swapChart.el), h('section', { class: 'calc-sec' }, tankChart.el),
    section('지금 이 시각의 값', null, facts.el), h('section', { class: 'calc-sec' }, coolChart.el),
    details('계산 조건과 한계',
      '모델 선형으로 계산한 정수압입니다. 배 무게와 굽힘 한도는 추정값이고 실제 적하지침서가 아닙니다. 실제 배에서는 승인된 적하지침서와 적하계산기를 쓰고, 자격 있는 사람과 선급이 확인해야 합니다.',
      '만재 상태는 복원성 화면과 같습니다. 배수량 약 120,370 t, 흘수 11.1 m(설계 흘수, 추정), 트림은 거의 0입니다. 선체의 만재흘수선 12.35 m는 허용되는 가장 깊은 흘수이며 이 상태에서는 닿지 않습니다.',
      '경하중량 35,000 t(선체 24,900, 화물창 4,000, 기관 3,500, 거주구 1,600, 선수미 의장 1,000 t)과 연료·저장품 3,500 t은 어림한 값입니다. 트림을 맞추려고 선수에 평형수를 만재 때 4,100 t, 평형수 항해 때 2,000 t 싣습니다. 선측과 이중저 평형수 탱크는 98 %까지 채웁니다.',
      '모델의 선체는 실제 배보다 통통합니다. 방형계수가 흘수 11.1 m에서 약 0.80이고, 이 크기의 실제 배는 0.75 안팎으로 봅니다(추정). 같은 무게라면 실제 배는 약 0.7 m 더 깊이 뜹니다. 선수와 선미가 더 날씬해 부력이 가운데로 몰리므로 호깅과 트림 변화도 여기보다 클 것입니다(추정).',
      '굽힘 한도는 국제선급연합회(IACS) 통일규칙 UR S11의 최소 단면에서 파랑 몫을 뺀 추정값입니다. 항해 중 기준이라 파도 없는 부두에서는 여유를 적게 잡은 셈입니다. 전단력의 한도는 근거가 되는 판 두께가 없어 표시하지 않습니다.',
      '중앙부 휨과 응력은 규칙 최소 단면 2차모멘트 471 m⁴와 중립축 높이 13 m로 어림했습니다. 트렁크 갑판은 중립축에서 더 멀어 상갑판보다 응력이 약 1.6배 큽니다.',
      '최대 굽힘은 정해 둔 지점들 가운데서 골라, 곡선의 꼭대기와 끝자리가 조금 다를 수 있습니다. 하역은 다 실은 뒤에 시작하고, 2 %는 탱크를 차게 두려고 남깁니다.'),
  );

  function replan(view = null) {
    course = plan.order === 0 && plan.lag === 0 && plan.rho === 450 ? usual : track(plan);
    const same = course === usual, most = Math.max(...course.map((q) => q.used * 100));
    useChart.update({ y: { ...useChart.o.y, max: Math.max(120, Math.ceil(most / 20 + 0.4) * 20) }, series: [{ name: same ? '네 탱크 함께' : '현재 순서', color: 'accent', get: read(course, (q) => q.used * 100) }, ...(same ? [] : [{ name: '함께 실을 때', short: '함께', color: 'ink2', dash: true, get: read(usual, (q) => q.used * 100) }])] });
    const deep = course.flatMap((q) => [q.fore, q.aft]);
    draughtChart.update({ y: { ...draughtChart.o.y, min: Math.min(4, Math.floor(Math.min(...deep))), max: Math.max(12, Math.ceil(Math.max(...deep) / 2) * 2) }, series: [{ name: '선수', color: 'blue', get: read(course, (q) => q.fore) }, { name: '선미', color: 'accent', get: read(course, (q) => q.aft) }] });
    swapChart.update({ series: [{ name: 'LNG', color: 'blue', get: read(course, (q) => q.cargo * plan.rho / 1e6) }, { name: '평형수', color: 'teal', get: read(course, (q) => q.ballast * 1.025 / 1e3) }] });
    tankChart.update({ series: plan.order === 0 ? [{ name: '1~4번', color: 'blue', get: read(course, (q) => q.tanks[0].fill * 100) }] : ['accent', 'ochre', 'teal', 'blue'].map((color, i) => ({ name: TANKS[i].name, color, get: read(course, (q) => q.tanks[i].fill * 100) })) });
    [say, tone] = sentence(); show(view);
  }

  function sentence() {
    const i = course.reduce((m, q, k) => (q.used > course[m].used ? k : m), 0), worst = course[i];
    const over = HOURS.filter((_, k) => course[k].used > 1), dry = course.reduce((m, q, k) => (q.aft < course[m].aft ? k : m), 0);
    const how = plan.order < -0.02 ? '선미부터 작업하는' : plan.order > 0.02 ? '선수부터 작업하는' : '네 탱크를 함께 다루는';
    const parts = [];
    if (over.length) parts.push(`${how} 이 순서는 ${num(over[0], 1)}~${num(over.at(-1), 1)} h에 굽힘 한도를 넘습니다. 가장 클 때 ${num(worst.used * 100)} %입니다.`);
    else parts.push(`${how} 이 순서에서 굽힘은 ${num(HOURS[i], 1)} h에 가장 커서 한도의 ${num(worst.used * 100)} %입니다.`);
    if (course[dry].aft < MIN_AFT) parts.push(`${num(HOURS[dry], 1)} h에는 선미 흘수가 ${num(course[dry].aft, 1)} m까지 얕아져 프로펠러가 드러납니다.`);
    return [parts.join(' '), over.length || course[dry].aft < MIN_AFT ? 'bad' : null];
  }

  /** Largest bending stress at height z, MPa. */
  const stressMost = (z) => Math.max(now.hog, now.sag) * 1e3 * (z - AXIS) / INERTIA;

  function show(view = null) {
    now = at(hour);
    top.set(num(now.used * 100), '%', `${now.hog >= now.sag ? '호깅' : '새깅'} ${num(Math.max(now.hog, now.sag), 2)} GN·m`, say, tone);
    side.draw(now, T);
    const shearMost = worstAt((y) => shearAt(y, now, T)), bendMost = worstAt((y) => momentAt(y, now, T)), most = shearAt(shearMost, now, T), wide = Math.abs(most) > 40;
    shear.o.y.min = wide ? -130 : -40; shear.o.y.max = wide ? 130 : 40; bend.o.y.max = now.hog > 4.9 ? 6.6 : 5;
    shear.draw(); bend.draw(); // the standing marker lies where each is largest
    shear.mark(shearMost); bend.mark(bendMost);
    for (const c of [useChart, swapChart, tankChart, draughtChart]) c.mark(hour); coolChart.mark(Math.min(hour, LOAD_END));
    facts.set('hog', `${num(now.hog, 2)} GN·m (${num(now.hog / HOG_MAX * 100)} %)`, now.hog > HOG_MAX ? 'bad' : null); facts.set('sag', `${num(now.sag, 2)} GN·m (${num(now.sag / SAG_MAX * 100)} %)`, now.sag > SAG_MAX ? 'bad' : null);
    facts.set('shear', `${num(Math.abs(most), 1)} MN`); facts.set('stress', `${num(stressMost(MAIN_DECK))} MPa`); facts.set('trunk', `${num(stressMost(TRUNK_DECK))} MPa`); facts.set('rise', `${num(Math.abs(now.rise) * 1000)} mm, ${now.rise >= 0 ? '호깅' : '새깅'}`);
    facts.set('ends', `${num(now.fore, 2)} / ${num(now.aft, 2)} m`, now.aft < MIN_AFT ? 'bad' : null); facts.set('draught', `${num(now.draught, 2)} m`); facts.set('trim', `${now.trim > 0 ? '+' : ''}${num(now.trim, 2)} m`);
    facts.set('cargo', `${num(now.cargo)} m³`); facts.set('ballast', `${num(now.ballast)} m³`); facts.set('weight', `${num(now.weight)} t`); facts.set('cool', `${num(cooling(Math.min(hour, LOAD_END), T).used)} m³`);
    panel.scene(sceneState({
      draught: now.draught, trim: now.trim, section: { axis: 'x', at: 2 }, view,
      tanks: now.tanks.map((t) => ({ level: t.fill > 0.002 ? cargoLevel(t.fill, T) - TANK.floor : 0, surface: null })),
      ballast: now.tanks.map((t) => (t.ballast > 0.002 ? ballastLevel(t.ballast, T) : 0)),
    }));
  }

  time.move(hour); ready = true; coolChart.draw(); replan({ az: 0, el: 4, at: [0, 0, 16], span: 320 });
  return panel.screen({
    step(dt) { const d = running ? pace(dt) : 0; if (d) time.run(d * 2.2); },
    resize() { side.draw(now, T); for (const c of [shear, bend, useChart, swapChart, tankChart, draughtChart, coolChart]) c.draw(); },
  });
}

/** Where along the ship f is largest, up or down. */
function worstAt(f) {
  let at = 0, most = -1; const look = (from, to, step) => { for (let y = Math.max(from, -149.5); y <= Math.min(to, 149.5); y += step) { const v = Math.abs(f(y)); if (v > most) { most = v; at = y; } } };
  look(-149.5, 149.5, 4); look(at - 3, at + 3, 1); return at;
}

/** Side view with tank and ballast filling. Heights are drawn twice as large as lengths. */
function profile(LEFT, RIGHT) {
  const svg = s('svg', { role: 'img' }), el = h('div', { class: 'calc-plot', style: { margin: '10px 0 14px' } }, svg);
  return { el, draw(now, T) {
    const width = Math.max(240, Math.round(el.clientWidth || 348)), kx = (width - LEFT - RIGHT) / 299, kz = kx * 2, X = (y) => LEFT + (y + 149.5) * kx, top = 22, keel = top + 50 * kz, Z = (z) => keel - z * kz;
    const wide = (TANKS[0].y1 - TANKS[0].y0) * kx > 42, bar = keel + 14, height = bar + 46, shape = (pts) => pathOf(pts.map(([y, z]) => [X(y), Z(z)])) + 'Z', out = [];
    put(svg, { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-label': `옆모습: 선수 흘수 ${num(now.fore, 2)} m, 선미 흘수 ${num(now.aft, 2)} m, 탱크 ${now.tanks.map((t) => num(t.fill * 100) + ' %').join(', ')}` });
    const slope = now.slope, sea = (y) => now.draught + slope * y;
    out.push(s('path', { d: pathOf([[0, Z(sea(-149.5 - LEFT / kx))], [width, Z(sea(149.5 + RIGHT / kx))], [width, keel + 4], [0, keel + 4]]) + 'Z', fill: ink('blue'), 'fill-opacity': 0.12 }));
    out.push(s('path', { d: shape(HULL), fill: ink('panel') }), s('path', { d: shape(HULL), fill: ink('ink'), 'fill-opacity': 0.05 }));
    for (const q of [HULL, TRUNK, HOUSE]) out.push(s('path', { d: shape(q), fill: 'none', stroke: ink('ink2'), 'stroke-width': 1.25, 'stroke-linejoin': 'round' }));
    TANKS.forEach((t, i) => {
      const { fill, ballast } = now.tanks[i], x = X(t.y0), w = (t.y1 - t.y0) * kx, z = fill > 0.002 ? T.LV.at(fill) : 3.61;
      out.push(s('rect', { x, y: Z(31.99), width: w, height: (31.99 - 3.61) * kz, fill: ink('panel') }), s('rect', { x, y: Z(z), width: w, height: (z - 3.61) * kz, fill: ink('blue'), 'fill-opacity': 0.42 }), s('rect', { x, y: Z(31.99), width: w, height: (31.99 - 3.61) * kz, fill: 'none', stroke: ink('ink'), 'stroke-width': 1 }));
      out.push(s('text', { x: x + w / 2, y: Z(17.8) + 5, 'text-anchor': 'middle', class: 'strong', text: `${num(fill * 100, fill > 0.975 ? 1 : 0)}${wide ? '\u202f%' : ''}` }));
      const [b0, b1] = BAYS[i], bx = X(b0) + 1, bw = (b1 - b0) * kx - 2;
      out.push(s('rect', { x: bx, y: bar, width: bw, height: 8, fill: ink('teal'), 'fill-opacity': 0.16 }), s('rect', { x: bx, y: bar, width: bw * ballast, height: 8, fill: ink('teal') }), s('text', { x: bx + bw / 2, y: bar + 24, 'text-anchor': 'middle', text: `${num(ballast * 100)}${wide ? '\u202f%' : ''}` }));
    });
    out.push(s('text', { x: X(-5), y: bar + 41, 'text-anchor': 'middle', text: wide ? '이중선체 평형수' : '위 화물, 아래 평형수 (%)' }));
    out.push(s('line', { x1: 0, x2: width, y1: Z(sea(-149.5 - LEFT / kx)), y2: Z(sea(149.5 + RIGHT / kx)), stroke: ink('blue'), 'stroke-width': 1.5 }));
    out.push(s('text', { x: 0, y: 13, text: `선수 흘수 ${num(now.fore, 2)} m`, class: 'strong' }), s('text', { x: width, y: 13, 'text-anchor': 'end', text: `선미 흘수 ${num(now.aft, 2)} m`, class: 'strong' }));
    svg.replaceChildren(...out);
  } };
}
