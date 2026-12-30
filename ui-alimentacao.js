/* ui-alimentacao.js — página de alimentação */
(function () {
  'use strict';
  const { $, esc, today, state, toast, num, save, remove, formDialog, setting } = App;
  let editing = null;
  const form = () => $('#f-form');
  const foodById = id => state.db.foods.find(f => f.id === id);
  const foodByName = n => state.db.foods.find(f => f.name.toLowerCase() === n.trim().toLowerCase());
  const nowTime = () => new Date().toTimeString().slice(0, 5);
  const day = () => $('#f-day').value || today();
  const fmt = (v, d = 1) => (v == null ? '?' : A.br(v, d));
  const NAMES = { kcal: ['Calorias', 'kcal'], prot: ['Proteínas', 'g'], carb: ['Carboidratos', 'g'], fat: ['Gorduras', 'g'], fib: ['Fibras', 'g'] };
  const mealByHour = t => (t < '06:30' ? 'Pré-treino' : t < '09:30' ? 'Café da manhã' : t < '10:30' ? 'Lanche da manhã' : t < '14:00' ? 'Almoço' : t < '18:00' ? 'Lanche da tarde' : t < '22:00' ? 'Jantar' : 'Ceia');

  function units() {
    const f = form(), food = foodByName(f.food.value), keep = f.unit.value;
    const list = !food ? ['g'] : food.unit === 'un' ? ['un'] : food.unitG ? [food.unit, 'un'] : [food.unit];
    f.unit.innerHTML = list.map(u => `<option value="${u}">${u === 'un' ? `unidade${food.unit !== 'un' ? ` (${A.br(food.unitG)} ${food.unit})` : ''}` : u}</option>`).join('');
    if (list.includes(keep)) f.unit.value = keep;
    preview();
  }
  function preview() {
    const f = form(), food = foodByName(f.food.value), q = num(f.qty.value);
    if (!food) { $('#f-preview').textContent = 'Escolha um alimento da biblioteca (ou cadastre um novo abaixo).'; return; }
    if (!(q > 0)) { $('#f-preview').textContent = `${food.prep}. Fonte: ${food.source}.`; return; }
    const n = A.nutrients(food, q, f.unit.value);
    $('#f-preview').textContent = `${fmt(n.kcal, 0)} kcal · P ${fmt(n.prot)} g · C ${fmt(n.carb)} g · G ${fmt(n.fat)} g · Fibra ${fmt(n.fib)} g — ${food.prep}${food.estimate ? ' (estimativa)' : ''}`;
  }
  function reset(keep) {
    const f = form(), d = f.date.value, m = f.meal.value, t = f.time.value;
    f.reset(); editing = null; $('#f-cancel').hidden = true;
    f.date.value = keep && d ? d : day(); f.time.value = keep && t ? t : nowTime(); f.meal.value = keep && m ? m : mealByHour(f.time.value); units();
  }
  const signature = r => [r.date, r.meal, r.foodId, r.qty, r.unit].join('|');
  const record = (food, base) => ({ ...base, foodId: food.id, name: food.name, n: A.nutrients(food, base.qty, base.unit) });

  async function submit(ev) {
    ev.preventDefault();
    const f = form(), food = foodByName(f.food.value), qty = num(f.qty.value);
    if (!food) return toast('Alimento não cadastrado. Cadastre-o na biblioteca de alimentos.', true);
    if (!(qty > 0 && qty <= 5000)) return toast('Quantidade inválida.', true);
    if (f.date.value > today() && !confirm('A data está no futuro. Salvar mesmo assim?')) return;
    const rec = record(food, { _v: editing ? editing._v : undefined, id: editing ? editing.id : DB.uid(), created: editing ? editing.created : Date.now(), date: f.date.value, time: f.time.value, meal: f.meal.value, qty, unit: f.unit.value, notes: f.notes.value.trim() });
    // editar só horário/observação não recalcula com valores de biblioteca mais novos
    if (editing && editing.foodId === food.id && editing.qty === qty && editing.unit === rec.unit) rec.n = editing.n;
    if (!editing && state.db.meals.some(r => signature(r) === signature(rec)) && !confirm('Esse alimento, nessa quantidade, já está nesta refeição. Salvar outro?')) return;
    $('#f-day').value = rec.date;
    if (await save('meals', rec, editing ? 'Registro atualizado.' : 'Alimento salvo.')) { reset(true); f.food.focus(); }
  }
  function toForm(r, asCopy) {
    const f = form();
    editing = asCopy ? null : r; $('#f-cancel').hidden = asCopy;
    f.date.value = asCopy ? day() : r.date; f.time.value = r.time; f.meal.value = r.meal;
    f.food.value = (foodById(r.foodId) || r).name; units();
    f.qty.value = String(r.qty).replace('.', ','); f.unit.value = r.unit; f.notes.value = r.notes || ''; preview();
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  async function useShortcut(s) {
    const d = form().date.value || day();
    const items = s.items.filter(i => foodById(i.foodId));
    if (!items.length) return toast('Os alimentos deste atalho não existem mais.', true);
    const dup = state.db.meals.some(r => r.date === d && r.meal === s.meal);
    if (!confirm(`Registrar "${s.name}" em ${A.dmy(d)}?\n\n${items.map(i => `• ${foodById(i.foodId).name}: ${i.qty} ${i.unit}`).join('\n')}${items.length < s.items.length ? '\n(há itens excluídos da biblioteca)' : ''}${dup ? '\n\nATENÇÃO: já existe registro nessa refeição.' : ''}`)) return;
    const recs = items.map((i, k) => record(foodById(i.foodId), { id: DB.uid(), created: Date.now() + k, date: d, time: s.time, meal: s.meal, qty: i.qty, unit: i.unit, notes: '' }));
    try { await DB.writeAll({ meals: recs, settings: [{ key: 'updatedAt', value: new Date().toISOString() }] }, false); $('#f-day').value = d; await App.reload(); App.render(); toast(`${recs.length} item(ns) registrados. Ajuste se comeu diferente.`); }
    catch (e) { toast('Não foi possível salvar: ' + e.message, true); }
  }

  function foodDialog(food) {
    const v = k => (food && food[k] != null ? String(food[k]).replace('.', ',') : '');
    formDialog(food ? 'Editar alimento' : 'Novo alimento', [
      { name: 'name', label: 'Nome', value: food && food.name, required: true, wide: true },
      { name: 'prep', label: 'Forma de preparo (cru, cozido...)', value: food && food.prep, required: true },
      { name: 'unit', label: 'Unidade', value: food ? food.unit : 'g', options: [['g', 'gramas'], ['ml', 'mililitros'], ['un', 'unidade']] },
      { name: 'ref', label: 'Quantidade de referência', value: food ? v('ref') : '100', required: true },
      { name: 'unitG', label: 'Peso de 1 unidade (opcional)', value: v('unitG') },
      ...A.KEYS.map(k => ({ name: k, label: `${NAMES[k][0]} (${NAMES[k][1]})`, value: v(k) })),
      { name: 'source', label: 'Fonte (TACO, TBCA, rótulo...)', value: food && food.source, required: true },
      { name: 'estimate', label: 'É estimativa?', value: food ? food.estimate : false, options: [[false, 'Não'], [true, 'Sim']] }
    ], async x => {
      const other = foodByName(x.name);
      if (other && (!food || other.id !== food.id)) throw new Error('Já existe um alimento com esse nome.');
      const out = { _v: food ? food._v : undefined, id: food ? food.id : DB.uid(), name: x.name.trim(), prep: x.prep, unit: x.unit, source: x.source, estimate: x.estimate === 'true' };
      for (const k of ['ref', 'unitG', ...A.KEYS]) {
        const n = x[k].trim() === '' ? null : num(x[k]);
        if (Number.isNaN(n)) throw new Error('Número inválido em ' + k);
        out[k] = n;
      }
      if (!(out.ref > 0)) throw new Error('A referência deve ser maior que zero.');
      await save('foods', out, 'Alimento salvo. Registros antigos não mudam.');
    }, 'Valores para a quantidade de referência. Deixe em branco o que não souber: o sistema marcará como incompleto. Cadastre cru e cozido separadamente.');
  }

  const status = (value, goal, key) => {
    const p = value / goal * 100;
    if (key === 'fib') return p >= 90 ? 'na referência ou acima' : 'abaixo da referência';
    if (key === 'prot') return p >= 90 ? (p > 120 ? 'acima da meta' : 'próxima da meta') : p >= 70 ? 'abaixo da meta' : 'muito abaixo da meta';
    return p >= 90 && p <= 110 ? 'próximo da meta' : p < 90 ? (p < 75 ? 'muito abaixo' : 'abaixo') : p > 125 ? 'muito acima' : 'acima';
  };

  function analysis(list, t, g) {
    const d = day(), expected = setting('expectedMeals');
    if (!list.length) return `<p class="empty">Nenhum alimento registrado em ${A.dmy(d)}. Isso não significa consumo zero: apenas não há dados.</p>`;
    const meals = SEED.MEALS.filter(m => list.some(r => r.meal === m));
    const missing = expected.filter(m => !meals.includes(m));
    const per = meals.map(m => ({ m, ...A.totals(list.filter(r => r.meal === m)) }));
    const partial = missing.length > 0 || t.incomplete > 0 || d === today();
    const alerts = [];
    if (missing.length) alerts.push(`Refeições sem registro: ${missing.join(', ')}. O dia não pode ser considerado completo.`);
    if (t.incomplete) alerts.push(`${t.incomplete} item(ns) com dados nutricionais incompletos: os totais estão subestimados.`);
    if (t.prot < g.prot * 0.7) alerts.push('Proteína registrada muito abaixo da meta.');
    if (t.fib < g.fib) alerts.push('Fibra registrada abaixo da referência configurada.');
    if (t.kcal < g.kcal * 0.75) alerts.push('Calorias registradas muito abaixo da meta.');
    if (t.kcal > g.kcal * 1.25) alerts.push('Calorias registradas muito acima da meta.');
    const text = [];
    const main = per.filter(x => x.prot >= 25).length;
    text.push(`Proteína: ${A.br(t.prot)} g (${A.br(t.prot / g.prot * 100)}% da meta), com ${main} refeição(ões) de pelo menos 25 g entre ${per.length} registradas.`);
    const top = per.slice().sort((a, b) => b.prot - a.prot)[0];
    if (t.prot > 0 && top.prot / t.prot > 0.45 && per.length > 2) text.push(`Distribuição proteica concentrada: ${top.m} reúne ${A.br(top.prot / t.prot * 100)}% do total.`);
    text.push(`Carboidratos: ${A.br(t.carb)} g (meta ${g.carb}). Gorduras: ${A.br(t.fat)} g (meta ${g.fat}). Fibras: ${A.br(t.fib, 1)} g (referência ${g.fib}).`);
    const big = per.slice().sort((a, b) => b.kcal - a.kcal)[0];
    text.push(`Maior refeição: ${big.m}, com ${A.br(big.kcal)} kcal (${A.br(big.kcal / t.kcal * 100)}% do dia).`);
    const trained = state.db.workouts.filter(r => r.date === d);
    if (trained.length) text.push(`Há treino ${A.uniq(trained.map(r => r.workout)).join(', ')} registrado neste dia.`);
    const kc = t.kcal / g.kcal;
    const concl = partial
      ? `Parcial: até agora há ${A.br(t.kcal)} kcal e ${A.br(t.prot)} g de proteína registrados${missing.length ? `; faltam registros de ${missing.join(', ')}` : ''}. A conclusão sobre o dia depende de todos os registros.`
      : `A ingestão energética ficou ${kc < 0.9 ? 'abaixo' : kc > 1.1 ? 'acima' : 'próxima'} da meta estabelecida. A proteína atingiu ${A.br(t.prot / g.prot * 100)}% do objetivo e a fibra ficou ${t.fib < g.fib ? 'abaixo da' : 'dentro da ou acima da'} referência. Um dia isolado não define tendência: observe a média semanal.`;
    return `<p class="hint">Análise automática baseada nos registros de ${A.dmy(d)}. Metas vigentes desde ${A.dmy(g.effective)}.</p>
    <h3>A e B. Resumo e comparação com as metas</h3><div class="scroll"><table><tr><th>Indicador</th><th class="num">Meta</th><th class="num">Consumo</th><th class="num">Diferença</th><th class="num">%</th><th>Situação</th></tr>${A.KEYS.map(k => `<tr><td>${NAMES[k][0]}</td><td class="num">${A.br(g[k])} ${NAMES[k][1]}</td><td class="num">${A.br(t[k], 1)}</td><td class="num">${t[k] > g[k] ? '+' : ''}${A.br(t[k] - g[k], 1)}</td><td class="num">${A.br(t[k] / g[k] * 100, 1)}%</td><td>${status(t[k], g[k], k)}${partial ? ' (parcial)' : ''}</td></tr>`).join('')}</table></div>
    <h3>D. Interpretação (regras)</h3><ul>${text.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    ${alerts.length ? `<h3>E. Alertas</h3>${alerts.map(x => `<div class="alert">⚠️ ${esc(x)}</div>`).join('')}` : ''}
    <h3>F. Conclusão do dia</h3><p>${esc(concl)}</p>`;
  }

  function render() {
    const d = day(), all = state.db.meals, list = all.filter(r => r.date === d), t = A.totals(list), g = A.goalFor(state.db.goals, d);
    const activity = A.activitySummary(d, state.db.workouts, state.db.cardio || [], g.weight), activityCard = (title, value, sub) => `<div class="card"><span>${title}</span><b>${value}</b><small>${sub || ''}</small></div>`;
    $('#f-activity-cards').innerHTML = [activityCard('Gasto musculação', A.br(activity.strengthKcal) + ' kcal'), activityCard('Gasto cardio', A.br(activity.cardioKcal) + ' kcal'), activityCard('Gasto físico registrado', A.br(activity.totalKcal) + ' kcal', `${activity.sessions} sessão(ões) · ${A.br(activity.durationMin, 1)} min`), activityCard('Saldo alimentar', A.br(t.kcal - g.kcal) + ' kcal', 'consumo − meta'), activityCard('Após exercícios registrados', A.br(t.kcal - activity.totalKcal) + ' kcal', 'não é déficit energético total')].join('');
    $('#f-daytitle').textContent = d === today() ? 'Hoje' : A.dmy(d);
    $('#f-cards').innerHTML = A.KEYS.map(k => {
      const p = list.length ? t[k] / g[k] * 100 : 0, diff = g[k] - t[k];
      const cls = k === 'prot' || k === 'fib' ? (p >= 90 ? 'good' : '') : (p > 110 ? 'warn' : p >= 90 ? 'good' : '');
      return `<div class="card"><span>${NAMES[k][0]}</span><b>${list.length ? A.br(t[k], k === 'kcal' ? 0 : 1) : '—'} ${NAMES[k][1]}</b><div class="progress"><i class="${cls}" style="width:${Math.min(100, p)}%"></i></div><small>meta ${A.br(g[k])} · ${list.length ? `${diff >= 0 ? 'diferença' : 'acima em'} ${A.br(Math.abs(diff))} ${NAMES[k][1]}` : 'sem registros'}</small></div>`;
    }).join('') + [['% da meta calórica', 'kcal'], ['% da meta proteica', 'prot']].map(([n, k]) => `<div class="card"><span>${n}</span><b>${list.length ? A.br(t[k] / g[k] * 100, 1) + '%' : '—'}</b></div>`).join('');

    const row = r => `<tr><td>${esc(r.time)}</td><td>${esc(r.meal)}</td><td>${esc(r.name)}${r.notes ? `<br><small>${esc(r.notes)}</small>` : ''}</td><td class="num">${A.br(r.qty, 2)} ${r.unit}</td>${A.KEYS.map(k => `<td class="num">${fmt(r.n[k], k === 'kcal' ? 0 : 1)}</td>`).join('')}<td class="num"><button class="small" data-act="edit" data-id="${esc(r.id)}">Editar</button> <button class="small" data-act="dup" data-id="${esc(r.id)}">Duplicar</button> <button class="small danger" data-act="del" data-id="${esc(r.id)}">Excluir</button></td></tr>`;
    const totalRow = (label, x, cls) => `<tr class="${cls}"><td colspan="4">${label}</td>${A.KEYS.map(k => `<td class="num">${A.br(x[k], k === 'kcal' ? 0 : 1)}</td>`).join('')}<td></td></tr>`;
    const meals = SEED.MEALS.filter(m => list.some(r => r.meal === m));
    $('#f-table').innerHTML = list.length ? '<tr><th>Horário</th><th>Refeição</th><th>Alimento</th><th class="num">Quantidade</th><th class="num">kcal</th><th class="num">Prot.</th><th class="num">Carb.</th><th class="num">Gord.</th><th class="num">Fibra</th><th>Ações</th></tr>' + meals.map(m => { const l = list.filter(r => r.meal === m); return `<tr class="group"><td colspan="10">${esc(m)}</td></tr>` + l.map(row).join('') + totalRow('Subtotal ' + esc(m), A.totals(l), 'sub'); }).join('') + totalRow('TOTAL DO DIA', t, 'total') : '<tr><td class="empty">Nada registrado neste dia.</td></tr>';
    const sm = $('#f-savemeal'), keepM = sm.value;
    sm.innerHTML = meals.map(m => `<option>${esc(m)}</option>`).join(''); if (meals.includes(keepM)) sm.value = keepM;
    sm.hidden = $('#f-saveshort').hidden = !meals.length;

    const p = App.range('f'), expected = setting('expectedMeals'), metric = $('#f-metric').value;
    const sum = A.nutritionSummary(all, state.db.goals, p, expected);
    const weekly = A.daysBetween(p.from, p.to) > 62;
    let data = sum.days.map(x => ({ label: A.dm(x.date), value: x[metric] }));
    if (weekly) {
      const w = {}; sum.days.forEach(x => (w[A.weekStart(x.date)] = w[A.weekStart(x.date)] || []).push(x[metric]));
      data = Object.keys(w).sort().map(k => ({ label: A.dm(k), value: A.sum(w[k], v => v) / w[k].length }));
    }
    Charts.series($('#f-chart'), data, { unit: NAMES[metric][1], goal: A.goalFor(state.db.goals, today())[metric] });
    const avgOf = name => A.nutritionSummary(all, state.db.goals, A.preset(name, today()), expected);
    const wk = avgOf('semana'), mo = avgOf('mes');
    $('#f-adherence').innerHTML = `<p>${sum.logged} dia(s) com registro de ${A.daysBetween(p.from, p.to)} no período; ${sum.complete} com todas as refeições esperadas.</p>
      <p>Aderência (só dias completos): calorias dentro de ±10% em <b>${sum.complete ? `${sum.kcalOk}/${sum.complete}` : '—'}</b>; proteína ≥ 90% em <b>${sum.complete ? `${sum.protOk}/${sum.complete}` : '—'}</b>.</p>
      <div class="scroll"><table><tr><th>Média por dia registrado</th><th class="num">Período</th><th class="num">Semana atual</th><th class="num">Mês atual</th></tr>${A.KEYS.map(k => `<tr><td>${NAMES[k][0]} (${NAMES[k][1]})</td><td class="num">${A.br(sum.avg[k], 1)}</td><td class="num">${A.br(wk.avg[k], 1)}</td><td class="num">${A.br(mo.avg[k], 1)}</td></tr>`).join('')}</table></div>
      ${sum.complete < 3 ? '<p class="hint">Menos de 3 dias completos: cedo para falar em tendência.</p>' : ''}`;

    App.history($('#f-history'), 'f', all, [['Dias registrados', 'logged'], ['kcal/dia', 'kcal'], ['Proteína/dia', 'prot'], ['Carbo/dia', 'carb'], ['Gordura/dia', 'fat'], ['Fibra/dia', 'fib']], l => {
      const days = A.byDay(l), o = { logged: days.length };
      A.KEYS.forEach(k => { o[k] = days.length ? A.sum(days, x => x[k]) / days.length : null; });
      return o;
    });

    $('#food-list').innerHTML = state.db.foods.slice().sort((a, b) => a.name.localeCompare(b.name)).map(f => `<option value="${esc(f.name)}">`).join('');
    $('#food-table').innerHTML = '<tr><th>Alimento (preparo)</th><th class="num">Ref.</th><th class="num">kcal</th><th class="num">P</th><th class="num">C</th><th class="num">G</th><th class="num">Fibra</th><th>Fonte</th><th>Ações</th></tr>' + state.db.foods.slice().sort((a, b) => a.name.localeCompare(b.name)).map(f => `<tr><td>${esc(f.name)}<br><small>${esc(f.prep)}</small></td><td class="num">${A.br(f.ref)} ${esc(f.unit)}</td>${A.KEYS.map(k => `<td class="num">${fmt(f[k])}</td>`).join('')}<td><small>${esc(f.source)}</small></td><td class="num"><button class="small" data-food="edit" data-id="${esc(f.id)}">Editar</button> <button class="small danger" data-food="del" data-id="${esc(f.id)}">Excluir</button></td></tr>`).join('');
    const shorts = state.db.shortcuts.slice().sort((a, b) => a.time.localeCompare(b.time));
    $('#f-short').innerHTML = shorts.map(s => `<button type="button" data-short="${esc(s.id)}">${esc(s.name)}</button> `).join('');
    $('#short-list').innerHTML = shorts.map(s => `<p>${esc(s.name)}: <small>${s.items.map(i => esc(`${(foodById(i.foodId) || { name: '(excluído)' }).name} ${i.qty}${i.unit}`)).join(', ')}</small> <button class="small danger" data-delshort="${esc(s.id)}">Excluir</button></p>`).join('');

    $('#f-analysis').innerHTML = analysis(list, t, g);
    Charts.share($('#f-macro'), list.length ? [{ label: 'Proteínas', value: t.prot * 4 }, { label: 'Carboidratos', value: t.carb * 4 }, { label: 'Gorduras', value: t.fat * 9 }] : []);
    Charts.hbars($('#f-meals'), meals.map(m => ({ label: m, value: A.totals(list.filter(r => r.meal === m)).kcal })), { unit: 'kcal' });
  }

  App.initFood = () => {
    const f = form();
    f.meal.innerHTML = SEED.MEALS.map(m => `<option>${m}</option>`).join('');
    $('#f-day').value = today(); reset(false);
    f.food.oninput = units; f.qty.oninput = preview; f.unit.onchange = preview; f.onsubmit = submit;
    f.date.onchange = () => { if (f.date.value) { $('#f-day').value = f.date.value; App.render(); } };
    $('#f-day').onchange = () => { f.date.value = day(); App.render(); };
    $('#f-metric').onchange = App.render;
    $('#f-cancel').onclick = () => reset(false);
    $('#food-new').onclick = () => foodDialog();
    $('#f-short').onclick = e => { const b = e.target.closest('[data-short]'); if (b) useShortcut(state.db.shortcuts.find(s => s.id === b.dataset.short)); };
    $('#short-list').onclick = e => { const b = e.target.closest('[data-delshort]'); if (b) remove('shortcuts', b.dataset.delshort, 'esta refeição pronta'); };
    $('#f-saveshort').onclick = () => {
      const meal = $('#f-savemeal').value, items = state.db.meals.filter(r => r.date === day() && r.meal === meal);
      const name = prompt('Nome da refeição pronta:', meal);
      if (name && name.trim()) save('shortcuts', { id: DB.uid(), name: name.trim(), meal, time: items[0].time, items: items.map(r => ({ foodId: r.foodId, qty: r.qty, unit: r.unit })) }, 'Refeição pronta salva.');
    };
    $('#f-table').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const r = state.db.meals.find(x => x.id === b.dataset.id);
      if (b.dataset.act === 'del') remove('meals', r.id, `${r.name} (${r.meal}, ${A.dmy(r.date)})`); else toForm(r, b.dataset.act === 'dup');
    };
    $('#food-table').onclick = e => {
      const b = e.target.closest('[data-food]'); if (!b) return;
      const x = foodById(b.dataset.id);
      if (b.dataset.food === 'del') remove('foods', x.id, `o alimento "${x.name}" da biblioteca (o histórico é mantido)`); else foodDialog(x);
    };
  };
  App.renderers.comida = render;

  App.importFood = async text => {
    const { head, rows } = Export.parseCSV(text);
    if (!['data', 'refeicao', 'alimento', 'quantidade'].every(h => head.includes(h))) throw new Error('CSV sem as colunas data, refeicao, alimento e quantidade.');
    const seen = new Set(state.db.meals.map(signature)), add = [], errors = [];
    const dec = s => (s === '' || s == null ? null : num(s));
    rows.forEach((row, i) => {
      const food = foodByName(row.alimento), qty = num(row.quantidade), unit = row.unidade || (food ? food.unit : 'g');
      if (!Export.isDate(row.data) || !(qty > 0) || !row.refeicao || !['g', 'ml', 'un'].includes(unit)) return errors.push(`linha ${i + 2}: data, refeição, unidade ou quantidade inválida`);
      // valores do arquivo têm prioridade (preservam o histórico); senão, calcula pela biblioteca
      const fromFile = { kcal: dec(row.kcal), prot: dec(row.proteina_g), carb: dec(row.carboidrato_g), fat: dec(row.gordura_g), fib: dec(row.fibra_g) };
      const has = Object.values(fromFile).some(v => v != null);
      if (!food && !has) return errors.push(`linha ${i + 2}: alimento não cadastrado`);
      if (Object.values(fromFile).some(Number.isNaN)) return errors.push(`linha ${i + 2}: número inválido`);
      const rec = { id: DB.uid(), created: Date.now() + i, date: row.data, time: /^\d\d:\d\d$/.test(row.horario) ? row.horario : '12:00', meal: row.refeicao, foodId: food ? food.id : 'import', name: food ? food.name : row.alimento, qty, unit, n: has ? fromFile : A.nutrients(food, qty, unit), notes: row.observacoes || '' };
      if (!SEED.MEALS.includes(rec.meal)) return errors.push(`linha ${i + 2}: refeição desconhecida`);
      if (!seen.has(signature(rec))) { seen.add(signature(rec)); add.push(rec); }
    });
    if (errors.length) throw new Error('Nada foi importado. ' + errors.slice(0, 3).join('; '));
    if (!confirm(`Importar ${add.length} registros novos (${rows.length - add.length} duplicados ignorados)?`)) return;
    await DB.writeAll({ meals: add }, false); await App.reload(); App.render(); toast('Importação concluída.');
  };
})();
