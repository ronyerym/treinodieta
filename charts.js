/* charts.js — gráficos SVG próprios, com dica ao passar o mouse/tocar e tabela de dados */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const empty = (el, msg) => { el.innerHTML = `<p class="empty">${esc(msg || 'Sem registros no período.')}</p>`; };
  const nice = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); return [1, 2, 2.5, 5, 10].map(m => m * p).find(x => x >= v); };
  const table = (data, unit, fmt = v => A.br(v, 1)) => `<details class="data"><summary>Ver dados</summary><table><tbody>${data.map(d => `<tr><td>${esc(d.label)}</td><td class="num">${fmt(d.value)} ${esc(unit)}</td></tr>`).join('')}</tbody></table></details>`;

  // tipo: 'bar' ou 'line'; data: [{label, value}]; goal: linha de referência opcional
  function series(el, data, { type = 'bar', unit = '', goal = null, fmt = v => A.br(v, 1), zero = true } = {}) {
    if (!data.length) return empty(el);
    const W = Math.max(260, el.clientWidth || 600), H = 210, L = 46, R = 8, T = 12, B = 24;
    const max = nice(Math.max(goal || 0, ...data.map(d => d.value)) / 4) * 4;
    // ritmo: a escala pode começar perto do menor valor (só em linha, nunca em barras)
    const lo = zero || type !== 'line' ? 0 : Math.floor(Math.min(...data.map(d => d.value)) * .9 / 30) * 30;
    const top = lo ? lo + Math.ceil((Math.max(...data.map(d => d.value)) * 1.05 - lo) / 120) * 120 : max;
    const step = (W - L - R) / data.length, y = v => T + (H - T - B) * (1 - (v - lo) / (top - lo)), x = i => L + step * (i + .5);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">`;
    for (let i = 0; i <= 4; i++) { const v = lo + (top - lo) * i / 4; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; }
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
    data.forEach((d, i) => { s += `<rect class="hit" x="${L + step * i}" y="${T}" width="${step}" height="${H - T - B}" data-tip="${esc(d.label)}: ${fmt(d.value)} ${esc(unit)}"/>`; });
    el.innerHTML = s + '</svg>' + table(data, unit, fmt);
  }
  // duas séries lado a lado, mesma escala
  function pair(el, data, names, unit) {
    if (!data.length) return empty(el);
    const W = Math.max(260, el.clientWidth || 600), H = 210, L = 46, R = 8, T = 12, B = 24;
    const max = nice(Math.max(1, ...data.map(d => Math.max(d.a, d.b))) / 4) * 4;
    const step = (W - L - R) / data.length, y = v => T + (H - T - B) * (1 - v / max), bw = Math.max(1.5, Math.min(14, step / 2 - 2));
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">`;
    for (let i = 0; i <= 4; i++) s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(max * i / 4)}" y2="${y(max * i / 4)}"/><text x="${L - 6}" y="${y(max * i / 4) + 4}" text-anchor="end">${A.br(max * i / 4)}</text>`;
    const every = Math.ceil(data.length / Math.max(1, Math.floor((W - L) / 48)));
    data.forEach((d, i) => {
      const x = L + step * (i + .5);
      [[d.a, x - bw - 1, 'mark'], [d.b, x + 1, 'mark2']].forEach(([v, bx, c]) => { if (v > 0) s += `<rect class="${c}" x="${bx}" y="${y(v)}" width="${bw}" height="${y(0) - y(v)}" rx="1.5"/>`; });
      if (i % every === 0) s += `<text x="${x}" y="${H - 6}" text-anchor="middle">${esc(d.label)}</text>`;
      s += `<rect class="hit" x="${L + step * i}" y="${T}" width="${step}" height="${H - T - B}" data-tip="${esc(d.label)} · ${esc(names[0])}: ${A.br(d.a)} ${esc(unit)} · ${esc(names[1])}: ${A.br(d.b)} ${esc(unit)}"/>`;
    });
    el.innerHTML = `<div class="keys"><span><i></i>${esc(names[0])}</span><span><i class="k-s2"></i>${esc(names[1])}</span></div>` + s + `</svg><details class="data"><summary>Ver dados</summary><table><tr><th></th><th class="num">${esc(names[0])}</th><th class="num">${esc(names[1])}</th></tr>${data.map(d => `<tr><td>${esc(d.label)}</td><td class="num">${A.br(d.a)}</td><td class="num">${A.br(d.b)}</td></tr>`).join('')}</table></details>`;
  }
  function scatter(el, pairs, xName, yName) {
    if (!pairs.length) return empty(el);
    const W = Math.max(260, el.clientWidth || 500), H = 210, L = 52, R = 10, T = 10, B = 36;
    const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1]);
    const ext = a => { const lo = Math.min(...a), hi = Math.max(...a), m = (hi - lo) * .08 || 1; return [lo - m, hi + m]; };
    const [x0, x1] = ext(xs), [y0, y1] = ext(ys);
    const x = v => L + (W - L - R) * (v - x0) / (x1 - x0), y = v => T + (H - T - B) * (1 - (v - y0) / (y1 - y0));
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">`;
    for (let i = 0; i <= 3; i++) { const v = y0 + (y1 - y0) * i / 3, u = x0 + (x1 - x0) * i / 3; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${A.br(v)}</text><text x="${x(u)}" y="${H - 20}" text-anchor="middle">${A.br(u)}</text>`; }
    s += `<text x="${(L + W) / 2}" y="${H - 4}" text-anchor="middle">${esc(xName)} → · vertical: ${esc(yName)}</text>`;
    pairs.forEach(p => { s += `<circle class="dot" cx="${x(p[0])}" cy="${y(p[1])}" r="4" data-tip="${esc(p[2] || '')} ${esc(xName)}: ${A.br(p[0])} · ${esc(yName)}: ${A.br(p[1])}"/>`; });
    el.innerHTML = s + '</svg>';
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
  window.Charts = { series, pair, scatter, hbars, share, tooltips, esc };
})();
