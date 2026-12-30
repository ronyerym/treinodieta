/* ui-energia.js — cardio/corrida, resumo de gasto, sessões e integração com a alimentação */
(function () {
  'use strict';
  const { $, $$, esc, today, state, toast, num, save, remove, formDialog, setting } = App;
  const E = Energy, br = A.br;
  let sub = 'musc', editing = null;
  const form = () => $('#c-form');
  const card = (t, v, s) => `<div class="card"><span>${t}</span><b>${v}</b><small>${s || ''}</small></div>`;
  const signed = (v, d = 0) => (v == null ? '—' : (v > 0 ? '+' : '') + br(v, d));
  const commaNum = v => (v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ','));
  const rows = (head, body, empty) => (body.length ? `<tr>${head.map(h => `<th${h[1] ? ' class="num"' : ''}>${h[0]}</th>`).join('')}</tr>` + body.join('') : `<tr><td class="empty">${empty || 'Sem registros no período.'}</td></tr>`);
  const profile = () => Object.assign({ height: Body.REF.height, refWeight: Body.REF.weight }, E.DEF, setting('bodyProfile'));
  const sessions = () => Object.fromEntries(state.db.settings.filter(s => s.key.startsWith('session:')).map(s => [s.key.slice(8), s.value]));
  const opt = () => { const p = profile(); return { body: state.db.body, ref: p.refWeight, params: p, sessions: sessions() }; };

  App.strengthRows = list => E.strength(list, opt());
  App.snapshotStrength = rec => {
    const x = E.strength([rec], Object.assign(opt(), { sessions: {} }))[0];
    return { method: 'MET', met: x.met, code: x.code, kg: x.kg, min: Math.round(x.min * 100) / 100, time: x.source, kcal: Math.round(x.kcal) };
  };

  /* ---------- sessões de musculação ---------- */
  function renderSessions() {
    const p = App.range('t'), ses = sessions(), by = {};
    App.strengthRows(state.db.workouts.filter(r => A.inRange(r, p))).forEach(x => {
      const d = by[x.date] || (by[x.date] = { min: 0, planned: 0, kcal: 0, n: 0, names: {}, volume: 0 });
      d.min += x.min; d.planned += x.planned; d.kcal += x.kcal; d.n++; d.volume += A.volume(x.rec); d.names[x.rec.workout] = 1;
    });
    $('#t-sessions').innerHTML = rows([['Data'], ['Treino'], ['Exercícios', 1], ['Volume (kg)', 1], ['Soma por exercício', 1], ['Duração real', 1], ['Tempo usado', 1], ['kcal (est.)', 1], ['Ações']],
      Object.keys(by).sort().reverse().map(d => {
        const s = by[d], real = ses[d];
        return `<tr><td>${A.dmy(d)}</td><td>${esc(Object.keys(s.names).join(', '))}</td><td class="num">${s.n}</td><td class="num">${br(s.volume)}</td><td class="num">${br(s.planned, 1)} min</td><td class="num">${real ? br(real, 1) + ' min<br><small>diferença ' + signed(real - s.planned, 1) + ' min</small>' : '—'}</td><td class="num">${br(s.min, 1)} min</td><td class="num">${br(s.kcal)}</td><td><button class="small" data-ses="${d}">Duração real</button></td></tr>`;
      }));
  }
  function sessionDialog(d) {
    const key = 'session:' + d, cur = state.db.settings.find(s => s.key === key);
    formDialog(`Duração real da sessão de ${A.dmy(d)}`, [{ name: 'min', label: 'Minutos (vazio = voltar à estimativa)', value: cur ? commaNum(cur.value) : '', wide: true }], async v => {
      if (!v.min.trim()) { if (cur) { await DB.del('settings', key); await App.reload(); App.render(); } return; }
      const m = num(v.min);
      if (!(m >= 1 && m <= 600)) throw new Error('Informe de 1 a 600 minutos.');
      await save('settings', { key, value: m, _v: cur ? cur._v : undefined }, 'Duração salva.');
    }, 'Vale para todos os exercícios deste dia (inclua os descansos, sem o cardio).');
  }

  /* ---------- cardio: formulário ---------- */
  function read() {
    const f = form(), t = f.type.value;
    const km = f.km.value.trim() ? num(f.km.value) : null, pace = f.pace.value.trim() ? E.parsePace(f.pace.value) : null;
    const auto = km > 0 && pace > 0;
    f.dur.readOnly = auto || t !== 'outra';
    if (auto) f.dur.value = commaNum(E.duration(km, pace)); else if (t !== 'outra') f.dur.value = '';
    const dur = auto ? E.duration(km, pace) : f.dur.value.trim() ? num(f.dur.value) : null;
    return { date: f.date.value, type: t, km, pace, dur, speed: E.speed(km, dur), kcal: f.kcal.value.trim() ? num(f.kcal.value) : null, use: f.use.value, route: f.route.value || null, effort: f.effort.value || null, notes: f.notes.value.trim() };
  }
  function preview() {
    const r = read(), c = E.cardio(r, opt()), parts = [];
    if (r.dur > 0) parts.push(`Duração ${E.fmtDur(r.dur)}${r.speed ? ` · velocidade ${br(r.speed, 2)} km/h` : ''}`);
    if (c.est != null) parts.push(`Estimativa MET: ${br(c.est)} kcal (MET ${br(c.met, 1)}, código ${c.code}${c.exact ? '' : ', faixa mais próxima'}; peso ${br(c.kg, 1)} kg${c.weightFrom ? ' de ' + A.dmy(c.weightFrom) : ' de referência'}; confiança ${c.confidence})`);
    else if (r.type === 'outra') parts.push('“Outra” não tem valor MET definido: informe as calorias manualmente');
    if (c.manual != null) parts.push(`Manual: ${br(c.manual)} kcal`);
    if (c.diff != null) parts.push(`Diferença manual − estimativa: ${signed(c.diff)} kcal`);
    if (c.used != null) parts.push(`No total diário entra: ${br(c.used)} kcal (${c.source})`);
    $('#c-preview').textContent = parts.join(' · ') || 'Duração e velocidade são calculadas a partir da distância e do ritmo (min:seg por km).';
  }
  function reset() {
    const f = form(); f.reset(); editing = null; f.date.value = today(); $('#c-cancel').hidden = true; preview();
  }
  async function submit(ev) {
    ev.preventDefault();
    const r = read();
    try {
      if (!r.date) throw new Error('Informe a data.');
      if (r.type !== 'outra') {
        if (!(r.km > 0 && r.km <= 500)) throw new Error('Informe a distância em km.');
        if (!(r.pace > 0 && r.pace <= 6000)) throw new Error('Informe o ritmo no formato min:seg, por exemplo 06:30.');
      } else if (r.km !== null && !(r.km > 0 && r.km <= 500)) throw new Error('Distância inválida.');
      if (r.pace !== null && !(r.pace > 0)) throw new Error('Ritmo inválido. Use min:seg.');
      if (!(r.dur > 0 && r.dur <= 1440)) throw new Error('Duração inválida.');
      if (r.kcal !== null && !(r.kcal > 0 && r.kcal <= 20000)) throw new Error('Calorias inválidas.');
      const c = E.cardio(r, opt());
      if (r.date > today() && !confirm('A data está no futuro. Salvar mesmo assim?')) return;
      if (c.diff != null && Math.abs(c.diff) > c.est * 0.5 && !confirm(`O valor manual (${br(c.manual)} kcal) difere mais de 50% da estimativa (${br(c.est)} kcal). Confirma?`)) return;
  const rec = Object.assign(r, {
  _v: editing ? editing._v : undefined,
  id: editing ? editing.id : DB.uid(),
  created: editing ? editing.created : Date.now(),

  // Campos usados pela interface local
  kcalEst: c.est == null ? null : Math.round(c.est),
  kcalUsed: c.used == null ? null : Math.round(c.used),
  src: c.source,
  met: c.met || null,
  kg: c.kg,

  // Campos compatíveis com o banco Supabase
  modality: r.type,
  distanceKm: r.km,
  paceMinKm: r.pace,
  durationMin: r.dur,
  speedKmh: r.speed,
  routeType: r.route,
  intensity: r.effort,
  caloriesManual: r.kcal,
  caloriesEstimated: c.est == null ? null : Math.round(c.est),
  caloriesUsed: c.used == null ? null : Math.round(c.used),
  calorieSource: c.source,
  energyMethod: null,
  energyConfidence: c.confidence || null,
  weightUsed: c.kg || null
});
>>>>>>> 04e5ed42114eb6601d35104dae339f993e53cbb8
      if (!editing && state.db.cardio.some(x => x.date === rec.date && x.type === rec.type && x.km === rec.km && x.dur === rec.dur) && !confirm('Já existe uma atividade idêntica nesta data. Salvar outra?')) return;
      if (await save('cardio', rec, editing ? 'Atividade atualizada.' : 'Atividade salva.')) reset();
    } catch (e) { toast(e.message, true); }
  }
  function toForm(r) {
    const f = form(); editing = r; $('#c-cancel').hidden = false;
    f.date.value = r.date; f.type.value = r.type; f.km.value = commaNum(r.km); f.pace.value = r.pace ? E.fmtPace(r.pace) : ''; f.dur.value = commaNum(r.dur);
    f.kcal.value = commaNum(r.kcal); f.use.value = r.use || 'auto'; f.route.value = r.route || ''; f.effort.value = r.effort || ''; f.notes.value = r.notes || '';
    preview(); $('#c-formbox').scrollIntoView({ behavior: 'smooth' });
  }

  /* ---------- cardio: indicadores ---------- */
  function totals(list) {
    const o = opt(), withKm = list.filter(r => r.km > 0 && r.type === 'corrida');
    const km = A.sum(list, r => r.km), runKm = A.sum(withKm, r => r.km);
    return { n: list.length, km, runKm, pace: runKm ? A.sum(withKm, r => r.dur) * 60 / runKm : null, dur: A.sum(list, r => r.dur), kcal: A.sum(list, r => E.cardio(r, o).used) };
  }
  const bucket = (mode, d) => (mode === 'month' ? d.slice(0, 7) : A.weekStart(d));
  const label = (mode, k) => (mode === 'month' ? k.slice(5) + '/' + k.slice(2, 4) : A.dm(k));
  function grouped(list, mode, f) {
    const g = {};
    list.forEach(r => (g[bucket(mode, r.date)] = g[bucket(mode, r.date)] || []).push(r));
    return Object.keys(g).sort().map(k => ({ label: label(mode, k), value: f(g[k]) })).filter(x => x.value != null);
  }
  function renderCardio() {
    const all = state.db.cardio, p = App.range('t'), inP = all.filter(r => A.inRange(r, p));
    const per = n => totals(all.filter(r => A.inRange(r, A.preset(n, today()))));
    const w = per('semana'), m = per('mes'), y = per('ano'), s = totals(inP);
    $('#c-cards').innerHTML = [
      card('Distância na semana', br(w.km, 2) + ' km', `corrida: ${br(w.runKm, 2)} km`), card('Distância no mês', br(m.km, 2) + ' km', `corrida: ${br(m.runKm, 2)} km`), card('Distância no ano', br(y.km, 2) + ' km', `corrida: ${br(y.runKm, 2)} km`),
      card('Ritmo médio de corrida', E.fmtPace(w.pace) + ' /km', `semana · mês: ${E.fmtPace(m.pace)}`),
      card('Duração no período', E.fmtDur(s.dur)), card('Calorias no período', br(s.kcal) + ' kcal'), card('Sessões no período', s.n)
    ].join('');
    const cmp = ['semana', 'mes'].map(n => { const now = A.preset(n, today()), bef = A.previous(n, now); return { n, now, bef, a: totals(all.filter(r => A.inRange(r, now))), b: totals(all.filter(r => A.inRange(r, bef))) }; });
    const line = (t, k, f) => `<tr><td>${t}</td>${cmp.map(c => `<td class="num">${f(c.a[k])}</td><td class="num">${c.b.n ? f(c.b[k]) : '—'}</td>`).join('')}</tr>`;
    $('#c-compare').innerHTML = `<tr><th>Indicador</th>${cmp.map(c => `<th class="num">${c.n === 'semana' ? 'Semana' : 'Mês'} até hoje<br><small>${A.dm(c.now.from)}–${A.dm(c.now.to)}</small></th><th class="num">mesmos dias antes<br><small>${A.dm(c.bef.from)}–${A.dm(c.bef.to)}</small></th>`).join('')}</tr>`
      + line('Distância (km)', 'km', v => br(v, 2)) + line('Ritmo de corrida (/km)', 'pace', E.fmtPace) + line('Duração', 'dur', E.fmtDur) + line('Calorias (kcal)', 'kcal', v => br(v)) + line('Sessões', 'n', v => br(v));
    const g = $('#c-group').value;
    Charts.series($('#c-km'), grouped(inP, g, l => totals(l).km), { unit: 'km' });
    Charts.series($('#c-pace'), grouped(inP, g, l => totals(l).pace), { type: 'line', unit: '/km', fmt: E.fmtPace, zero: false });
    Charts.series($('#c-kcal'), grouped(inP, g, l => totals(l).kcal), { unit: 'kcal' });

    const mode = $('#c-fmode').value, ys = A.uniq(all.map(r => r.date.slice(0, 4))).sort().reverse(), sel = $('#c-fyear'), keep = sel.value;
    sel.innerHTML = ys.map(v => `<option>${v}</option>`).join(''); if (ys.includes(keep)) sel.value = keep;
    $('#c-fday').hidden = mode !== 'day'; $('#c-fmonth').hidden = mode !== 'month'; sel.hidden = mode !== 'year';
    const want = mode === 'day' ? $('#c-fday').value : mode === 'month' ? $('#c-fmonth').value : mode === 'year' ? sel.value : '';
    const list = all.filter(r => !want || r.date.startsWith(want)).reverse(), o = opt();
    $('#c-table').innerHTML = rows([['Data'], ['Modalidade'], ['Distância', 1], ['Ritmo', 1], ['Duração', 1], ['Calorias', 1], ['Manual', 1], ['Estimativa MET', 1], ['Ações']], list.slice(0, 500).map(r => {
      const c = E.cardio(r, o);
      return `<tr><td>${A.dmy(r.date)}</td><td>${E.TYPES[r.type]}${r.route ? ` · ${E.ROUTES[r.route]}` : ''}${r.notes ? `<br><small>${esc(r.notes)}</small>` : ''}</td><td class="num">${r.km ? br(r.km, 2) + ' km' : '—'}</td><td class="num">${E.fmtPace(r.pace)}</td><td class="num">${E.fmtDur(r.dur)}</td><td class="num">${br(c.used)}<br><small>${c.source || 'sem valor'}</small></td><td class="num">${br(c.manual)}</td><td class="num">${br(c.est)}</td><td class="num"><button class="small" data-act="edit" data-id="${esc(r.id)}">Editar</button> <button class="small danger" data-act="del" data-id="${esc(r.id)}">Excluir</button></td></tr>`;
    }), 'Nenhuma atividade registrada.');
  }
  function csv() {
    const o = opt();
    if (!state.db.cardio.length) return toast('Não há registros para exportar.', true);
    Export.download(`cardio-${today()}.csv`, Export.toCSV(['data', 'modalidade', 'distancia_km', 'ritmo_min_km', 'duracao_min', 'velocidade_km_h', 'kcal_manual', 'kcal_estimada', 'kcal_usada', 'fonte', 'percurso', 'intensidade', 'observacoes'],
      state.db.cardio.map(r => { const c = E.cardio(r, o); return [r.date, r.type, r.km, r.pace ? E.fmtPace(r.pace) : '', r.dur, r.speed, c.manual, c.est == null ? null : Math.round(c.est), c.used == null ? null : Math.round(c.used), c.source, r.route, r.effort, r.notes]; })), 'text/csv;charset=utf-8');
  }

  /* ---------- resumo de gasto ---------- */
  const consolidated = () => E.daily(state.db.workouts, state.db.cardio, opt());
  function renderSummary() {
    const p = App.range('t'), all = consolidated(), days = all.filter(d => A.inRange(d, p));
    const t = k => A.sum(days, d => d[k]);
    let freq = null;
    if (days.length) {
      const from = all[0].date > p.from ? all[0].date : p.from, to = p.to > today() ? today() : p.to;
      freq = days.length / Math.max(1, A.daysBetween(from, to) / 7);
    }
    $('#s-cards').innerHTML = [
      card('Sessões de musculação', t('strengthN')), card('Sessões de cardio', t('cardioN')), card('Distância percorrida', br(t('km'), 2) + ' km'),
      card('Volume da musculação', br(t('volume')) + ' kg', 'carga × repetições; não é energia'),
      card('Gasto musculação', br(t('strength')) + ' kcal', 'estimativa MET'), card('Gasto cardio', br(t('cardio')) + ' kcal', `${t('manualN')} manual(is) · ${t('estN')} estimado(s)${t('noKcal') ? ` · ${t('noKcal')} sem valor` : ''}`),
      card('Gasto total registrado', br(t('total')) + ' kcal'), card('Tempo total', E.fmtDur(t('min'))), card('Frequência semanal', freq == null ? '—' : br(freq, 1) + ' dias', 'dias com atividade por semana')
    ].join('');
    const by = (mode, f) => grouped(days, mode, l => f(l));
    Charts.series($('#s-day'), days.slice(-62).map(d => ({ label: A.dm(d.date), value: d.total })), { unit: 'kcal' });
    const weeks = {};
    days.forEach(d => { const k = A.weekStart(d.date), w = weeks[k] || (weeks[k] = { a: 0, b: 0 }); w.a += d.strength; w.b += d.cardio; });
    Charts.pair($('#s-split'), Object.keys(weeks).sort().map(k => ({ label: A.dm(k), ...weeks[k] })), ['Musculação', 'Cardio'], 'kcal');
    Charts.series($('#s-km'), by('week', l => A.sum(l, d => d.km)), { unit: 'km' });
    Charts.series($('#s-pace'), grouped(state.db.cardio.filter(r => A.inRange(r, p)), 'week', l => totals(l).pace), { type: 'line', unit: '/km', fmt: E.fmtPace, zero: false });
    Charts.series($('#s-week'), by('week', l => A.sum(l, d => d.total)), { unit: 'kcal' });
    Charts.series($('#s-month'), by('month', l => A.sum(l, d => d.total)), { unit: 'kcal' });
    const food = Object.fromEntries(A.byDay(state.db.meals.filter(r => A.inRange(r, p))).map(d => [d.date, d.kcal]));
    const ex = Object.fromEntries(days.map(d => [d.date, d.total]));
    Charts.pair($('#s-intake'), A.uniq(Object.keys(food).concat(Object.keys(ex))).sort().slice(-31).map(d => ({ label: A.dm(d), a: food[d] || 0, b: ex[d] || 0 })), ['Consumo alimentar registrado', 'Gasto com exercício'], 'kcal');
    $('#s-table').innerHTML = rows([['Data'], ['Musculação', 1], ['Cardio', 1], ['Total', 1], ['Tempo', 1], ['Sessões', 1]], days.slice().reverse().map(d => `<tr><td>${A.dmy(d.date)}</td><td class="num">${br(d.strength)}</td><td class="num">${br(d.cardio)}${d.cardioN ? `<br><small>${d.manualN} man. · ${d.estN} est.</small>` : ''}</td><td class="num">${br(d.total)}</td><td class="num">${E.fmtDur(d.min)}</td><td class="num">${d.strengthN + d.cardioN}</td></tr>`));
    renderParams();
  }
  function renderParams() {
    const f = $('#p-form'), p = profile(), w = E.weightOn(state.db.body, today(), p.refWeight);
    if (!f.contains(document.activeElement)) ['age', 'sex', 'factor', 'spr', 'rest', 'effort'].forEach(k => { f[k].value = typeof p[k] === 'number' ? commaNum(p[k]) : p[k]; });
    $('#p-method').innerHTML = `<p><b>Peso em uso hoje:</b> ${br(w.kg, 1)} kg (${w.from ? 'avaliação de ' + A.dmy(w.from) : 'referência inicial; registre uma avaliação no Acompanhamento Corporal'}). Cada atividade usa o peso válido na data dela. Altura: ${br(p.height, 2)} m.</p>
      <ul><li>kcal = MET × 3,5 × peso (kg) ÷ 200 × minutos. Inclui o gasto de repouso do mesmo intervalo (gasto bruto).</li>
      <li>MET: <a href="https://pacompendium.com/" target="_blank" rel="noopener">2024 Adult Compendium of Physical Activities</a>. Musculação: ${Object.entries(E.STRENGTH).map(([c, v]) => `${c} = ${br(v[0], 1)} (${v[1]})`).join('; ')}. Intensidade leve e moderada usam o mesmo valor: a tabela adotada não traz um valor menor para musculação.</li>
      <li>Tempo por exercício sem cronômetro: repetições × segundos por repetição + séries × descanso. É estimativa.</li>
      <li>Cardio: MET pela velocidade média; sem interpolação (usa a faixa publicada mais próxima). Esteira, rua e pista usam a mesma tabela; inclinação e vento não entram.</li>
      <li>Gasto diário total: Mifflin-St Jeor × fator de atividade + exercício líquido (MET − 1). É a estimativa de maior incerteza.</li></ul>
      <p class="hint">Valores MET são médias de população: o gasto individual pode ser bem diferente. Use para acompanhar tendências, não como medida exata.</p>`;
  }
  async function saveParams(ev) {
    ev.preventDefault();
    const f = $('#p-form'), v = { age: num(f.age.value), factor: num(f.factor.value), spr: num(f.spr.value), rest: num(f.rest.value), sex: f.sex.value, effort: f.effort.value };
    if (!(v.age >= 14 && v.age <= 100 && v.factor >= 1.1 && v.factor <= 2 && v.spr >= 1 && v.spr <= 10 && v.rest >= 0 && v.rest <= 900)) return toast('Confira: idade 14–100, fator 1,1–2,0, segundos por repetição 1–10, descanso 0–900.', true);
    const cur = state.db.settings.find(s => s.key === 'bodyProfile') || {};
    document.activeElement.blur();
    await save('settings', { key: 'bodyProfile', value: Object.assign({}, cur.value, v), _v: cur._v }, 'Referências salvas.');
  }

  /* ---------- integração com a alimentação ---------- */
  function renderFood() {
    const p = profile(), day = $('#f-day').value || today(), goal = A.goalFor(state.db.goals, day);
    const meals = state.db.meals.filter(r => r.date === day), t = A.totals(meals), has = meals.length > 0;
    const d = consolidated().find(x => x.date === day) || { strength: 0, cardio: 0, total: 0, netKcal: 0, noKcal: 0 };
    const w = E.weightOn(state.db.body, day, p.refWeight), td = E.tdee(w.kg, p.height, p, d.netKcal);
    const v = (x, u) => (has ? br(x) + ' ' + u : '—');
    const line = (n, x, note) => `<tr><td>${n}${note ? `<br><small>${note}</small>` : ''}</td><td class="num">${x}</td></tr>`;
    $('#f-energy').innerHTML = `<div class="grid2"><div class="scroll"><table>
      ${line('Meta calórica do dia', br(goal.kcal) + ' kcal')}${line('Calorias consumidas', v(t.kcal, 'kcal'))}${line('Proteínas', v(t.prot, 'g'))}${line('Carboidratos', v(t.carb, 'g'))}${line('Gorduras', v(t.fat, 'g'))}${line('Fibras', v(t.fib, 'g'))}
      </table></div><div class="scroll"><table>
      ${line('Gasto estimado na musculação', br(d.strength) + ' kcal')}${line('Gasto no cardio', br(d.cardio) + ' kcal', d.noKcal ? `${d.noKcal} atividade(s) sem calorias` : 'manual quando informado; senão estimativa')}${line('Gasto total com exercícios', br(d.total) + ' kcal')}
      ${line('A. Saldo vs. meta', has ? signed(t.kcal - goal.kcal) + ' kcal' : '—', 'consumido − meta')}
      ${line('B. Saldo após exercícios registrados', has ? br(t.kcal - d.total) + ' kcal' : '—', 'consumido − exercício. Não é o déficit total')}
      ${line('C. Balanço energético estimado', has ? signed(t.kcal - td.total) + ' kcal' : '—', `consumido − gasto diário total estimado de ${br(td.total)} kcal (repouso ${br(td.bmr)} × ${br(p.factor, 2)} + exercício líquido)`)}
      </table></div></div>
      <p class="hint">${has ? (t.incomplete ? `${t.incomplete} item(ns) sem algum valor nutricional. ` : '') + 'Saldos só fazem sentido com o dia completo registrado.' : 'Sem alimentos registrados neste dia: os saldos não são calculados.'} A meta alimentar não aumenta por causa do exercício.</p>`;
  }
  function renderCorr() {
    if (!$('#f-corrbox').open) return;
    const el = $('#f-corr'), p = profile(), from = A.addDays(today(), -89), inP = d => d.date >= from && d.date <= today();
    const expected = setting('expectedMeals') || [];
    const logged = A.byDay(state.db.meals).filter(inP), full = logged.filter(d => expected.every(m => d.meals.includes(m)));
    const all = consolidated(), act = all.filter(inP), byDate = Object.fromEntries(act.map(d => [d.date, d]));
    const top = (list, k) => list.slice().sort((a, b) => b[k] - a[k]).slice(0, 3).filter(d => d[k] > 0).map(d => `${A.dmy(d.date)} (${br(d[k])} kcal)`).join(' · ') || 'sem dados';
    const freqActive = all.length ? act.length / A.daysBetween(all[0].date > from ? all[0].date : from, today()) * 100 : null;
    const hit = full.filter(d => Math.abs(d.kcal / A.goalFor(state.db.goals, d.date).kcal - 1) <= 0.1).length;
    const lifting = full.filter(d => byDate[d.date] && byDate[d.date].volume > 0);
    // variação de peso × balanço estimado médio entre avaliações seguidas
    const body = state.db.body.filter(inP), pairs = [];
    for (let i = 1; i < body.length; i++) {
      const a = body[i - 1], b = body[i], n = A.daysBetween(a.date, b.date) - 1;
      const days = full.filter(d => d.date > a.date && d.date <= b.date);
      if (n < 5 || days.length < 5) continue;
      const bal = A.sum(days, d => d.kcal - E.tdee(a.weight, p.height, p, byDate[d.date] ? byDate[d.date].netKcal : 0).total) / days.length;
      pairs.push([bal, (b.weight - a.weight) / n * 7, 'até ' + A.dmy(b.date)]);
    }
    const plots = [['Proteína (g)', 'Volume de musculação (kg)', lifting.map(d => [d.prot, byDate[d.date].volume, A.dmy(d.date)]), 14, 'dias'],
      ['Consumo (kcal)', 'Volume de musculação (kg)', lifting.map(d => [d.kcal, byDate[d.date].volume, A.dmy(d.date)]), 14, 'dias'],
      ['Balanço médio (kcal/dia)', 'Variação de peso (kg/semana)', pairs, 6, 'intervalos']];
    el.innerHTML = `<div class="scroll"><table>
      <tr><td>Dias de maior gasto com exercício</td><td>${top(act, 'total')}</td></tr><tr><td>Dias de maior consumo</td><td>${top(full, 'kcal')}</td></tr>
      <tr><td>Meta calórica atingida (±10%)</td><td>${full.length ? `${hit} de ${full.length} dias completos (${br(hit / full.length * 100)}%)` : 'sem dias completos'}</td></tr>
      <tr><td>Dias ativos</td><td>${freqActive == null ? 'sem atividades' : `${act.length} dia(s) · ${br(freqActive)}% dos dias desde o primeiro registro`}</td></tr></table></div>
      <p class="hint">${logged.length} dia(s) com alimentação, ${full.length} completo(s) (todas as refeições esperadas). Só os completos entram. Associação não prova causa; peso varia com água e horário.</p>
      <div class="grid2">${plots.map((q, i) => `<div><h3>${q[0]} × ${q[1]}</h3><div data-plot="${i}"></div><p class="hint" data-note="${i}"></p></div>`).join('')}</div>`;
    plots.forEach(([x, y, data, min, unit], i) => {
      const r = data.length >= min ? E.pearson(data) : null;
      if (data.length >= 3) Charts.scatter($(`[data-plot="${i}"]`), data, x, y);
      $(`[data-note="${i}"]`).textContent = data.length < min ? `Dados insuficientes: ${data.length} de ${min} ${unit} necessários para calcular a correlação.` : r == null ? 'Sem variação suficiente para calcular.' : `r de Pearson = ${br(r, 2)} com n = ${data.length} ${unit} (${Math.abs(r) < 0.3 ? 'relação fraca ou inexistente' : Math.abs(r) < 0.6 ? 'relação moderada' : 'relação forte'} nestes dados).`;
    });
  }

  /* ---------- ligação com as páginas ---------- */
  function renderSub() {
    $$('[data-sub]').forEach(b => b.classList.toggle('on', b.dataset.sub === sub));
    ['musc', 'cardio', 'resumo'].forEach(s => { $('#t-sub-' + s).hidden = s !== sub; });
  }
  const training = App.renderers.treino, food = App.renderers.comida;
  App.renderers.treino = () => {
    renderSub();
    if (sub === 'musc') { training(); renderSessions(); } else if (sub === 'cardio') { renderCardio(); preview(); } else renderSummary();
  };
  App.renderers.comida = () => { food(); renderFood(); renderCorr(); };

  App.initEnergy = () => {
    $$('[data-sub]').forEach(b => b.onclick = () => { sub = b.dataset.sub; App.render(); });
    const f = form(); f.date.value = today(); f.onsubmit = submit; f.oninput = preview; f.onchange = preview;
    $('#c-cancel').onclick = reset;
    ['#c-group', '#c-fmode', '#c-fday', '#c-fmonth', '#c-fyear'].forEach(s => $(s).onchange = renderCardio);
    $('#c-csv').onclick = csv;
    $('#c-table').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const r = state.db.cardio.find(x => x.id === b.dataset.id);
      if (b.dataset.act === 'del') remove('cardio', r.id, `${E.TYPES[r.type]} de ${A.dmy(r.date)}`); else toForm(r);
    };
    $('#t-sessions').onclick = e => { const b = e.target.closest('[data-ses]'); if (b) sessionDialog(b.dataset.ses); };
    $('#p-form').onsubmit = saveParams;
    $('#f-corrbox').ontoggle = renderCorr;
    preview();
  };
})();
