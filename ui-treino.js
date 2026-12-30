/* ui-treino.js — página de treinamento */
(function () {
  'use strict';
  const { $, esc, today, state, toast, num, save, remove, formDialog } = App;
  let editing = null;
  const form = () => $('#t-form');
  const exById = id => state.db.exercises.find(e => e.id === id);
  const exByName = n => state.db.exercises.find(e => e.name.toLowerCase() === n.trim().toLowerCase());
  const loadLabel = e => e.measure === 'seg' ? 'Repetições = segundos.' : `Carga ${e.implements === 2 ? 'de CADA halter (volume ×2)' : 'total do implemento (barra + anilhas, ou o halter usado)'}${e.unilateral ? '; repetições por lado (volume ×2)' : ''}.`;
  const lastOf = id => state.db.workouts.filter(r => r.exerciseId === id).pop();
  const loadsText = r => (A.uniq(r.loads).length === 1 ? A.br(r.loads[0], 2) : r.loads.map(x => A.br(x, 2)).join('/'));

  function fillLists() {
    const f = form(), g = f.group.value;
    $('#ex-list').innerHTML = state.db.exercises.filter(e => !g || e.group === g).sort((a, b) => a.name.localeCompare(b.name)).map(e => `<option value="${esc(e.name)}">${esc(e.group)}</option>`).join('');
  }
  function hint() {
    const e = exByName(form().exercise.value);
    if (!e) { $('#t-hint').textContent = 'Carga em kg. Use "/" para séries diferentes (12/10/10/8).'; return; }
    const last = lastOf(e.id);
    $('#t-hint').textContent = loadLabel(e) + (last ? ` Última vez (${A.dmy(last.date)}): ${loadsText(last)} kg × ${last.reps.join('/')}.` : '') + (e.notes ? ' ' + e.notes : '');
    form().group.value = e.group;
  }
  function reset(keep) {
    const f = form(), d = f.date.value || today(), w = f.workout.value;
    f.reset(); editing = null; $('#t-cancel').hidden = true;
    f.date.value = keep ? d : today(); if (keep) f.workout.value = w;
    fillLists(); hint();
  }
  // "12/10/8" + séries → listas validadas
  function parseSets(loadText, repsText, setsText) {
    const split = s => String(s).split(/[\/;\s]+/).filter(Boolean).map(num);
    let reps = split(repsText), loads = split(loadText);
    const n = setsText ? Number(setsText) : Math.max(reps.length, loads.length);
    if (reps.length === 1) reps = Array(n).fill(reps[0]);
    if (loads.length === 1) loads = Array(n).fill(loads[0]);
    if (!reps.length || reps.some(x => !Number.isInteger(x) || x < 1 || x > 600)) throw new Error('Repetições inválidas.');
    if (!loads.length || loads.some(x => !(x >= 0 && x <= 500))) throw new Error('Carga inválida (0 a 500 kg).');
    if (reps.length !== n || loads.length !== n || n > 30) throw new Error(`Informe ${n} valores, um por série, ou um único valor.`);
    return { reps, loads };
  }
  const signature = r => [r.date, r.workout, r.exerciseId, r.loads.join(), r.reps.join()].join('|');
  function build(e, base) {
    return Object.assign({ exerciseId: e.id, name: e.name, group: e.group, mult: A.multiplier(e), unilateral: e.unilateral, measure: e.measure }, base);
  }

  let cardioEditing = null;
  const cardioForm = () => $('#c-form');
  const profileWeight = day => Number(A.goalFor(state.db.goals, day).weight) || 0;
  const cnum = v => { const n = num(v); return Number.isFinite(n) ? n : null; };
  function cardioValues(f) {
    const distanceKm = cnum(f.distanceKm.value), manual = cnum(f.caloriesManual.value);
    if (!(distanceKm > 0)) throw new Error('Distância deve ser maior que zero.');
    let pace = f.paceMinKm.value.trim(), duration = cnum(f.durationMin.value);
    if (pace && !A.paceToMin(pace)) throw new Error('Ritmo inválido. Use mm:ss, por exemplo 05:30.');
    if (!(duration > 0) && pace) duration = A.cardioDuration(distanceKm, pace);
    if (!(duration > 0)) throw new Error('Informe duração ou um ritmo válido.');
    const speedKmh = distanceKm / (duration / 60), met = A.cardioMET(f.modality.value, speedKmh, f.intensity.value);
    const estimated = A.kcalMin(met, profileWeight(f.date.value)) * duration;
    return { date: f.date.value, modality: f.modality.value, distanceKm, paceMinKm: pace || A.minToPace(duration / distanceKm), durationMin: duration, speedKmh, routeType: f.routeType.value, intensity: f.intensity.value, caloriesManual: manual, caloriesEstimated: estimated, caloriesUsed: manual != null ? manual : estimated, calorieSource: f.calorieSource.value.trim(), energyMethod: `Compendium 2024 · MET ${met} · fórmula MET × 3,5 × peso ÷ 200 × duração`, energyConfidence: manual != null ? 'informada' : 'moderada', weightUsed: profileWeight(f.date.value), notes: f.notes.value.trim() };
  }
  function previewCardio() { const f = cardioForm(); try { const v = cardioValues(f); $('#c-preview').textContent = `${A.br(v.durationMin, 1)} min · ${A.br(v.speedKmh, 1)} km/h · estimativa ${A.br(v.caloriesEstimated)} kcal${v.caloriesManual != null ? ` · consolidado manual: ${A.br(v.caloriesManual)} kcal` : ''}.`; } catch (_) { $('#c-preview').textContent = 'Informe distância e ritmo (ou duração) para calcular duração, velocidade e estimativa MET.'; } }
  function resetCardio() { const f = cardioForm(); cardioEditing = null; f.reset(); f.date.value = today(); $('#c-cancel').hidden = true; previewCardio(); }
  async function submitCardio(ev) { ev.preventDefault(); try { const f = cardioForm(), rec = cardioValues(f); Object.assign(rec, { id: cardioEditing ? cardioEditing.id : DB.uid(), _v: cardioEditing?._v, created: cardioEditing?.created || Date.now() }); await save('cardio', rec, cardioEditing ? 'Cardio atualizado.' : 'Cardio salvo.'); resetCardio(); } catch (e) { toast(e.message, true); } }

  async function submit(ev) {
    ev.preventDefault();
    const f = form();
    try {
      let e = exByName(f.exercise.value);
      if (!e) {
        const name = f.exercise.value.trim();
        if (!name || !f.group.value) throw new Error('Para criar um exercício novo, escolha antes o grupo muscular.');
        if (!confirm(`Criar o exercício "${name}" em ${f.group.value}? Confira depois implementos/unilateral na biblioteca.`)) return;
        e = { id: DB.uid(), name, group: f.group.value, secondary: '', type: '', equipment: '', implements: 1, unilateral: false, measure: 'reps', notes: '' };
        await DB.put('exercises', e);
      }
      const { reps, loads } = parseSets(f.load.value, f.reps.value, f.sets.value);
      const rir = f.rir.value === '' ? null : num(f.rir.value);
      if (rir !== null && !(rir >= 0 && rir <= 10)) throw new Error('RIR deve ficar entre 0 e 10.');
      if (f.date.value > today() && !confirm('A data está no futuro. Salvar mesmo assim?')) return;
      const energy = A.strengthEnergy({ name: e.name, reps, durationMin: cnum(f.durationMin.value), restSec: cnum(f.restSec.value), intensity: f.intensity.value }, profileWeight(f.date.value));
      let rec = build(e, { _v: editing ? editing._v : undefined, id: editing ? editing.id : DB.uid(), created: editing ? editing.created : Date.now(), date: f.date.value, workout: f.workout.value, loads, reps, rir, durationMin: cnum(f.durationMin.value) || energy.durationMin, restSec: cnum(f.restSec.value), intensity: f.intensity.value, caloriesEstimated: energy.kcal, energyMethod: energy.method, energyConfidence: energy.confidence, weightUsed: profileWeight(f.date.value), notes: f.notes.value.trim() });
      // editar sem trocar de exercício preserva a convenção de carga do registro original
      if (editing && editing.exerciseId === e.id) Object.assign(rec, { mult: editing.mult, unilateral: editing.unilateral, measure: editing.measure });
      if (!editing && state.db.workouts.some(r => signature(r) === signature(rec)) && !confirm('Já existe um registro idêntico nesta data. Salvar outro?')) return;
      if (await save('workouts', rec, editing ? 'Registro atualizado.' : 'Exercício salvo.')) { reset(true); f.exercise.focus(); }
    } catch (err) { toast(err.message, true); }
  }
  function toForm(r, asCopy) {
    const f = form();
    editing = asCopy ? null : r; $('#t-cancel').hidden = asCopy;
    f.date.value = asCopy ? today() : r.date; f.workout.value = r.workout; f.group.value = r.group; fillLists();
    f.exercise.value = (exById(r.exerciseId) || r).name;
    f.load.value = A.uniq(r.loads).length === 1 ? String(r.loads[0]).replace('.', ',') : r.loads.map(x => String(x).replace('.', ',')).join('/');
    f.sets.value = r.reps.length; f.reps.value = r.reps.join('/'); f.rir.value = r.rir ?? ''; f.durationMin.value = r.durationMin || ''; f.restSec.value = r.restSec ?? ''; f.intensity.value = r.intensity || 'moderado'; f.notes.value = r.notes || '';
    hint(); $('#t-formbox').scrollIntoView({ behavior: 'smooth' });
  }
  function showPlan(letter) {
    $('#t-planlist').innerHTML = SEED.plan[letter].map(([id, sets, reps, rir]) => { const e = exById(id); return e ? `<button type="button" data-id="${esc(id)}" data-sets="${sets}">${esc(e.name)} · ${sets}×${reps} · RIR ${rir}</button>` : ''; }).join('');
    $('#t-planlist').querySelectorAll('button').forEach(b => b.onclick = () => {
      const e = exById(b.dataset.id), f = form(), last = lastOf(e.id);
      reset(true); f.workout.value = letter; f.group.value = e.group; fillLists(); f.exercise.value = e.name; f.sets.value = b.dataset.sets;
      f.load.value = last ? String(last.loads[last.loads.length - 1]).replace('.', ',') : (e.equipment.startsWith('Peso corporal') ? '0' : '');
      hint(); (f.load.value ? f.reps : f.load).focus();
    });
  }

  function exerciseDialog(e) {
    formDialog(e ? 'Editar exercício' : 'Novo exercício', [
      { name: 'name', label: 'Nome', value: e && e.name, required: true, wide: true },
      { name: 'group', label: 'Grupo principal', value: e && e.group, options: SEED.GROUPS.map(g => [g, g]) },
      { name: 'secondary', label: 'Grupos secundários', value: e && e.secondary },
      { name: 'type', label: 'Tipo', value: e && e.type },
      { name: 'equipment', label: 'Equipamento', value: e && e.equipment },
      { name: 'implements', label: 'Carga informada', value: e ? e.implements : 1, options: [[1, 'Total (1 barra ou 1 halter)'], [2, 'Por halter (usa 2)']] },
      { name: 'unilateral', label: 'Unilateral?', value: e ? e.unilateral : false, options: [[false, 'Não'], [true, 'Sim (reps por lado)']] },
      { name: 'measure', label: 'Medida', value: e ? e.measure : 'reps', options: [['reps', 'Repetições'], ['seg', 'Segundos']] },
      { name: 'notes', label: 'Observações técnicas', value: e && e.notes, wide: true }
    ], async v => {
      const other = exByName(v.name);
      if (other && (!e || other.id !== e.id)) throw new Error('Já existe um exercício com esse nome.');
      await save('exercises', { ...v, _v: e ? e._v : undefined, name: v.name.trim(), id: e ? e.id : DB.uid(), implements: Number(v.implements), unilateral: v.unilateral === 'true' }, 'Exercício salvo.');
    }, 'Use somente seus equipamentos: barra W, barra de supino, 2 halteres, banco e 40 kg de anilhas. Mudanças na convenção de carga valem para novos registros.');
  }

  function analysis() {
    const all = state.db.workouts, day = $('#t-week').value || today();
    const start = A.weekStart(day), end = A.addDays(start, 6);
    const running = end >= today() && start <= today();
    const week = { from: start, to: running ? today() : end };
    const prev = { from: A.addDays(start, -7), to: A.addDays(week.to, -7) };
    const cur = all.filter(r => A.inRange(r, week)), old = all.filter(r => A.inRange(r, prev));
    if (!cur.length) return `<p class="empty">Nenhum treino registrado de ${A.dmy(week.from)} a ${A.dmy(week.to)}. Ausência de registro não significa que não houve treino.</p>`;
    const s = A.training(cur), p = A.training(old), g = A.goalFor(state.db.goals, week.to), pr = A.progression(all, week);
    const list = (title, items) => `<p><b>${title} (${items.length})</b></p>${items.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
    const groups = SEED.GROUPS.map(n => ({ n, ...(s.byGroup[n] || { sets: 0, volume: 0, days: new Set() }) }));
    const planned = {};
    Object.values(SEED.plan).flat().forEach(([id, sets]) => { const e = exById(id); if (e) planned[e.group] = (planned[e.group] || 0) + sets; });
    const cmp = [['Treinos (dias)', s.days, p.days], ['Séries', s.sets, p.sets], ['Repetições', s.reps, p.reps], ['Volume (kg)', s.volume, p.volume]];
    const obs = [], rec = [];
    obs.push(`Consistência: ${s.days} dia(s) de treino para uma meta de ${g.freq} na semana${running ? ' (semana em andamento)' : ''}.`);
    if (!old.length) obs.push('Sem registros no período equivalente da semana anterior: ainda não há base para falar em tendência.');
    else {
      obs.push(`Progressão: ${pr.loadUp.length} exercício(s) com mais carga, ${pr.repsUp.length} com mais repetições na mesma carga, ${pr.flat.length} sem evolução aparente e ${pr.loadDown.length} com menos carga. Menos carga não é necessariamente regressão: compare repetições, RIR, técnica e contexto.`);
      const d = A.pct(s.volume, p.volume);
      if (d != null && Math.abs(d) >= 15) obs.push(`O volume ${d > 0 ? 'subiu' : 'caiu'} ${A.br(Math.abs(d))}% frente ao mesmo intervalo anterior. Confira se mudou o número de treinos (${p.days} → ${s.days}).`);
    }
    const push = (s.byGroup.Peito?.sets || 0) + (s.byGroup.Ombros?.sets || 0), pull = s.byGroup.Costas?.sets || 0;
    obs.push(`Distribuição: peito ${s.byGroup.Peito?.sets || 0} séries, costas ${pull}, membros inferiores ${['Quadríceps', 'Posteriores', 'Glúteos', 'Panturrilhas'].reduce((a, k) => a + (s.byGroup[k]?.sets || 0), 0)}.`);
    if (!running && push > 0 && pull < push * 0.5) obs.push('Possível desequilíbrio: costas com menos da metade das séries de peito e ombros somados.');
    obs.push(pr.stalled.length ? `Possível estagnação (3 sessões seguidas sem superar a anterior): ${pr.stalled.join(', ')}.` : 'Nenhuma estagnação detectável com os dados atuais (são necessárias ao menos 4 sessões por exercício).');
    obs.push('Recuperação e fadiga não podem ser avaliadas só pela carga. Acompanhe sono, dores e disposição.');
    if (!running) {
      if (s.days < g.freq) rec.push(`Buscar as ${g.freq} sessões previstas antes de aumentar volume.`);
      const low = Object.keys(planned).filter(n => (s.byGroup[n]?.sets || 0) < planned[n] * 0.7);
      if (low.length) rec.push(`Completar o previsto no plano para: ${low.join(', ')}.`);
    } else rec.push('A semana ainda não terminou: avalie o cumprimento do plano no domingo.');
    rec.push('Subir a carga (1–2 kg) ou a dificuldade apenas quando todas as séries chegarem ao topo da faixa no RIR previsto.');
    if (pr.stalled.length) rec.push('Nos exercícios estagnados, revisar execução, sono e alimentação; considerar a semana leve (metade das séries) prevista no plano.');
    rec.push('Se houver sintoma de hemorroida, parar o exercício que provoca e procurar avaliação.');
    return `<p class="hint">Análise automática baseada nos registros · ${A.dmy(week.from)} a ${A.dmy(week.to)}, comparada com ${A.dmy(prev.from)} a ${A.dmy(prev.to)}.</p>
    <h3>A. Resumo geral</h3><p>${s.days} dia(s) de treino · ${s.exercises} exercício(s) · ${s.sets} séries · ${A.br(s.reps)} repetições · ${A.br(s.volume)} kg de volume · meta de frequência: ${g.freq}×/semana.</p>
    <h3>B. Evolução de desempenho</h3>${list('Aumento de carga', pr.loadUp)}${list('Redução de carga', pr.loadDown)}${list('Aumento de repetições', pr.repsUp)}${list('Sem evolução aparente', pr.flat)}${list('Novos recordes pessoais', pr.prs)}${pr.fresh.length ? list('Sem histórico anterior para comparar', pr.fresh) : ''}
    <h3>C. Por grupo muscular</h3><div class="scroll"><table><tr><th>Grupo</th><th class="num">Séries</th><th class="num">Plano</th><th class="num">% das séries</th><th class="num">Dias</th><th class="num">Volume (kg)</th></tr>${groups.sort((a, b) => b.sets - a.sets).map(x => `<tr><td>${x.n}</td><td class="num">${x.sets}</td><td class="num">${planned[x.n] || 0}</td><td class="num">${A.br(x.sets / s.sets * 100)}%</td><td class="num">${x.days.size}</td><td class="num">${A.br(x.volume)}</td></tr>`).join('')}</table></div>
    <p>Baixa frequência (menos de 1 dia): ${groups.filter(x => !x.days.size).map(x => x.n).join(', ') || 'nenhum'}.</p>
    <h3>D. Comparativo semanal</h3><div class="scroll"><table><tr><th>Indicador</th><th class="num">Atual</th><th class="num">Anterior</th><th class="num">Diferença</th><th class="num">%</th></tr>${cmp.map(([n, a, b]) => `<tr><td>${n}</td><td class="num">${A.br(a)}</td><td class="num">${old.length ? A.br(b) : '—'}</td><td class="num">${old.length ? (a > b ? '+' : '') + A.br(a - b) : '—'}</td><td class="num">${old.length && b ? (a > b ? '+' : '') + A.br(A.pct(a, b), 1) + '%' : '—'}</td></tr>`).join('')}</table></div>
    <h3>E. Interpretação (regras estatísticas)</h3><ul>${obs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <h3>F. Sugestões para a semana seguinte</h3><p class="hint">Orientações gerais do seu plano, não prescrição profissional. O treino não é alterado automaticamente.</p><ul>${rec.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="hint">Volume de carga, sozinho, não mede hipertrofia. Exercícios com peso corporal contam séries e repetições, mas volume zero.</p>`;
  }

  function renderCardio() {
    const all = state.db.cardio || [], p = App.range('t'), month = $('#c-month').value, year = $('#c-year').value, rows = all.filter(r => A.inRange(r, p) && (!month || r.date.slice(0, 7) === month) && (!year || r.date.slice(0, 4) === year));
    const day = A.activitySummary(today(), state.db.workouts, all, profileWeight(today()));
    const total = rows.reduce((a, r) => ({ kcal: a.kcal + (Number(r.caloriesUsed) || 0), km: a.km + (Number(r.distanceKm) || 0), min: a.min + (Number(r.durationMin) || 0) }), { kcal: 0, km: 0, min: 0 });
    const card = (t, v, s) => `<div class="card"><span>${t}</span><b>${v}</b><small>${s || ''}</small></div>`;
    $('#c-cards').innerHTML = [card('Cardio hoje', day.cardio.length, 'sessões'), card('Gasto físico hoje', A.br(day.totalKcal) + ' kcal', 'musculação + cardio'), card('Distância no período', A.br(total.km, 1) + ' km'), card('Tempo no período', A.br(total.min, 1) + ' min'), card('Gasto cardio no período', A.br(total.kcal) + ' kcal', 'manual ou MET')].join('');
    const byDay = {}; rows.forEach(r => byDay[r.date] = (byDay[r.date] || 0) + (Number(r.caloriesUsed) || 0)); Charts.series($('#c-calories-chart'), Object.keys(byDay).sort().map(k => ({ label: A.dm(k), value: byDay[k] })), { unit: 'kcal' });
    const byWeek = {}; rows.forEach(r => { const k = A.weekStart(r.date); byWeek[k] = (byWeek[k] || 0) + (Number(r.distanceKm) || 0); }); Charts.series($('#c-distance-chart'), Object.keys(byWeek).sort().map(k => ({ label: A.dm(k), value: byWeek[k] })), { unit: 'km' });
    $('#c-table').innerHTML = rows.length ? `<tr><th>Data</th><th>Modalidade</th><th class="num">Distância</th><th class="num">Ritmo</th><th class="num">Tempo</th><th class="num">Calorias</th><th>Fonte</th><th>Ações</th></tr>` + rows.slice().sort((a,b) => b.date.localeCompare(a.date)).map(r => `<tr><td>${A.dmy(r.date)}</td><td>${esc(r.modality)}</td><td class="num">${A.br(r.distanceKm, 2)} km</td><td class="num">${esc(r.paceMinKm || '—')}</td><td class="num">${A.br(r.durationMin, 1)} min</td><td class="num">${A.br(r.caloriesUsed)} <small>${r.caloriesManual != null ? '(manual)' : '(MET)'}</small></td><td>${esc(r.calorieSource || 'Estimativa MET')}</td><td class="num"><button class="small" data-cact="edit" data-id="${esc(r.id)}">Editar</button> <button class="small" data-cact="dup" data-id="${esc(r.id)}">Duplicar</button> <button class="small danger" data-cact="del" data-id="${esc(r.id)}">Excluir</button></td></tr>`).join('') : '<tr><td class="empty">Sem registros no período.</td></tr>';
  }

  function render() {
    const all = state.db.workouts, p = App.range('t'), inP = all.filter(r => A.inRange(r, p));
    const wk = A.training(all.filter(r => A.inRange(r, A.preset('semana', today()))));
    const mo = A.training(all.filter(r => A.inRange(r, A.preset('mes', today()))));
    const s = A.training(inP), evo = A.evolution(all, p)[0];
    const top = Object.entries(s.byGroup).sort((a, b) => b[1].sets - a[1].sets)[0];
    let freq = null;
    if (inP.length) {
      const from = all[0].date > p.from ? all[0].date : p.from, to = p.to > today() ? today() : p.to;
      freq = s.days / Math.max(1, A.daysBetween(from, to) / 7);
    }
    const goal = A.goalFor(state.db.goals, today());
    const card = (t, v, sub) => `<div class="card"><span>${t}</span><b>${v}</b><small>${sub || ''}</small></div>`;
    $('#t-cards').innerHTML = [
      card('Treinos na semana', wk.days, `meta: ${goal.freq}`), card('Treinos no mês', mo.days, 'dias com registro'),
      card('Séries na semana', wk.sets, `meta: ${goal.sets}`), card('Volume semanal', A.br(wk.volume) + ' kg', `${wk.exercises} exercício(s)`),
      card('Volume mensal', A.br(mo.volume) + ' kg', `${mo.sets} séries · ${A.br(mo.reps)} reps`),
      card('Grupo mais treinado', top ? top[0] : '—', top ? `${top[1].sets} séries no período` : 'sem registros'),
      card('Maior evolução de carga', evo && evo.pct > 0 ? esc(evo.name) : '—', evo && evo.pct > 0 ? `<span class="up">+${A.br(evo.pct, 1)}%</span> (${A.br(evo.from, 1)} → ${A.br(evo.to, 1)} kg)` : 'precisa de 2 sessões'),
      card('Frequência média', freq == null ? '—' : A.br(freq, 1) + '×/sem', 'no período'),
      card('No período', A.br(s.volume) + ' kg', `${s.exercises} exercício(s) · ${s.sets} séries · ${A.br(s.reps)} reps`),
      card('Maior carga no período', s.maxLoad == null ? '—' : A.br(s.maxLoad, 2) + ' kg', s.maxLoadRec ? esc(s.maxLoadRec.name) : '')
    ].join('');

    // volume por dia (até 62 dias) ou por semana
    const weekly = A.daysBetween(p.from, p.to) > 62, buckets = {};
    const vg = $('#t-volg'), vgKeep = vg.value;
    vg.innerHTML = '<option value="">Todos os grupos</option>' + SEED.GROUPS.map(g => `<option>${g}</option>`).join(''); vg.value = vgKeep;
    inP.filter(r => !vg.value || r.group === vg.value).forEach(r => { const k = weekly ? A.weekStart(r.date) : r.date; buckets[k] = (buckets[k] || 0) + A.volume(r); });
    Charts.series($('#t-vol'), Object.keys(buckets).sort().map(k => ({ label: A.dm(k), value: buckets[k] })), { unit: 'kg' });

    const sel = $('#t-exsel'), keep = sel.value;
    const used = A.uniq(all.map(r => r.exerciseId)).map(id => [id, (exById(id) || all.find(r => r.exerciseId === id)).name]);
    sel.innerHTML = used.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('') || '<option value="">Sem exercícios registrados</option>';
    if (used.some(u => u[0] === keep)) sel.value = keep;
    Charts.series($('#t-load'), A.sessions(inP, sel.value).map(x => ({ label: A.dm(x.date), value: x.load })), { type: 'line', unit: 'kg' });
    const groups = k => Object.entries(s.byGroup).map(([label, v]) => ({ label, value: v[k] })).sort((a, b) => b.value - a.value);
    Charts.hbars($('#t-group'), groups('volume'), { unit: 'kg' });
    Charts.hbars($('#t-gsets'), groups('sets'), { unit: 'séries' });

    const fex = $('#t-fex'), fg = $('#t-fgroup'), a = fex.value, b = fg.value;
    fex.innerHTML = '<option value="">Todos os exercícios</option>' + used.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join(''); fex.value = used.some(u => u[0] === a) ? a : '';
    fg.innerHTML = '<option value="">Todos os grupos</option>' + SEED.GROUPS.map(g => `<option>${g}</option>`).join(''); fg.value = b;
    const rows = inP.filter(r => (!fex.value || r.exerciseId === fex.value) && (!fg.value || r.group === fg.value)).reverse();
    $('#t-table').innerHTML = rows.length ? `<tr><th>Data</th><th>Treino</th><th>Exercício</th><th class="num">Carga (kg)</th><th class="num">Séries</th><th class="num">Reps</th><th class="num">RIR</th><th class="num">Volume</th><th>Ações</th></tr>` + rows.slice(0, 500).map(r => `<tr><td>${A.dmy(r.date)}</td><td>${esc(r.workout)}</td><td>${esc(r.name)}${r.notes ? `<br><small>${esc(r.notes)}</small>` : ''}</td><td class="num">${loadsText(r)}</td><td class="num">${r.reps.length}</td><td class="num">${r.reps.join('/')}${r.measure === 'seg' ? ' s' : ''}</td><td class="num">${r.rir ?? '—'}</td><td class="num">${A.br(A.volume(r))}</td><td class="num"><button class="small" data-act="edit" data-id="${esc(r.id)}">Editar</button> <button class="small" data-act="dup" data-id="${esc(r.id)}">Duplicar</button> <button class="small danger" data-act="del" data-id="${esc(r.id)}">Excluir</button></td></tr>`).join('') + (rows.length > 500 ? '<tr><td colspan="9">Mostrando 500. Reduza o período.</td></tr>' : '') : '<tr><td class="empty">Sem registros no período.</td></tr>';

    const prs = A.records(all);
    $('#t-prs').innerHTML = prs.length ? '<tr><th>Exercício</th><th class="num">Maior carga</th><th class="num">Reps nessa carga (soma)</th><th class="num">Data</th></tr>' + prs.map(r => `<tr><td>${esc(r.name)}</td><td class="num">${A.br(r.load, 2)} kg</td><td class="num">${r.reps}${r.measure === 'seg' ? ' s' : ''}</td><td class="num">${A.dmy(r.date)}</td></tr>`).join('') : '<tr><td class="empty">Sem registros.</td></tr>';

    App.history($('#t-history'), 't', all, [['Dias de treino', 'days'], ['Exercícios', 'exercises'], ['Séries', 'sets'], ['Repetições', 'reps'], ['Volume (kg)', 'volume']], A.training);

    $('#ex-table').innerHTML = '<tr><th>Exercício</th><th>Grupo</th><th>Secundários</th><th>Tipo</th><th>Equipamento</th><th>Ações</th></tr>' + state.db.exercises.slice().sort((x, y) => x.group.localeCompare(y.group) || x.name.localeCompare(y.name)).map(e => `<tr><td>${esc(e.name)}${e.notes ? `<br><small>${esc(e.notes)}</small>` : ''}</td><td>${esc(e.group)}</td><td>${esc(e.secondary)}</td><td>${esc(e.type)}</td><td>${esc(e.equipment)}</td><td class="num"><button class="small" data-ex="edit" data-id="${esc(e.id)}">Editar</button> <button class="small danger" data-ex="del" data-id="${esc(e.id)}">Excluir</button></td></tr>`).join('');
    fillLists();
    $('#t-analysis').innerHTML = analysis();
    renderCardio();
  }

  App.initTraining = () => {
    const f = form();
    f.group.innerHTML = '<option value="">Todos</option>' + SEED.GROUPS.map(g => `<option>${g}</option>`).join('');
    f.date.value = today(); $('#t-week').value = today();
    $('#t-plan').innerHTML = Object.keys(SEED.plan).map(k => `<button type="button" data-plan="${k}">Treino ${k}</button>`).join('');
    $('#t-plan').querySelectorAll('button').forEach(b => b.onclick = () => showPlan(b.dataset.plan));
    f.group.onchange = () => { f.exercise.value = ''; fillLists(); hint(); };
    f.exercise.onchange = hint; f.onsubmit = submit;
    cardioForm().date.value = today(); cardioForm().onsubmit = submitCardio;
    ['distanceKm', 'paceMinKm', 'durationMin', 'intensity', 'modality'].forEach(n => cardioForm()[n].oninput = previewCardio);
    $('#c-cancel').onclick = resetCardio;
    const years = A.uniq((state.db.cardio || []).map(r => r.date.slice(0, 4))).sort().reverse(); $('#c-year').innerHTML = '<option value="">Todos</option>' + years.map(y => `<option value="${y}">${y}</option>`).join(''); $('#c-month').onchange = render; $('#c-year').onchange = render;
    $('#t-cancel').onclick = () => reset(false);
    ['#t-volg', '#t-exsel', '#t-fex', '#t-fgroup', '#t-week'].forEach(s => $(s).onchange = render);
    $('#ex-new').onclick = () => exerciseDialog();
    $('#t-table').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const r = state.db.workouts.find(x => x.id === b.dataset.id);
      if (b.dataset.act === 'del') remove('workouts', r.id, `${r.name} de ${A.dmy(r.date)}`); else toForm(r, b.dataset.act === 'dup');
    };
    $('#c-table').onclick = e => {
      const b = e.target.closest('[data-cact]'); if (!b) return; const r = (state.db.cardio || []).find(x => x.id === b.dataset.id); if (!r) return;
      if (b.dataset.cact === 'del') remove('cardio', r.id, `o cardio de ${A.dmy(r.date)}`);
      else { cardioEditing = b.dataset.cact === 'dup' ? null : r; const f = cardioForm(); f.date.value = b.dataset.cact === 'dup' ? today() : r.date; Object.keys(r).forEach(k => { if (f[k]) f[k].value = r[k] ?? ''; }); $('#c-cancel').hidden = !cardioEditing; previewCardio(); $('#c-formbox').scrollIntoView({ behavior: 'smooth' }); }
    };
    $('#ex-table').onclick = e => {
      const b = e.target.closest('[data-ex]'); if (!b) return;
      const x = exById(b.dataset.id);
      if (b.dataset.ex === 'del') remove('exercises', x.id, `o exercício "${x.name}" da biblioteca (o histórico é mantido)`); else exerciseDialog(x);
    };
    hint();
  };
  App.renderers.treino = render;

  App.importTraining = async text => {
    const { head, rows } = Export.parseCSV(text);
    if (!['data', 'exercicio', 'cargas_kg', 'repeticoes'].every(h => head.includes(h))) throw new Error('CSV sem as colunas data, exercicio, cargas_kg e repeticoes.');
    const seen = new Set(state.db.workouts.map(signature)), add = [], newEx = [], errors = [];
    rows.forEach((row, i) => {
      try {
        if (!Export.isDate(row.data)) throw new Error('data (use AAAA-MM-DD)');
        let e = exByName(row.exercicio) || newEx.find(x => x.name === row.exercicio);
        if (!e) {
          if (!SEED.GROUPS.includes(row.grupo)) throw new Error('exercício novo sem grupo válido');
          e = { id: DB.uid(), name: row.exercicio, group: row.grupo, secondary: '', type: '', equipment: '', implements: 1, unilateral: false, measure: row.unidade === 'seg' ? 'seg' : 'reps', notes: '' }; newEx.push(e);
        }
        const { reps, loads } = parseSets(row.cargas_kg, row.repeticoes, '');
        const rec = build(e, { id: DB.uid(), created: Date.now() + i, date: row.data, workout: row.treino || 'Personalizado', loads, reps, rir: row.rir ? num(row.rir) : null, notes: row.observacoes || '' });
        if (num(row.multiplicador || '') > 0) rec.mult = num(row.multiplicador);
        if (Number.isNaN(rec.rir)) rec.rir = null;
        if (!seen.has(signature(rec))) { seen.add(signature(rec)); add.push(rec); }
      } catch (err) { errors.push(`linha ${i + 2}: ${err.message}`); }
    });
    if (errors.length) throw new Error('Nada foi importado. ' + errors.slice(0, 3).join('; '));
    if (!confirm(`Importar ${add.length} registros novos (${rows.length - add.length} duplicados ignorados)?`)) return;
    await DB.writeAll({ workouts: add, exercises: newEx }, false); await App.reload(); App.render(); toast('Importação concluída.');
  };
})();
