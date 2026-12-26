/* charts.js — gráficos SVG próprios, com dica ao passar o mouse/tocar e tabela de dados */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const empty = (el, msg) => { el.innerHTML = `<p class="empty">${esc(msg || 'Sem registros no período.')}</p>`; };
  const nice = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); return [1, 2, 2.5, 5, 10].map(m => m * p).find(x => x >= v); };
  const table = (data, unit) => `<details class="data"><summary>Ver dados</summary><table><tbody>${data.map(d => `<tr><td>${esc(d.label)}</td><td class="num">${A.br(d.value, 1)} ${esc(unit)}</td></tr>`).join('')}</tbody></table></details>`;

  // tipo: 'bar' ou 'line'; data: [{label, value}]; goal: linha de referência opcional
  function series(el, data, { type = 'bar', unit = '', goal = null } = {}) {
    if (!data.length) return empty(el);
    const W = Math.max(260, el.clientWidth || 600), H = 210, L = 46, R = 8, T = 12, B = 24;
    const max = nice(Math.max(goal || 0, ...data.map(d => d.value)) / 4) * 4;
    const step = (W - L - R) / data.length, y = v => T + (H - T - B) * (1 - v / max), x = i => L + step * (i + .5);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">`;
    for (let i = 0; i <= 4; i++) s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(max * i / 4)}" y2="${y(max * i / 4)}"/><text x="${L - 6}" y="${y(max * i / 4) + 4}" text-anchor="end">${A.br(max * i / 4, 1)}</text>`;
    const every = Math.ceil(data.length / Math.max(1, Math.floor((W - L) / 48)));
    data.forEach((d, i) => { if (i % every === 0) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>`; });
    if (type === 'bar') {
      const bw = Math.max(2, Math.min(28, step - 2));
      data.forEach((d, i) => {
        const h = y(0) - y(d.value), r = Math.min(4, bw / 2, h);
        if (h > 0) s += `<path class="mark" d="M${x(i) - bw / 2},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z"/>`;
      });
    } else {
      s += `<polyline class="line" points="${data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ')}"/>`;
      data.forEach((d, i) => { s += `<circle class="dot" cx="${x(i)}" cy="${y(d.value)}" r="4"/>`; });
    }
    if (goal) s += `<line class="goal" x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}"/><text class="goaltxt" x="${W - R}" y="${y(goal) - 4}" text-anchor="end">meta atual ${A.br(goal)}</text>`;
    data.forEach((d, i) => { s += `<rect class="hit" x="${L + step * i}" y="${T}" width="${step}" height="${H - T - B}" data-tip="${esc(d.label)}: ${A.br(d.value, 1)} ${esc(unit)}"/>`; });
    el.innerHTML = s + '</svg>' + table(data, unit);
  }
  function hbars(el, data, { unit = '' } = {}) {
    if (!data.length) return empty(el);
    const max = Math.max(...data.map(d => d.value)) || 1;
    el.innerHTML = data.map(d => `<div class="hbar" data-tip="${esc(d.label)}: ${A.br(d.value, 1)} ${esc(unit)}"><span>${esc(d.label)}</span><i><b style="width:${d.value / max * 100}%"></b></i><em>${A.br(d.value, 1)} ${esc(unit)}</em></div>`).join('');
  }
  // barra 100% com legenda (distribuição dos macronutrientes)
  function share(el, parts) {
    const total = A.sum(parts, p => p.value);
    if (!total) return empty(el);
    el.innerHTML = `<div class="share">${parts.map((p, i) => `<i class="c${i}" style="flex:${p.value}" data-tip="${esc(p.label)}: ${A.br(p.value / total * 100, 1)}%"></i>`).join('')}</div>
      <ul class="legend">${parts.map((p, i) => `<li><i class="c${i}"></i>${esc(p.label)} <b>${A.br(p.value / total * 100, 1)}%</b> (${A.br(p.value)} kcal)</li>`).join('')}</ul>`;
  }
  function tooltips() {
    const tip = document.createElement('div');
    tip.className = 'tip'; tip.hidden = true; document.body.appendChild(tip);
    const move = e => {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (!t) { tip.hidden = true; return; }
      tip.textContent = t.dataset.tip; tip.hidden = false;
      tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = (e.clientY - 36) + 'px';
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerdown', move);
  }
  window.Charts = { series, hbars, share, tooltips, esc };
})();
