// First to run: starts the page, and says plainly what is wrong when the picture cannot be shown.
const $ = s => document.querySelector(s);
export const NOGL = '이 브라우저에서는 3차원 그림(WebGL 2)을 켤 수 없습니다. 하드웨어 가속을 켜거나 다른 브라우저로 열어 보세요.', NOFILE = '파일을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.', OLD = '이 브라우저 버전으로는 모형 파일의 압축을 풀 수 없습니다. 브라우저를 최신 버전으로 올린 뒤 다시 열어 보세요.';
export function fail(text, again) {
  const l = $('#load'); l.hidden = false; l.classList.remove('done'); l.classList.add('bad'); $('#ltext').textContent = text; $('.track').hidden = true; $('#lnum').hidden = true;
  const b = $('#lagain'); b.hidden = false; b.textContent = again || '다시 불러오기'; b.onclick = () => location.reload();
}
// put the cause of a failed start into words
export function why(x) { console.error(x); fail(/WebGL|context/i.test(String(x)) ? NOGL : NOFILE); }
if (typeof DecompressionStream === 'undefined') fail(OLD);
else {
  let g = null; try { g = document.createElement('canvas').getContext('webgl2'); } catch { /* no picture */ }
  if (!g) fail(NOGL); else { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); import('./app.js').catch(why); }
}
