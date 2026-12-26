// Visitor counts (GoatCounter, no cookies): which tabs, views, scenes, build controls and calculators people open.
// The counter script itself is loaded in index.html and counts the visit. If it is blocked, nothing here has any effect.
const GROUP = { mode: '탭', v: '바로 보기', scene: '시연', calc: '계산', sky: '날씨', tool: '도구' };
const STEP = { 'step-next': '다음', 'step-prev': '이전', 'step-play': '이어서 보기' };

function count(name) {
  try { window.goatcounter?.count?.({ path: name.replace(': ', '/').replaceAll(' ', '-'), title: name, event: true }); } catch { /* counting must never disturb the page */ }
}

// the name of a button, or null for one that is not counted
function nameOf(b) {
  if (STEP[b.id]) return '건조: ' + STEP[b.id];
  if (/^step-\d+$/.test(b.id)) return '건조: 단계 고르기';
  const at = b.id.indexOf('-'), group = GROUP[b.id.slice(0, at)], text = b.textContent.trim();
  return group && text && !b.id.endsWith('-again') ? group + ': ' + text : null;
}

addEventListener('click', v => {
  if (!v.isTrusted) return;
  const b = v.target.closest?.('button[id]'), name = b && nameOf(b);
  if (name) count(name);
}, { capture: true });

// a calculator counts as used once per visit, when one of its values is first changed
const used = new Set();
addEventListener('input', v => {
  if (!v.isTrusted) return;
  const tab = document.querySelector('[id^="calc-"][role="tab"][aria-selected="true"]');
  if (!tab || !document.querySelector('#mode-calc[aria-selected="true"]') || used.has(tab.id)) return;
  used.add(tab.id); count('계산 값 바꾸기: ' + tab.textContent.trim());
}, { capture: true });
