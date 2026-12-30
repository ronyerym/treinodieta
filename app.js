/* app.js — estado, utilidades de tela, navegação, filtros, configurações e backup */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = Charts.esc;
  const today = () => A.iso(new Date());
  const state = { db: {}, page: 'treino', filter: { t: { name: '30d' }, f: { name: '7d' } } };
  const renderers = {};

  const toast = (msg, error) => {
    const d = document.createElement('div');
    d.textContent = msg; if (error) d.className = 'err';
    $('#toast').appendChild(d); setTimeout(() => d.remove(), error ? 6000 : 2800);
  };
  const num = s => { const t = String(s).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
  const range = k => A.preset(state.filter[k].name, today(), state.filter[k].custom);

  async function reload() {
    for (const s of DB.STORES) state.db[s] = await DB.all(s);
    state.db.workouts.sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
    state.db.cardio.sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
    state.db.body.sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
    state.db.meals.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.created - b.created);
  }
  const setting = key => (state.db.settings.find(s => s.key === key) || {}).value;
  async function save(store, value, msg) {
    try {
      await DB.put(store, value);
      await DB.put('settings', { key: 'updatedAt', value: new Date().toISOString() });
      await reload(); render(); if (msg) toast(DB.isCloud() ? msg.replace(/\.$/, '') + ' — aguardando o servidor…' : msg);
      return true;
    } catch (e) { toast('Não foi possível salvar: ' + e.message, true); return false; }
  }
  async function remove(store, id, label) {
    if (!confirm(`Excluir ${label}? Esta ação não pode ser desfeita.`)) return;
    try { await DB.del(store, id); await reload(); render(); toast(DB.isCloud() ? 'Excluído — aguardando o servidor…' : 'Excluído.'); }
    catch (e) { toast('Não foi possível excluir: ' + e.message, true); }
  }

  function footer() {
    if (!state.db.workouts) return;
    const bk = setting('lastBackup'), fmt = v => new Date(v).toLocaleString('pt-BR');
    const late = state.db.workouts.length + state.db.meals.length + state.db.body.length + state.db.cardio.length > 0 && (!bk || Date.now() - new Date(bk) > 7 * 864e5);
    const s = DB.isCloud() ? Sync.status() : null, up = setting('updatedAt');
    const where = s
      ? `☁️ Banco central na nuvem; este aparelho guarda uma cópia para uso offline. Última sincronização: ${s.lastSync ? fmt(s.lastSync) : 'nunca'}.`
      : `💾 Dados guardados <b>somente neste navegador, neste aparelho</b> (nuvem não configurada em config.js). Última atualização: ${up ? fmt(up) : 'sem registros'}.`;
    $('#footer').innerHTML = `${where} <span class="${late ? 'late' : ''}">Último backup neste aparelho: ${bk ? fmt(bk) : 'nunca'}${late ? ' — faça um backup em "Metas e dados".' : ''}</span><br>Análises automáticas por regras estatísticas sobre os seus registros. Não substituem avaliação profissional.`;
  }
  function render() {
    if (!state.db.goals || !state.db.goals.length) return;
    $('#today').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    renderers[state.page]();
    footer();
    if (window.Cloud) Cloud.markPending();
  }

  function filterBar(key) {
    const el = $(`[data-filter="${key}"]`), f = state.filter[key];
    const opts = { hoje: 'Hoje', ontem: 'Ontem', '7d': 'Últimos 7 dias', '30d': 'Últimos 30 dias', semana: 'Semana atual', semanaAnt: 'Semana anterior', mes: 'Mês atual', mesAnt: 'Mês anterior', ano: 'Ano atual', custom: 'Intervalo personalizado' };
    el.innerHTML = `<label class="inline">Período <select>${Object.entries(opts).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label><input type="date" aria-label="De"><input type="date" aria-label="Até">`;
    const sel = el.querySelector('select'), [from, to] = el.querySelectorAll('input');
    sel.value = f.name;
    const sync = () => { const p = range(key); from.value = p.from; to.value = p.to; from.hidden = to.hidden = f.name !== 'custom'; };
    sync();
    sel.onchange = () => { f.custom = range(key); f.name = sel.value; sync(); render(); };
    from.onchange = to.onchange = () => {
      if (!from.value || !to.value || from.value > to.value) return toast('Intervalo inválido.', true);
      f.custom = { from: from.value, to: to.value }; render();
    };
  }

  // histórico diário/semanal/mensal/anual + comparação entre dois períodos
  function history(el, key, list, columns, summarize) {
    if (!el.dataset.ready) {
      el.dataset.ready = 1;
      el.innerHTML = `<div class="row"><label class="inline">Agrupar por <select data-g><option value="day">Dia</option><option value="week" selected>Semana</option><option value="month">Mês</option><option value="year">Ano</option></select></label></div><div class="scroll"><table data-h></table></div>
      <h3>Comparar</h3><div class="row"><select data-c aria-label="Comparação"><option value="semana">Esta semana × semana anterior</option><option value="mes">Este mês × mês anterior</option><option value="30d">Últimos 30 dias × 30 anteriores</option><option value="custom">Escolher períodos</option></select></div>
      <div class="row" data-cust hidden>Período atual <input type="date" data-a1><input type="date" data-a2> anterior <input type="date" data-b1><input type="date" data-b2></div><div class="scroll"><table data-cmp></table></div>`;
    }
    const q = s => el.querySelector(s);
    el.onchange = () => history(el, key, list, columns, summarize);
    const g = q('[data-g]').value;
    const keyFn = { day: d => d, week: A.weekStart, month: d => d.slice(0, 7), year: d => d.slice(0, 4) }[g];
    const label = k => (g === 'day' ? A.dmy(k) : g === 'week' ? 'Semana de ' + A.dmy(k) : g === 'month' ? k.slice(5) + '/' + k.slice(0, 4) : k);
    const groups = {};
    list.forEach(r => (groups[keyFn(r.date)] = groups[keyFn(r.date)] || []).push(r));
    const keys = Object.keys(groups).sort().reverse();
    q('[data-h]').innerHTML = keys.length ? `<tr><th>Período</th>${columns.map(c => `<th class="num">${c[0]}</th>`).join('')}</tr>` + keys.map(k => { const s = summarize(groups[k]); return `<tr><td>${label(k)}</td>${columns.map(c => `<td class="num">${A.br(s[c[1]], 1)}</td>`).join('')}</tr>`; }).join('') : '<tr><td class="empty">Sem registros.</td></tr>';
    const c = q('[data-c]').value;
    q('[data-cust]').hidden = c !== 'custom';
    let now, before;
    if (c === 'custom') {
      const v = ['a1', 'a2', 'b1', 'b2'].map(n => q(`[data-${n}]`).value);
      if (v.every(Boolean)) { now = { from: v[0], to: v[1] }; before = { from: v[2], to: v[3] }; }
    } else { now = A.preset(c, today()); before = A.previous(c, now); }
    if (!now) { q('[data-cmp]').innerHTML = '<tr><td class="empty">Preencha as quatro datas.</td></tr>'; return; }
    const ln = list.filter(r => A.inRange(r, now)), lb = list.filter(r => A.inRange(r, before));
    const a = summarize(ln), b = summarize(lb);
    const note = A.daysBetween(now.from, now.to) !== A.daysBetween(before.from, before.to) ? '<tr><td colspan="5" class="down">Atenção: os períodos têm durações diferentes.</td></tr>' : '';
    q('[data-cmp]').innerHTML = note + `<tr><th>Indicador</th><th class="num">${A.dm(now.from)}–${A.dm(now.to)}</th><th class="num">${A.dm(before.from)}–${A.dm(before.to)}</th><th class="num">Diferença</th><th class="num">%</th></tr>` + columns.map(col => {
      const x = ln.length ? a[col[1]] : null, y = lb.length ? b[col[1]] : null, ok = x != null && y != null, p = ok ? A.pct(x, y) : null;
      return `<tr><td>${col[0]}</td><td class="num">${A.br(x, 1)}</td><td class="num">${A.br(y, 1)}</td><td class="num">${ok ? (x > y ? '+' : '') + A.br(x - y, 1) : '—'}</td><td class="num">${p == null ? '—' : (p > 0 ? '+' : '') + A.br(p, 1) + '%'}</td></tr>`;
    }).join('');
  }

  // diálogo genérico: campos [{name,label,value,type,options,required}]
  function formDialog(title, fields, onSave, note) {
    const d = $('#dlg');
    d.innerHTML = `<h2>${esc(title)}</h2>${note ? `<p class="hint">${esc(note)}</p>` : ''}<form>${fields.map(f => `<label class="${f.wide ? 'wide' : ''}">${esc(f.label)}${f.options ? `<select name="${f.name}">${f.options.map(o => `<option value="${esc(o[0])}" ${String(o[0]) === String(f.value) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>` : `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.required ? 'required' : ''} maxlength="200">`}</label>`).join('')}<div class="actions"><button class="primary">Salvar</button><button type="button" data-x>Cancelar</button></div></form>`;
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.target));
      try { await onSave(values); d.close(); } catch (err) { toast(err.message, true); }
    };
    d.showModal();
  }

  /* ---------- configurações, metas e dados ---------- */
  const GOALS = [['kcal', 'Calorias (kcal)'], ['prot', 'Proteínas (g)'], ['carb', 'Carboidratos (g)'], ['fat', 'Gorduras (g)'], ['fib', 'Fibras (g)'], ['freq', 'Treinos por semana'], ['sets', 'Séries por semana'], ['weight', 'Peso de referência (kg)'], ['bf', 'Meta de gordura corporal (%)']];
  function openConfig() {
    const d = $('#dlg'), g = A.goalFor(state.db.goals, today()), expected = setting('expectedMeals');
    const hist = state.db.goals.slice().sort((a, b) => b.effective.localeCompare(a.effective));
    d.innerHTML = `<h2>Metas</h2><form id="goalform">${GOALS.map(([k, l]) => `<label>${l}<input name="${k}" inputmode="decimal" required value="${String(g[k]).replace('.', ',')}"></label>`).join('')}<label>Válidas a partir de<input type="date" name="effective" required value="${today()}"></label><div class="actions"><button class="primary">Salvar metas</button></div></form>
    <details><summary>Histórico de metas</summary><div class="scroll"><table><tr><th>Desde</th><th>kcal</th><th>P</th><th>C</th><th>G</th><th>Fibra</th><th>Treinos</th><th>Peso</th><th>% gord.</th></tr>${hist.map(h => `<tr><td>${A.dmy(h.effective)}</td>${['kcal', 'prot', 'carb', 'fat', 'fib', 'freq', 'weight', 'bf'].map(k => `<td>${A.br(h[k], 1)}</td>`).join('')}</tr>`).join('')}</table></div></details>
    <h3>Refeições esperadas por dia</h3><div class="row">${SEED.MEALS.map(m => `<label class="inline"><input type="checkbox" data-meal="${esc(m)}" ${expected.includes(m) ? 'checked' : ''}>${esc(m)}</label>`).join('')}</div>
    <h3>Backup completo</h3><div class="row"><button data-a="backup" class="primary">Fazer backup (JSON)</button><button data-a="restore">Restaurar backup</button></div>
    <h3>Planilhas (CSV)</h3><div class="row"><button data-a="csvT">Exportar treinos</button><button data-a="csvF">Exportar alimentação</button><button data-a="impT">Importar treinos</button><button data-a="impF">Importar alimentação</button></div>
    <p><button data-a="close">Fechar</button></p>`;
    d.querySelector('#goalform').onsubmit = async e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.target)), rec = { effective: v.effective };
      for (const [k, l] of GOALS) { rec[k] = num(v[k]); if (!(rec[k] > 0)) return toast('Valor inválido em ' + l, true); }
      const same = state.db.goals.find(x => x.effective === v.effective);
      if (same && !confirm('Já existe uma meta com essa data. Substituir?')) return;
      rec.id = same ? same.id : DB.uid();
      if (same) rec._v = same._v;
      if (await save('goals', rec, 'Metas salvas. O histórico anterior foi preservado.')) d.close();
    };
    d.querySelectorAll('[data-meal]').forEach(c => c.onchange = () => save('settings', { key: 'expectedMeals', value: [...d.querySelectorAll('[data-meal]:checked')].map(x => x.dataset.meal) }));
    const acts = { close: () => d.close(), backup, restore: () => pick('.json', restore), csvT: () => csv('treinos'), csvF: () => csv('alimentacao'), impT: () => pick('.csv', App.importTraining), impF: () => pick('.csv', App.importFood) };
    d.querySelectorAll('[data-a]').forEach(b => b.onclick = acts[b.dataset.a]);
    d.showModal();
  }
  function pick(accept, handler) {
    const f = $('#file'); f.accept = accept; f.value = '';
    f.onchange = async () => {
      const file = f.files[0]; if (!file) return;
      try { if (file.size > 30e6) throw new Error('Arquivo grande demais.'); await handler(await file.text()); }
      catch (e) { toast(e.message || 'Arquivo inválido.', true); }
    };
    f.click();
  }
  async function backup() {
    const stamp = new Date().toISOString();
    await DB.put('settings', { key: 'lastBackup', value: stamp }); await reload();
    Export.download(`backup-painel-${today()}.json`, JSON.stringify({ app: 'painel-corpo', version: 1, exportedAt: stamp, data: Object.fromEntries(DB.STORES.map(s => [s, state.db[s].map(DB.clean)])) }, null, 1), 'application/json');
    render(); toast('Backup gerado. Guarde o arquivo em outro lugar (nuvem ou e-mail).');
  }
  async function restore(text) {
    let obj; try { obj = JSON.parse(text); } catch (e) { throw new Error('O arquivo não é um JSON válido.'); }
    const data = Export.validateBackup(obj);
    if (!confirm(`Restaurar o backup de ${new Date(obj.exportedAt).toLocaleString('pt-BR')}?\n\n${data.workouts.length} registros de treino e ${data.meals.length} de alimentação SUBSTITUIRÃO os dados atuais (${state.db.workouts.length} e ${state.db.meals.length})${data.body ? '' : '. Este backup é anterior ao acompanhamento corporal: suas avaliações atuais serão mantidas'}${data.cardio ? '' : '. Este backup não tem cardio: os registros atuais de cardio serão mantidos'}${DB.isCloud() ? ' EM TODOS OS APARELHOS' : ''}.`)) return;
    await DB.writeAll(data, true); await reload(); $('#dlg').close(); render(); toast('Backup restaurado.');
  }
  function csv(kind) {
    const t = kind === 'treinos';
    const list = t ? state.db.workouts : state.db.meals;
    if (!list.length) return toast('Não há registros para exportar.', true);
    Export.download(`${kind}-${today()}.csv`, Export.toCSV(t ? Export.TRAIN : Export.FOOD, (t ? Export.trainingRows : Export.foodRows)(list)), 'text/csv;charset=utf-8');
  }

  async function start() {
    const cloud = Auth.configured();
    try {
      if (cloud) { if (!(await Cloud.start())) return; await reload(); }
      else {
        await DB.open(); await reload();
        if (!setting('seeded')) { await DB.writeAll(SEED.data, false); await reload(); }
      }
    } catch (e) { return fatal(e); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    Charts.tooltips();
    filterBar('t'); filterBar('f');
    App.initTraining(); App.initFood(); App.initBody(); App.initEnergy();
    $$('nav button').forEach(b => b.onclick = () => {
      state.page = b.dataset.page;
      $$('nav button').forEach(x => x.classList.toggle('on', x === b));
      ['treino', 'comida', 'corpo'].forEach(p => { $('#page-' + p).hidden = state.page !== p; });
      render();
    });
    $('#openConfig').onclick = openConfig;
    $$('[data-print]').forEach(b => b.onclick = () => {
      const el = document.getElementById(b.dataset.print);
      el.classList.add('printing'); window.print(); el.classList.remove('printing');
    });
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(render, 200); });
    document.addEventListener('visibilitychange', async () => { if (!document.hidden) { await reload(); render(); } });
    if (cloud) {
      document.body.classList.add('loading');
      try { await reload(); render(); await Cloud.firstSync(); await reload(); } catch (e) { return fatal(e); }
      document.body.classList.remove('loading');
    } else { $('#syncbadge').hidden = false; $('#syncbadge').textContent = 'Somente neste aparelho'; $('#syncbadge').dataset.state = 'local'; }
    render();
    document.body.dataset.ready = '1';
  }
  function fatal(e) {
    document.body.innerHTML = `<main><h2>Não foi possível abrir o painel</h2><p>${esc(e.message)}</p><p><button onclick="location.reload()">Tentar de novo</button></p></main>`;
  }
  window.App = { $, $$, esc, today, state, renderers, toast, num, range, reload, render, save, remove, history, formDialog, setting, start, footer, pick };
})();
