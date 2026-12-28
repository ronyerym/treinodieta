/* ui-corpo.js — aba Acompanhamento Corporal */
(function () {
  'use strict';
  const { $, esc, today, state, toast, num, save, remove, setting } = App;
  const B = Body;
  let editing = null, bmiTyped = false;
  const form = () => $('#b-form');
  const br = (v, d = 1) => (v == null || !isFinite(v) ? '—' : A.br(v, d));
  const sign = (v, d = 1, unit = '') => (v == null || !isFinite(v) ? '—' : (Math.round(v * 10 ** d) > 0 ? '+' : '') + A.br(Math.abs(v) < 0.5 / 10 ** d ? 0 : v, d) + unit);
  // verde = favorável, vermelho = desfavorável; better = -1 quando cair é bom
  const tone = (v, better) => (v == null || Math.abs(v) < 0.05 ? '' : v * better > 0 ? 'good' : 'bad');
  const delta = (v, better, d = 1, unit = '') => `<span class="${tone(v, better)}">${sign(v, d, unit)}</span>`;
  const profile = () => Object.assign({ height: B.REF.height, start: '', ref: '' }, setting('bodyProfile'));
  const records = () => B.sorted(state.db.body);
  const startOf = (p, list) => p.start || (list[0] && list[0].date) || '';
  const month = d => d.slice(5, 7) + '/' + d.slice(0, 4);
  const badge = s => `<span class="badge ${{ none: 'none', goal: 'good', above: 'good', within: 'good', attention: 'warn', off: 'bad' }[s.code]}">${s.label}</span>`;
  const empty = '<p class="empty">Cadastre a primeira avaliação para ver os dados aqui.</p>';
  const rows = (head, body) => `<tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr>` + body.map(r => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('');

  /* ---------- formulário ---------- */
  function autoBmi() {
    const f = form();
    if (bmiTyped) return;
    const v = B.bmiOf(num(f.weight.value), profile().height);
    f.bmi.value = v ? String(v).replace('.', ',') : '';
  }
  function weekHint() {
    const d = form().date.value;
    if (!d) { $('#b-hint').textContent = ''; return; }
    const from = B.weekStart(d), others = state.db.body.filter(r => B.weekStart(r.date) === from && (!editing || r.id !== editing.id));
    $('#b-hint').textContent = `Semana de ${A.dmy(from)} a ${A.dmy(B.addDays(from, 6))}.` + (others.length ? ` Já há ${others.length} avaliação(ões) nesta semana; as análises usam a mais recente.` : '');
  }
  function reset() {
    form().reset(); editing = null; bmiTyped = false; $('#b-cancel').hidden = true;
    form().date.value = today(); weekHint();
  }
  function read() {
    const f = form(), d = f.date.value;
    if (!d) throw new Error('Informe a data da avaliação.');
    if (d > today()) throw new Error('A data não pode estar no futuro.');
    const field = (name, label, min, max) => {
      const v = num(f[name].value);
      if (!(v >= min && v <= max)) throw new Error(`${label}: informe um número entre ${min} e ${max}.`);
      return v;
    };
    return {
      id: editing ? editing.id : DB.uid(), _v: editing ? editing._v : undefined, created: editing ? editing.created : Date.now(), date: d,
      weight: field('weight', 'Peso', 30, 300), bmi: field('bmi', 'IMC', 10, 80), bf: field('bf', 'Gordura corporal', 3, 70), muscle: field('muscle', 'Taxa muscular', 10, 95), notes: f.notes.value.trim()
    };
  }
  async function submit(ev) {
    ev.preventDefault();
    try {
      const rec = read();
      if (state.db.body.some(r => r.date === rec.date && r.id !== rec.id) && !confirm(`Já existe avaliação em ${A.dmy(rec.date)}. Salvar outra na mesma data?`)) return;
      if (await save('body', rec, editing ? 'Avaliação atualizada.' : 'Avaliação salva.')) reset();
    } catch (e) { toast(e.message, true); }
  }
  function edit(r) {
    const f = form();
    editing = r; bmiTyped = true; $('#b-cancel').hidden = false; f.date.value = r.date;
    ['weight', 'bmi', 'bf', 'muscle'].forEach(k => { f[k].value = String(r[k]).replace('.', ','); });
    f.notes.value = r.notes || ''; weekHint(); $('#b-formbox').scrollIntoView({ behavior: 'smooth' });
  }
  const saveProfile = patch => save('settings', { key: 'bodyProfile', value: Object.assign(profile(), patch), _v: (state.db.settings.find(s => s.key === 'bodyProfile') || {})._v }, 'Perfil salvo.');

  /* ---------- gráfico com eixo de datas ---------- */
  function chart(el, series, { unit, goal, goalLabel } = {}) {
    const all = series.flatMap(s => s.points);
    if (!series[0].points.length) { el.innerHTML = empty; return; }
    const W = Math.max(260, el.clientWidth || 600), H = 230, L = 44, R = 10, T = 14, Bt = 24;
    const xs = all.map(p => Date.parse(p.date)), ys = all.map(p => p.value).concat(goal == null ? [] : [goal]);
    let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) { x0 -= 7 * 864e5; x1 += 7 * 864e5; }
    const pad = Math.max(0.5, (Math.max(...ys) - Math.min(...ys)) * 0.1);
    const y0 = Math.floor(Math.min(...ys) - pad), y1 = Math.ceil(Math.max(...ys) + pad);
    const x = d => L + (W - L - R) * (Date.parse(d) - x0) / (x1 - x0), y = v => T + (H - T - Bt) * (1 - (v - y0) / (y1 - y0));
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">`;
    for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4; s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${br(v, 1)}</text>`; }
    const ticks = W < 420 ? 2 : 4;
    for (let i = 0; i <= ticks; i++) { const d = new Date(x0 + (x1 - x0) * i / ticks).toISOString().slice(0, 10); s += `<text x="${x(d)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === ticks ? 'end' : 'middle'}">${d.slice(8)}/${d.slice(5, 7)}/${d.slice(2, 4)}</text>`; }
    if (goal != null) s += `<line class="goalline" x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}"/><text class="goaltext" x="${L + 4}" y="${y(goal) - 4}">${esc(goalLabel)}</text>`;
    series.forEach(se => {
      if (!se.points.length) return;
      s += `<polyline class="${se.cls}line" points="${se.points.map(p => `${x(p.date)},${y(p.value)}`).join(' ')}"/>`.replace('class="refline"', 'class="ref"');
      if (se.cls !== 'ref') se.points.forEach(p => { const tip = `${A.dmy(p.date)} · ${se.label}: ${br(p.value)} ${unit}`; s += `<circle class="${se.cls ? se.cls + 'dot' : 'dot'}" cx="${x(p.date)}" cy="${y(p.value)}" r="4"/><circle class="hit" cx="${x(p.date)}" cy="${y(p.value)}" r="12" data-tip="${esc(tip)}"/>`; });
    });
    const keys = series.filter(se => se.points.length).map(se => `<span><i class="${se.cls ? 'k-' + se.cls : ''}"></i>${esc(se.label)}</span>`);
    if (goal != null) keys.push(`<span><i class="k-goal"></i>${esc(goalLabel)}</span>`);
    const table = `<details class="data"><summary>Ver dados</summary><table><tbody>${series.filter(se => se.cls !== 'ref').flatMap(se => se.points.map(p => `<tr><td>${A.dmy(p.date)}</td><td>${esc(se.label)}</td><td class="num">${br(p.value)} ${unit}</td></tr>`)).join('')}</tbody></table></details>`;
    el.innerHTML = (keys.length > 1 ? `<div class="keys">${keys.join('')}</div>` : '') + s + '</svg>' + table;
  }
  // linha do cronograma no intervalo mostrado
  function refLine(points, start, ref, key) {
    if (!start || !points.length) return [];
    const from = points[0].date < start ? start : points[0].date;
    let to = points[points.length - 1].date;
    if (B.days(from, to) < 56) to = B.addDays(from, 56);
    const dates = [from, ...B.schedule(ref).map(m => B.addMonths(start, m.m)).filter(d => d > from && d < to), to];
    return dates.map(d => ({ date: d, value: B.expected(d, start, ref, key) }));
  }
  function charts(list, p) {
    const g = $('#b-group').value, from = $('#b-from').value, to = $('#b-to').value;
    const shown = B.lastBy(list.filter(r => (!from || r.date >= from) && (!to || r.date <= to)), B.groupKey[g]);
    const start = startOf(p, list);
    const pts = f => shown.map(r => ({ date: r.date, value: f(r) }));
    const real = f => ({ label: 'Registrado', cls: '', points: pts(f) });
    const proj = key => ({ label: 'Projeção', cls: 'ref', points: refLine(pts(() => 0), start, p.ref, key) });
    // tendência: média móvel dos últimos 4 pontos
    const avg = f => ({ label: 'Tendência (média de 4)', cls: 's2', points: shown.length < 4 ? [] : shown.slice(3).map((r, i) => ({ date: r.date, value: shown.slice(i, i + 4).reduce((a, x) => a + f(x), 0) / 4 })) });
    chart($('#b-chart-bf'), [real(r => r.bf), avg(r => r.bf), proj('bf')], { unit: '%', goal: B.TARGET, goalLabel: 'meta 15%' });
    chart($('#b-chart-weight'), [real(r => r.weight), avg(r => r.weight), proj('weight')], { unit: 'kg' });
    chart($('#b-chart-muscle'), [real(r => r.muscle), avg(r => r.muscle)], { unit: '%' });
    chart($('#b-chart-bmi'), [real(r => r.bmi), avg(r => r.bmi)], { unit: '', goal: shown.length && Math.min(...shown.map(r => r.bmi)) < 28 ? 25 : null, goalLabel: 'limite do peso normal (25)' });
    chart($('#b-chart-mass'), [{ label: 'Massa livre de gordura', cls: '', points: pts(B.leanKg) }, { label: 'Massa de gordura', cls: 's2', points: pts(B.fatKg) }], { unit: 'kg' });
  }

  /* ---------- cartões e tabelas ---------- */
  function cards(list) {
    const w = B.weekly(list), c = w[w.length - 1], prev = w[w.length - 2];
    if (!c) { $('#b-cards').innerHTML = '<div class="card" style="grid-column:1/-1"><span>Nenhuma avaliação cadastrada</span><small>Preencha o registro semanal abaixo. Os indicadores aparecem a partir dos seus dados.</small></div>'; return; }
    const gap = prev && B.days(prev.date, c.date) > 10 ? ` (${A.dmy(prev.date)})` : '';
    const trend = (f, better, unit) => { const t = B.rate(list, f); return t ? `Tendência: <span class="${tone(t.perWeek, better)}">${sign(t.perWeek, 2)} ${unit}/semana</span>` : 'Tendência: dados insuficientes'; };
    const card = (title, value, lines) => `<div class="card"><span>${title}</span><b>${value}</b>${lines.map(l => `<em>${l}</em>`).join('')}</div>`;
    const before = (v, unit) => (prev ? `Semana anterior${gap}: ${br(v)}${unit}` : 'Sem semana anterior');
    const d = k => (prev ? c[k] - prev[k] : null);
    $('#b-cards').innerHTML =
      card('Peso corporal', br(c.weight) + ' kg', [before(prev && prev.weight, ' kg'), `Variação: ${delta(d('weight'), -1, 1, ' kg')} (${prev ? sign(d('weight') / prev.weight * 100, 1, '%') : '—'})`, trend(r => r.weight, -1, 'kg')]) +
      card('IMC', br(c.bmi), [before(prev && prev.bmi, ''), `Diferença: ${delta(d('bmi'), -1)}`, B.bmiClass(c.bmi)]) +
      card('Gordura corporal', br(c.bf) + '%', [before(prev && prev.bf, '%'), `Variação: ${delta(d('bf'), -1, 1, ' p.p.')}`, `Gordura estimada: ${br(B.fatKg(c))} kg`, c.bf <= B.TARGET ? '<span class="good">Em 15% ou menos</span>' : `Faltam ${br(c.bf - B.TARGET)} p.p. para 15%`]) +
      card('Taxa muscular', br(c.muscle) + '%', [before(prev && prev.muscle, '%'), `Variação: ${delta(d('muscle'), 1, 1, ' p.p.')}`, trend(r => r.muscle, 1, 'p.p.')]);
  }
  const actions = r => `<button class="small" data-act="edit" data-id="${esc(r.id)}">Editar</button> <button class="small danger" data-act="del" data-id="${esc(r.id)}">Excluir</button>`;
  function tableOf(el, list, all) {
    if (!list.length) { el.innerHTML = '<tr><td class="empty">Nenhuma avaliação.</td></tr>'; return; }
    const count = d => all.filter(r => B.weekStart(r.date) === B.weekStart(d)).length;
    el.innerHTML = rows(['Data', 'Semana de', 'Peso (kg)', 'IMC', 'Gordura (%)', 'Muscular (%)', 'Observações', 'Ações'],
      list.map(r => [A.dmy(r.date), A.dm(B.weekStart(r.date)) + (count(r.date) > 1 ? ` · ${count(r.date)} medições` : ''), br(r.weight), br(r.bmi), br(r.bf), br(r.muscle), esc(r.notes || ''), actions(r)]));
  }
  // referências para as variações acumuladas
  function bases(list) {
    const c = list[list.length - 1], before = n => list.filter(r => r.date <= B.addDays(c.date, -n)).pop();
    return [['Primeiro registro', list[0] === c ? null : list[0]], ['Há cerca de 1 mês', before(30)], ['Há cerca de 3 meses', before(91)], ['Referência do projeto', B.REF]];
  }
  function derived(list) {
    if (!list.length) { $('#b-derived').innerHTML = '<tr><td class="empty">Sem avaliações.</td></tr>'; return; }
    const c = list[list.length - 1];
    const ref = B.REF;
    $('#b-derived').innerHTML = rows(['Estimativa', 'Referência do projeto', 'Atual', 'Diferença'], [
      ['Massa de gordura (kg)', br(B.fatKg(ref)), br(B.fatKg(c)), delta(B.fatKg(c) - B.fatKg(ref), -1, 1, ' kg')],
      ['Massa livre de gordura (kg)', br(B.leanKg(ref)), br(B.leanKg(c)), delta(B.leanKg(c) - B.leanKg(ref), 1, 1, ' kg')]
    ]);
  }
  function refBox(p, list) {
    const chosen = p.ref === 'm15' ? 'm15' : 'doc';
    $('#b-ref').innerHTML = `<div class="alert ${p.ref ? 'info' : ''}"><b>${p.ref ? 'Referência do cronograma' : 'Confirme a referência do cronograma'}.</b> O documento fala em meta aos 15 meses (limite 18), mas a tabela dele só chega a 15% no mês 18; no mês 15 daria cerca de 15,6%.
      <div class="row"><label class="inline"><input type="radio" name="bref" value="doc" ${chosen === 'doc' ? 'checked' : ''}> Tabela do documento (15% no mês 18)</label><label class="inline"><input type="radio" name="bref" value="m15" ${chosen === 'm15' ? 'checked' : ''}> Meta no mês 15 (valores do mês 15 calculados)</label>${p.ref ? '' : '<button type="button" class="small" id="b-confirm">Confirmar</button>'}</div></div>
      <p class="hint">${startOf(p, list) ? `Mês 0: ${A.dmy(startOf(p, list))}${p.start ? '' : ' (data da primeira avaliação; altere no registro semanal se o projeto começou antes)'}.` : 'As datas aparecem quando houver a primeira avaliação ou uma data de início.'} O peso projetado é referência, não obrigação. O documento não projeta IMC nem taxa muscular.</p>`;
    $('#b-ref').querySelectorAll('[name=bref]').forEach(x => x.onchange = () => saveProfile({ ref: x.value }));
    const ok = $('#b-confirm'); if (ok) ok.onclick = () => saveProfile({ ref: chosen });
  }
  function scheduleTable(p, list) {
    const s = B.schedule(p.ref), start = startOf(p, list);
    $('#b-schedule').innerHTML = rows(['Etapa', 'Período previsto', 'Peso previsto (kg)', 'Gordura prevista', 'Muscular prevista', 'Registrado', 'Diferença', 'Situação'], s.map((m, i) => {
      const date = start ? B.addMonths(start, m.m) : '';
      // registro mais próximo do marco, até 21 dias de distância
      const near = date && list.filter(r => Math.abs(B.days(r.date, date)) <= 21).sort((a, b) => Math.abs(B.days(a.date, date)) - Math.abs(B.days(b.date, date)))[0];
      let result = '—', diff = '—', sit = !date ? '—' : date > today() ? 'A vencer' : 'Sem registro';
      if (near) {
        result = `${br(near.weight)} kg · ${br(near.bf)}%<br><small>${A.dmy(near.date)}</small>`;
        diff = `${sign(near.weight - m.weight, 1, ' kg')}<br>${delta(near.bf - m.bf, -1, 1, ' p.p.')}`;
        const gap = near.bf - m.bf;
        sit = gap > B.TOL ? '<span class="warn">Abaixo do ritmo</span>' : gap < -B.TOL ? '<span class="good">Acima do esperado</span>' : '<span class="good">Compatível</span>';
      }
      return [`Mês ${m.m}<br><small>${esc(m.note)}</small>`, date ? month(date) : '—', br(m.weight), br(m.bf) + '%', '—', result, diff, sit];
    }));
  }
  function compare(p, list) {
    const start = startOf(p, list), c = list[list.length - 1];
    if (!c) { $('#b-compare').innerHTML = empty; return; }
    const at = k => B.expected(c.date, start, p.ref, k);
    const line = (name, k, value, better, unit) => [name, br(at(k)) + unit, br(value) + unit, delta(value - at(k), better, 1, unit === '%' ? ' p.p.' : unit)];
    $('#b-compare').innerHTML = `<p class="hint">Previsto para ${A.dmy(c.date)}, data da última avaliação.</p><div class="scroll"><table>${rows(['Indicador', 'Projeção', 'Resultado', 'Diferença'], [
      line('Peso corporal', 'weight', c.weight, -1, ' kg'), line('Gordura corporal', 'bf', c.bf, -1, '%'),
      ['IMC', 'sem projeção', br(c.bmi), '—'], ['Taxa muscular', 'sem projeção', br(c.muscle) + '%', '—'],
      line('Massa de gordura', 'fm', B.fatKg(c), -1, ' kg'), line('Massa livre de gordura', 'ffm', B.leanKg(c), 1, ' kg')])}</table></div>${analysis(p, list)}`;
  }
  function viability(p, list) {
    const start = startOf(p, list), f = B.forecast(list, B.TARGET);
    if (f.reached) return 'A tendência já está em 15% ou menos.';
    if (!f.ok) return 'Ainda não é possível avaliar o prazo pela tendência. ' + f.why;
    if (f.date <= B.addMonths(start, B.REF.goalMonth)) return 'O prazo de 15 meses continua plausível pela tendência atual.';
    if (f.date <= B.addMonths(start, B.REF.limitMonth)) return 'A meta de 15 meses está apertada, mas o limite de 18 meses continua plausível.';
    return 'Pela tendência atual, a meta passaria do limite de 18 meses. Vale reavaliar o prazo ou o plano.';
  }
  function analysis(p, list) {
    const start = startOf(p, list), st = B.status(list, start, p.ref), w = B.weekly(list), good = [], care = [];
    [['Peso', r => r.weight, -1], ['Percentual de gordura', r => r.bf, -1], ['Taxa muscular', r => r.muscle, 1], ['IMC', r => r.bmi, -1]].forEach(([name, f, better]) => {
      const t = B.rate(list, f);
      if (t) (t.perWeek * better > 0.02 ? good : t.perWeek * better < -0.02 ? care : []).push(name);
    });
    return `<p><b>Trajetória geral:</b> ${badge(st)} ${st.reason}</p>
      <ul><li>Evoluindo positivamente: ${good.join(', ') || (w.length < 4 ? 'dados insuficientes' : 'nenhum indicador com tendência clara')}.</li>
      <li>Merecem atenção: ${care.join(', ') || 'nenhum pela tendência'}.</li><li>${viability(p, list)}</li>
      <li>${st.code === 'off' || st.code === 'attention' ? 'Reavalie adesão, medições e plano antes de mudar o prazo.' : 'Sem necessidade de reavaliar o plano com os dados atuais.'}</li></ul>`;
  }
  function forecasts(list) {
    const el = $('#b-forecast');
    if (!list.length) { el.innerHTML = empty; return; }
    const p = profile(), start = startOf(p, list), c = list[list.length - 1];
    const left = m => B.days(c.date, B.addMonths(start, m)) / 7;
    const need = m => (c.bf <= B.TARGET ? 'meta já atingida na última leitura' : left(m) >= 1 ? `${br((c.bf - B.TARGET) / left(m), 2)} p.p. por semana` : 'prazo encerrado');
    const tw = B.rate(list, r => r.weight), tb = B.rate(list, r => r.bf), tm = B.rate(list, r => r.muscle);
    el.innerHTML = `<div class="scroll"><table>${rows(['Meta', 'Data provável', 'Intervalo', 'Registros usados'], [20, 18, 15].map(t => {
      const f = B.forecast(list, t);
      if (f.reached) return [t + '%', 'Já alcançada na tendência', '—', f.n];
      if (!f.ok) return [t + '%', esc(f.why), '—', '—'];
      return [t + '%', month(f.date), `${month(f.from)} a ${f.to ? month(f.to) : 'sem limite definido'}`, f.n + ' semanas'];
    }))}</table></div>
    <ul><li>Ritmo observado do peso: ${tw ? `${sign(tw.perWeek, 2)} kg/semana (${sign(tw.perWeek * 4.35, 1)} kg/mês)` : 'dados insuficientes'}.</li>
    <li>Ritmo observado da gordura: ${tb ? sign(tb.perWeek, 2) + ' p.p./semana' : 'dados insuficientes'}. Taxa muscular: ${tm ? sign(tm.perWeek, 2) + ' p.p./semana' : 'dados insuficientes'}.</li>
    <li>Ritmo necessário para 15% no mês 15: ${need(B.REF.goalMonth)}; no limite do mês 18: ${need(B.REF.limitMonth)}.</li></ul>
    <p class="hint">Projeção em linha reta das últimas 16 semanas. O ritmo costuma diminuir com o tempo; nenhuma data é garantida.</p>`;
  }
  function weeklyReport(p, list) {
    const el = $('#b-weekly');
    if (!list.length) { el.innerHTML = empty; return; }
    const w = B.weekly(list), c = w[w.length - 1], prev = w[w.length - 2], start = startOf(p, list), st = B.status(list, start, p.ref);
    const vals = r => [r.weight, r.bmi, r.bf, r.muscle, B.fatKg(r), B.leanKg(r)];
    const names = ['Peso (kg)', 'IMC', 'Gordura (%)', 'Muscular (%)', 'Gordura estimada (kg)', 'Massa livre estimada (kg)'], better = [-1, -1, -1, 1, -1, 1];
    const acc = bases(list).filter(b => b[1]);
    const pct = [0, 1, 4, 5];
    const phrases = [];
    if (prev) {
      const dw = c.weight - prev.weight, db = c.bf - prev.bf;
      if (dw < -0.2 && Math.abs(db) < 0.2) phrases.push('O peso diminuiu, mas o percentual de gordura permaneceu estável.');
      else if (db < -0.2 && Math.abs(dw) < 0.2) phrases.push('O percentual de gordura diminuiu, mesmo com pouca alteração no peso.');
      else if (db < -0.2 && dw < -0.2) phrases.push('Peso e percentual de gordura diminuíram.');
      else if (db > 0.2) phrases.push('O percentual de gordura subiu nesta leitura; uma única medição não indica tendência.');
      else phrases.push('Poucas mudanças em relação à leitura anterior.');
      if (Math.abs(c.muscle - prev.muscle) >= 0.3) phrases.push('A taxa muscular percentual apresentou oscilação.');
    } else phrases.push('Primeira semana registrada: ainda não há comparação.');
    const notes = B.alerts(list);
    el.innerHTML = `<p class="hint">Semana de ${A.dmy(B.weekStart(c.date))} · avaliação de ${A.dmy(c.date)}</p>
      <h3>A. Resumo da semana</h3><div class="scroll"><table>${rows(['Indicador', 'Atual', 'Semana anterior', 'Diferença'], names.slice(0, 4).map((n, i) => [n, br(vals(c)[i]), prev ? br(vals(prev)[i]) : '—', prev ? delta(vals(c)[i] - vals(prev)[i], better[i]) : '—']))}</table></div>
      <h3>B. Evolução acumulada</h3><div class="scroll"><table>${rows(['Indicador', ...acc.map(b => b[0])], names.map((n, i) => [n, ...acc.map(b => { const d = vals(c)[i] - vals(b[1])[i]; return delta(d, better[i]) + (pct.includes(i) ? ` <small>(${sign(d / vals(b[1])[i] * 100, 1, '%')})</small>` : ''); })]))}</table></div>
      <h3>C. Avaliação do cronograma</h3><p>${badge(st)} ${st.reason}</p>
      <p>Previsto para ${A.dmy(c.date)}: ${br(B.expected(c.date, start, p.ref, 'bf'))}% de gordura; registrado: ${br(c.bf)}%. ${viability(p, list)}</p>
      <h3>D. Interpretação</h3><ul>${phrases.map(t => `<li>${t}</li>`).join('')}</ul>${notes.map(n => `<div class="alert ${n.level === 'bad' ? 'bad' : ''}">${n.text}</div>`).join('')}
      <p class="hint">Alertas informativos, sem valor de diagnóstico. A bioimpedância sofre influência de hidratação, alimentação, exercício e horário.</p>
      <h3>E. Conclusão da semana</h3><p>O projeto está evoluindo conforme o esperado para alcançar 15% de gordura?<br><b>${st.conclusion}</b></p>`;
  }
  function monthlyReport(p, list) {
    const sel = $('#b-month'), el = $('#b-monthly');
    const months = [...new Set(list.map(r => r.date.slice(0, 7)))].reverse(), keep = sel.value;
    sel.innerHTML = months.map(m => `<option value="${m}">${m.slice(5)}/${m.slice(0, 4)}</option>`).join('');
    if (months.includes(keep)) sel.value = keep;
    if (!months.length) { el.innerHTML = empty; return; }
    const inM = list.filter(r => r.date.startsWith(sel.value)), a = inM[0], z = inM[inM.length - 1];
    const upTo = list.filter(r => r.date <= z.date), st = B.status(upTo, startOf(p, list), p.ref);
    const line = (n, f, better) => [n, br(f(a)), br(f(z)), inM.length > 1 ? delta(f(z) - f(a), better) : '—'];
    el.innerHTML = `<p class="hint">${inM.length} avaliação(ões) no mês, de ${A.dmy(a.date)} a ${A.dmy(z.date)}.</p><div class="scroll"><table>${rows(['Indicador', 'Início', 'Fim', 'Diferença'], [
      line('Peso (kg)', r => r.weight, -1), line('Gordura (%)', r => r.bf, -1), line('Taxa muscular (%)', r => r.muscle, 1), line('IMC', r => r.bmi, -1),
      line('Massa de gordura estimada (kg)', B.fatKg, -1), line('Massa livre estimada (kg)', B.leanKg, 1)])}</table></div><p>Cronograma no fim do mês: ${badge(st)} ${st.reason}</p>`;
  }
  function fullHistory(list) {
    const sel = $('#b-year'), keep = sel.value, years = [...new Set(list.map(r => r.date.slice(0, 4)))].reverse();
    sel.innerHTML = '<option value="">Todos os anos</option>' + years.map(y => `<option>${y}</option>`).join('');
    sel.value = years.includes(keep) ? keep : '';
    tableOf($('#b-table'), list.filter(r => r.date.startsWith(sel.value)).reverse(), list);
  }
  function exportCsv() {
    const list = records();
    if (!list.length) return toast('Não há avaliações para exportar.', true);
    Export.download(`acompanhamento-corporal-${today()}.csv`, Export.toCSV(['data', 'peso_kg', 'imc', 'gordura_pct', 'taxa_muscular_pct', 'massa_gordura_kg_estimada', 'massa_livre_kg_estimada', 'observacoes'],
      list.map(r => [r.date, r.weight, r.bmi, r.bf, r.muscle, B.fatKg(r), B.leanKg(r), r.notes])), 'text/csv;charset=utf-8');
  }

  function render() {
    const list = records(), p = profile();
    if (document.activeElement !== $('#b-height')) $('#b-height').value = String(p.height).replace('.', ',');
    $('#b-start').value = p.start;
    if (!form().date.value) form().date.value = today();
    weekHint(); cards(list); tableOf($('#b-recent'), list.slice(-8).reverse(), list); charts(list, p); derived(list);
    refBox(p, list); scheduleTable(p, list); compare(p, list); forecasts(list); weeklyReport(p, list); monthlyReport(p, list); fullHistory(list);
  }
  App.initBody = () => {
    form().onsubmit = submit;
    $('#b-cancel').onclick = reset;
    form().weight.oninput = autoBmi;
    form().bmi.oninput = () => { bmiTyped = form().bmi.value.trim() !== ''; };
    form().date.onchange = weekHint;
    $('#b-height').onchange = () => {
      let h = num($('#b-height').value); if (h > 100) h /= 100;
      if (!(h >= 1.2 && h <= 2.3)) return toast('Altura inválida (em metros, ex.: 1,72).', true);
      $('#b-height').blur(); saveProfile({ height: h }).then(autoBmi);
    };
    $('#b-start').onchange = () => saveProfile({ start: $('#b-start').value });
    ['#b-group', '#b-from', '#b-to', '#b-month', '#b-year'].forEach(s => { $(s).onchange = render; });
    $('#b-clear').onclick = () => { $('#b-from').value = $('#b-to').value = ''; render(); };
    $('#b-csv').onclick = exportCsv;
    $('#page-corpo').addEventListener('click', e => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const r = state.db.body.find(x => x.id === b.dataset.id); if (!r) return;
      if (b.dataset.act === 'edit') edit(r); else remove('body', r.id, `a avaliação de ${A.dmy(r.date)}`);
    });
    reset();
  };
  App.renderers.corpo = render;
})();
