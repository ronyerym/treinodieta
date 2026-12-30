/* cloud.js — telas de login, indicador de sincronização, conflitos e migração */
(function () {
  'use strict';
  const { $, esc, toast, state } = App;
  const LABEL = { connecting: 'Conectando…', syncing: 'Sincronizando…', synced: 'Sincronizado', offline: 'Offline', error: 'Erro de conexão' };

  /* ---------- login ---------- */
  function authScreen(mode, message, recoveryToken) {
    const el = $('#auth');
    document.body.classList.add('locked');
    const titles = { login: 'Entrar', signup: 'Criar conta', recover: 'Recuperar senha', reset: 'Definir nova senha' };
    el.hidden = false;
    el.innerHTML = `<form><h2>${titles[mode]}</h2><p class="hint">Transformação Corporal · seus dados em todos os aparelhos.</p>
      ${mode !== 'reset' ? '<label>E-mail<input type="email" name="email" autocomplete="username" required></label>' : ''}
      ${mode !== 'recover' ? `<label>${mode === 'reset' ? 'Nova senha' : 'Senha'}<input type="password" name="password" minlength="${mode === 'login' ? 1 : 8}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required></label>` : ''}
      <p class="autherr">${esc(message || '')}</p><button class="primary">${titles[mode]}</button>
      <div class="row">${mode !== 'login' ? '<a href="#" data-m="login">Voltar ao login</a>' : '<a href="#" data-m="signup">Criar conta</a><a href="#" data-m="recover">Esqueci a senha</a>'}</div></form>`;
    el.querySelectorAll('[data-m]').forEach(a => a.onclick = e => { e.preventDefault(); authScreen(a.dataset.m); });
    el.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const f = e.target, btn = f.querySelector('button'), msg = f.querySelector('.autherr');
      btn.disabled = true; msg.textContent = 'Aguarde…';
      try {
        if (mode === 'login') { await Auth.login(f.email.value.trim(), f.password.value); location.reload(); }
        else if (mode === 'signup') {
          if (await Auth.signup(f.email.value.trim(), f.password.value)) location.reload();
          else authScreen('login', 'Conta criada. Abra o link de confirmação enviado ao seu e-mail e depois entre.');
        } else if (mode === 'recover') { await Auth.recover(f.email.value.trim()); authScreen('login', 'Se o e-mail existir, você receberá um link para criar outra senha.'); }
        else { await Auth.updatePassword(recoveryToken, f.password.value); history.replaceState(null, '', location.pathname); authScreen('login', 'Senha alterada. Entre com a nova senha.'); }
      } catch (err) { msg.textContent = err.message; btn.disabled = false; }
    };
  }

  /* ---------- indicador ---------- */
  function badge(s) {
    const b = $('#syncbadge');
    const st = s.conflicts ? 'error' : s.state;
    b.dataset.state = st;
    const extra = s.conflicts ? ` · ${s.conflicts} conflito(s)` : s.pending ? ` · ${s.pending} pendente(s)` : '';
    b.textContent = (s.conflicts ? 'Atenção' : s.state === 'synced' && s.live ? 'Conectado · Sincronizado' : LABEL[s.state]) + extra;
    b.title = s.lastSync ? 'Última sincronização: ' + s.lastSync.toLocaleString('pt-BR') : 'Ainda não sincronizado';
    App.footer();
  }
  // marca na tela o que o servidor ainda não confirmou
  async function markPending() {
    if (!DB.isCloud()) return;
    const ids = new Set((await DB.all('outbox')).map(o => o.id));
    document.querySelectorAll('button[data-id]').forEach(b => { const tr = b.closest('tr'); if (tr) tr.classList.toggle('pending', ids.has(b.dataset.id)); });
  }

  const describe = (store, r) => {
    if (!r) return '(excluído)';
    if (store === 'workouts') return `${A.dmy(r.date)} · ${r.name} · ${r.loads.join('/')} kg × ${r.reps.join('/')}`;
    if (store === 'cardio') return `${A.dmy(r.date)} · ${r.modality} · ${r.distanceKm} km · ${r.paceMinKm || 'ritmo não informado'} · ${r.caloriesUsed || 0} kcal`;
    if (store === 'meals') return `${A.dmy(r.date)} · ${r.meal} · ${r.name} ${r.qty} ${r.unit}`;
    if (store === 'goals') return `Metas de ${A.dmy(r.effective)}: ${r.kcal} kcal, P ${r.prot}, C ${r.carb}, G ${r.fat}`;
    if (store === 'foods') return `${r.name}: ${r.kcal} kcal / ${r.ref} ${r.unit} (P ${r.prot}, C ${r.carb}, G ${r.fat})`;
    if (store === 'body') return `${A.dmy(r.date)} · ${r.weight} kg, ${r.bf}% de gordura, ${r.muscle}% muscular`;
    return r.name || (r.key + ': ' + JSON.stringify(r.value));
  };
  async function panel() {
    const d = $('#dlg'), s = Sync.status(), conflicts = await DB.all('conflicts'), pending = await DB.all('outbox');
    d.innerHTML = `<h2>Sincronização</h2>
      <p><b>${LABEL[s.state]}</b>${s.detail ? ' — ' + esc(s.detail) : ''}<br>Tempo real: ${s.live ? 'conectado' : 'indisponível (verificando a cada 15 s)'}<br>Conta: ${esc(Auth.user().email)}<br>Última sincronização confirmada: ${s.lastSync ? s.lastSync.toLocaleString('pt-BR') : 'nunca'}<br>Aguardando envio: ${pending.length}</p>
      ${pending.length ? `<ul>${pending.slice(0, 20).map(o => `<li>${o.data ? 'Salvar' : 'Excluir'}: ${esc(o.data ? describe(o.store, o.data) : o.store)}</li>`).join('')}</ul>` : ''}
      ${conflicts.length ? '<h3>Conflitos: escolha qual versão vale</h3>' : ''}
      ${conflicts.map(c => `<div class="alert"><p>${c.error ? `O servidor recusou: ${esc(c.error)}` : 'Este registro mudou em outro aparelho.'}</p><p><b>Sua versão:</b> ${esc(describe(c.store, c.mine))}${c.error ? '' : `<br><b>Servidor:</b> ${esc(describe(c.store, c.server))}`}</p>
        <div class="row"><button data-k="${esc(c.key)}" data-mine="1">${c.error ? 'Tentar de novo' : 'Manter a minha'}</button><button data-k="${esc(c.key)}" data-mine="0">${c.error ? 'Descartar' : 'Manter a do servidor'}</button></div></div>`).join('')}
      <div class="row"><button data-now class="primary">Sincronizar agora</button><button data-mig>Migrar dados de um backup (JSON)</button><button data-x>Fechar</button></div>`;
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('[data-now]').onclick = async () => { await Sync.run(); panel(); };
    d.querySelector('[data-mig]').onclick = () => App.pick('.json', async text => migrateFile(text));
    d.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => { await Sync.resolve(b.dataset.k, b.dataset.mine === '1'); await App.reload(); App.render(); panel(); });
    if (!d.open) d.showModal();
  }

  /* ---------- migração (não destrutiva) ---------- */
  const signature = {
    workouts: r => [r.date, r.workout, r.exerciseId, r.loads.join(), r.reps.join()].join('|'),
    cardio: r => [r.date, r.modality, r.distanceKm, r.durationMin, r.paceMinKm].join('|'),
    meals: r => [r.date, r.time, r.meal, r.foodId, r.qty, r.unit].join('|'),
    body: r => [r.date, r.weight, r.bf, r.muscle].join('|'),
    exercises: r => r.name.toLowerCase(), foods: r => r.name.toLowerCase()
  };
  const flag = () => 'painel-migrado-' + Auth.user().id;
  const userStores = data => DB.STORES.map(s => [s, (data[s] || []).filter(r => DB.isSynced(s, r[DB.keyOf(s)]))]);

  async function plan(data) {
    const out = { rows: {}, upload: [], conflicts: [], duplicates: [], deleted: [] };
    const versions = new Map((await DB.all('versions')).map(v => [v.key, v.v]));
    const seeds = SEED.data;
    for (const [store, list] of userStores(data)) {
      const k = DB.keyOf(store), server = await DB.all(store), byId = new Map(server.map(r => [r[k], r]));
      const sigs = new Set(signature[store] ? server.map(signature[store]) : []);
      const row = out.rows[store] = { found: list.length, already: 0, upload: 0, conflicts: 0, deleted: 0 };
      for (const rec of list) {
        const id = rec[k], cur = byId.get(id), seed = (seeds[store] || []).find(x => x[k] === id);
        const item = { store, id, rec: DB.clean(rec) };
        if (cur) {
          if (DB.canon(cur) === DB.canon(rec) || (seed && DB.canon(seed) === DB.canon(rec))) { row.already++; if (DB.canon(cur) !== DB.canon(rec)) item.kept = true; }
          else if (seed && DB.canon(seed) === DB.canon(cur)) { out.upload.push(item); row.upload++; }
          else { out.conflicts.push({ ...item, server: cur, version: cur._v }); row.conflicts++; }
        } else if (versions.has(store + '|' + id)) { out.deleted.push(item); row.deleted++; }
        else {
          if (signature[store] && sigs.has(signature[store](rec))) out.duplicates.push(item);
          if (signature[store]) sigs.add(signature[store](rec));
          out.upload.push(item); row.upload++;
        }
      }
    }
    return out;
  }
  const NAMES = { exercises: 'Exercícios', workouts: 'Registros de treino', cardio: 'Cardio/corrida', foods: 'Alimentos', meals: 'Itens de refeição', goals: 'Metas', shortcuts: 'Refeições prontas', settings: 'Configurações', body: 'Avaliações corporais' };

  // busca tudo de novo no servidor e compara registro a registro
  async function validate(items) {
    const server = new Map(); let since = 0;
    for (;;) {
      const r = await Sync.pull('sync_pull', { p_since: since, p_limit: 500 });
      r.changes.forEach(c => server.set(c.store + '|' + c.id, c.data));
      since = r.seq; if (!r.more) break;
    }
    return items.filter(i => server.get(i.store + '|' + i.id) && DB.canon(server.get(i.store + '|' + i.id)) === DB.canon(i.rec)).length;
  }
  function reportText(p, validated, source) {
    const lines = [`RELATÓRIO DE MIGRAÇÃO — ${new Date().toLocaleString('pt-BR')}`, `Origem: ${source}`, `Conta: ${Auth.user().email}`, '',
      'Coleção; identificados; já estavam no servidor; enviados; em conflito; excluídos no servidor (não recriados)'];
    Object.entries(p.rows).forEach(([s, r]) => lines.push(`${NAMES[s]}; ${r.found}; ${r.already}; ${r.upload}; ${r.conflicts}; ${r.deleted}`));
    lines.push('', `Enviados: ${p.upload.length}`, `Validados no servidor (conteúdo idêntico): ${validated}`, `Possíveis duplicidades (enviadas, revise): ${p.duplicates.length}`);
    p.duplicates.forEach(d => lines.push('  - ' + describe(d.store, d.rec)));
    p.conflicts.forEach(c => lines.push(`  Conflito: seu ${describe(c.store, c.rec)} | servidor ${describe(c.store, c.server)}`));
    lines.push('', validated === p.upload.length ? 'RESULTADO: integridade validada.' : 'RESULTADO: INCOMPLETO — os dados originais continuam intactos neste aparelho.');
    return lines.join('\r\n');
  }

  async function migrate(data, source, markDone) {
    const total = userStores(data).reduce((a, [, l]) => a + l.length, 0);
    const p = await plan(data);
    const d = $('#dlg');
    return new Promise(resolve => {
      d.innerHTML = `<h2>Migrar dados para a nuvem</h2><p>Encontrei <b>${total}</b> registros (${esc(source)}). Os originais <b>não serão apagados</b>.</p>
        <div class="scroll"><table><tr><th>Coleção</th><th class="num">Identificados</th><th class="num">Já no servidor</th><th class="num">A enviar</th><th class="num">Conflitos</th></tr>${Object.entries(p.rows).map(([s, r]) => `<tr><td>${NAMES[s]}</td><td class="num">${r.found}</td><td class="num">${r.already}</td><td class="num">${r.upload}</td><td class="num">${r.conflicts}</td></tr>`).join('')}</table></div>
        ${p.duplicates.length ? `<div class="alert">${p.duplicates.length} possível(is) duplicidade(s): serão enviadas e listadas no relatório.</div>` : ''}
        <div id="mig-out"></div><div class="row"><button class="primary" data-go>1. Baixar backup e 2. migrar</button><button data-x>Agora não</button></div>`;
      d.querySelector('[data-x]').onclick = () => { d.close(); resolve(false); };
      d.querySelector('[data-go]').onclick = async e => {
        e.target.disabled = true;
        const out = d.querySelector('#mig-out');
        try {
          Export.download(`backup-antes-da-migracao-${App.today()}.json`, JSON.stringify({ app: 'painel-corpo', version: 1, exportedAt: new Date().toISOString(), data }, null, 1), 'application/json');
          if (!navigator.onLine) throw new Error('Sem internet. Tente quando a conexão voltar.');
          out.textContent = 'Enviando…';
          for (const s of DB.STORES) { const list = p.upload.filter(i => i.store === s).map(i => i.rec); if (list.length) await DB.bulkPut(s, list); }
          if (p.conflicts.length) await DB.tx(['conflicts'], 'readwrite', t => p.conflicts.forEach(c => t.objectStore('conflicts').put({ key: c.store + '|' + c.id, store: c.store, id: c.id, mine: c.rec, server: DB.clean(c.server), version: c.version, at: Date.now() })));
          await Sync.run();
          const pending = (await DB.all('outbox')).length;
          if (pending) await Sync.run();
          out.textContent = 'Validando…';
          const validated = await validate(p.upload);
          const report = reportText(p, validated, source), good = validated === p.upload.length;
          if (good && markDone) localStorage.setItem(flag(), new Date().toISOString());
          out.innerHTML = `<div class="alert ${good ? 'okbox' : ''}"><b>${good ? 'Migração validada' : 'Migração incompleta'}:</b> ${validated} de ${p.upload.length} enviados conferem no servidor; ${p.conflicts.length} conflito(s).</div>`;
          Export.download(`relatorio-migracao-${App.today()}.txt`, report, 'text/plain;charset=utf-8');
          d.querySelector('[data-x]').textContent = 'Fechar';
          d.querySelector('[data-x]').onclick = async () => { d.close(); await App.reload(); App.render(); resolve(good); };
        } catch (err) { out.textContent = 'Falha: ' + err.message + ' Seus dados originais continuam intactos.'; e.target.disabled = false; }
      };
      if (!d.open) d.showModal();
    });
  }
  async function migrateFile(text) {
    let obj; try { obj = JSON.parse(text); } catch (e) { throw new Error('O arquivo não é um JSON válido.'); }
    await migrate(Export.validateBackup(obj), 'arquivo de backup', false);
  }

  /* ---------- inicialização em modo nuvem ---------- */
  async function start() {
    if (Auth.secretKey()) throw new Error('config.js contém uma chave SECRETA. Apague-a, gere uma nova no Supabase e use a chave pública.');
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.get('type') === 'recovery' && hash.get('access_token')) { authScreen('reset', '', hash.get('access_token')); return false; }
    if (!Auth.user()) { authScreen('login'); return false; }
    await DB.open('painel-corpo-nuvem-' + Auth.user().id, true);
    $('#logout').hidden = $('#syncbadge').hidden = false;
    $('#logout').onclick = async () => {
      const pending = (await DB.all('outbox')).length + (await DB.all('conflicts')).length;
      if (!confirm(pending ? `Há ${pending} mudança(s) ainda não confirmada(s) no servidor. Sair mesmo assim? Elas ficam guardadas neste aparelho até você entrar de novo.` : 'Sair da conta neste aparelho?')) return;
      const id = Auth.user().id;
      await Auth.logout();
      if (!pending) { DB.close(); indexedDB.deleteDatabase('painel-corpo-nuvem-' + id); }
      location.reload();
    };
    $('#syncbadge').onclick = panel;
    return true;
  }
  async function firstSync() {
    let lost = false;
    Sync.onAuthLost = () => { lost = true; authScreen('login', 'Sua sessão expirou. Entre novamente: nada do que está pendente foi perdido.'); };
    Sync.subscribe(badge);
    const ok = await Sync.start();
    if (lost) return;
    const seen = await DB.get('meta', 'seq');
    if (!seen) throw new Error('Na primeira abertura é preciso estar conectado ao servidor. ' + (Sync.status().detail || ''));
    Sync.onChange = async ({ sent }) => {
      await App.reload(); App.render(); await markPending();
      if (sent && Sync.status().state === 'synced') toast('✔ Confirmado no servidor.');
    };
    await App.reload();
    const emptyServer = seen.value === 0;
    let legacy = null;
    try { legacy = await DB.readLegacy(); } catch (e) { toast('Não consegui ler os dados antigos: ' + e.message, true); }
    if (legacy && !localStorage.getItem(flag())) {
      if (ok) await migrate(legacy, 'dados deste navegador', true);
    }
    // conta nova e sem nada para migrar: configuração inicial do projeto
    const hasSeed = (await DB.all('exercises')).length > 0;
    if (ok && !hasSeed && emptyServer) { await DB.writeAll(SEED.data, false); await App.reload(); App.render(); }
  }
  window.Cloud = { start, firstSync, authScreen, markPending, migrate };
})();
