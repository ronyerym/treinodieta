/* sync.js — envia a fila, baixa mudanças, tempo real e estado da conexão.
   "Sincronizado" só aparece depois que o servidor confirma. */
(function () {
  'use strict';
  let running = false, again = false, timer = null, state = 'connecting', detail = '', lastSync = null, ws = null, beat = null, ref = 0, started = false, pendingCount = 0, conflictCount = 0, live = false;
  const listeners = [];
  const emit = () => listeners.forEach(f => f(status()));
  const status = () => ({ state, detail, lastSync, pending: pendingCount, conflicts: conflictCount, live });
  const set = (s, d = '') => { state = s; detail = d; emit(); };

  async function rpc(name, body) {
    try { return await Auth.call('/rest/v1/rpc/' + name, body, { token: await Auth.token() }); }
    catch (e) {
      if (e.status !== 401) throw e;
      return Auth.call('/rest/v1/rpc/' + name, body, { token: await Auth.token(true) });
    }
  }
  async function counts() {
    pendingCount = (await DB.all('outbox')).length;
    conflictCount = (await DB.all('conflicts')).length;
  }

  let schemaVersion = 0;
  // o banco antigo descartaria em silêncio o que ele não conhece: esses itens esperam a atualização
  const needsV3 = o => o.data && (o.store === 'cardio' || (o.store === 'workouts' && (o.data.dur != null || o.data.rest != null || !!o.data.effort)));
  async function push() {
    let sent = 0, refused = 0;
    const held = new Set(); // itens que o banco ainda não sabe guardar ficam na fila
    if (schemaVersion < 3 && (await DB.all('outbox')).some(needsV3)) {
      schemaVersion = (await rpc('sync_pull', { p_since: 9e15, p_limit: 1 })).v || 2;
      if (schemaVersion < 3) (await DB.all('outbox')).filter(needsV3).forEach(o => held.add(o.key));
    }
    for (;;) {
      const queue = (await DB.all('outbox')).filter(o => !held.has(o.key)).sort((a, b) => a.at - b.at).slice(0, 50);
      if (!queue.length) {
        if (held.size) throw new Error('O banco na nuvem está desatualizado: execute supabase/schema.sql no SQL Editor do Supabase. Os registros novos estão guardados neste aparelho, aguardando envio.');
        return { sent, refused };
      }
      const results = await rpc('sync_push', { p_ops: queue.map(o => ({ key: o.key, op_id: o.op, store: o.store, id: o.id, data: o.data, base_version: o.base })) });
      for (const r of results) {
        const o = queue.find(x => x.key === r.key);
        if (!o) continue;
        if ((o.store === 'body' || o.store === 'cardio') && r.status === 'error' && /sync_state_store_check|case not found/i.test(r.message || '')) { held.add(o.key); continue; }
        const now = await DB.get('outbox', o.key);
        await DB.tx([o.store, 'outbox', 'versions', 'conflicts'], 'readwrite', t => {
          if (r.status === 'ok') {
            sent++;
            t.objectStore('versions').put({ key: o.key, v: r.version });
            if (now && now.op === o.op) {
              t.objectStore('outbox').delete(o.key);
              if (o.data) t.objectStore(o.store).put({ ...o.data, _v: r.version });
            } else if (now) t.objectStore('outbox').put({ ...now, base: r.version }); // editado enquanto enviava
          } else {
            refused++; // a tela precisa ser redesenhada com a versão do servidor
            // conflito ou recusa: guarda a sua versão para você decidir; nada é perdido em silêncio
            const mine = now || o;
            t.objectStore('conflicts').put({ key: o.key, store: o.store, id: o.id, mine: mine.data, server: r.status === 'conflict' ? r.server : undefined, version: r.version, error: r.message || null, at: Date.now() });
            t.objectStore('outbox').delete(o.key);
            if (r.status === 'conflict') {
              t.objectStore('versions').put({ key: o.key, v: r.version });
              if (r.server) t.objectStore(o.store).put({ ...r.server, _v: r.version }); else t.objectStore(o.store).delete(o.id);
            } else if (!o.base) t.objectStore(o.store).delete(o.id);
          }
        });
      }
    }
  }
  async function pull() {
    let changed = 0;
    let since = ((await DB.get('meta', 'seq')) || { value: 0 }).value;
    for (;;) {
      const r = await rpc('sync_pull', { p_since: since, p_limit: 500 });
      for (const c of r.changes) {
        const key = c.store + '|' + c.id;
        if (await DB.get('outbox', key)) continue; // há mudança local pendente: o envio decide
        const have = await DB.get('versions', key);
        if (have && have.v >= c.version) continue;
        await DB.tx([c.store, 'versions'], 'readwrite', t => {
          t.objectStore('versions').put({ key, v: c.version });
          if (c.data) t.objectStore(c.store).put({ ...c.data, _v: c.version }); else t.objectStore(c.store).delete(c.id);
        });
        changed++;
      }
      since = r.seq;
      await DB.tx(['meta'], 'readwrite', t => { t.objectStore('meta').put({ key: 'seq', value: since }); });
      if (!r.more) return changed;
    }
  }

  async function run() {
    if (!started) return false;
    if (running) { again = true; return false; }
    running = true;
    let ok = false;
    try {
      const work = async () => {
        await counts();
        if (!navigator.onLine) { set('offline'); return; }
        set('syncing');
        let sent = 0, got = 0;
        do { again = false; const p = await push(); sent += p.sent; got += p.refused + await pull(); } while (again);
        lastSync = new Date();
        await DB.tx(['meta'], 'readwrite', t => { t.objectStore('meta').put({ key: 'lastSync', value: lastSync.toISOString() }); });
        await counts();
        ok = pendingCount === 0;
        set(ok ? 'synced' : 'syncing');
        if ((sent || got) && window.Sync.onChange) await window.Sync.onChange({ sent, got });
      };
      // uma aba de cada vez envia a fila
      if (navigator.locks) await navigator.locks.request('painel-sync', work); else await work();
    } catch (e) {
      await counts().catch(() => {});
      if (e.status === 401) { set('error', e.message); if (window.Sync.onAuthLost) window.Sync.onAuthLost(); }
      else if (e.status === 0) set(navigator.onLine ? 'error' : 'offline', e.message);
      else set('error', e.message);
      if (window.Sync.onChange) await window.Sync.onChange({ sent: 0, got: 0 });
    }
    running = false;
    if (again && ok) schedule();
    return ok;
  }
  function schedule(ms = 150) { clearTimeout(timer); timer = setTimeout(run, ms); counts().then(emit).catch(() => {}); }

  // tempo real (Supabase Realtime): qualquer mudança no contador do usuário dispara uma sincronização
  async function realtime() {
    if (!started || (ws && ws.readyState <= 1) || !navigator.onLine) return;
    let token; try { token = await Auth.token(); } catch (e) { return; }
    try { ws = new WebSocket(Auth.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(Auth.key) + '&vsn=1.0.0'); } catch (e) { return; }
    const send = (topic, event, payload) => ws.readyState === 1 && ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref), join_ref: '1' }));
    ws.onopen = () => {
      send('realtime:painel', 'phx_join', { config: { postgres_changes: [{ event: '*', schema: 'public', table: 'sync_counter' }] }, access_token: token });
      let last = token;
      clearInterval(beat);
      beat = setInterval(async () => {
        send('phoenix', 'heartbeat', {});
        try { const t = await Auth.token(); if (t !== last) { last = t; send('realtime:painel', 'access_token', { access_token: t }); } } catch (e) { /* o ciclo de sincronização trata */ }
      }, 25000);
    };
    ws.onmessage = m => {
      try {
        const msg = JSON.parse(m.data);
        if (msg.event === 'postgres_changes') schedule(300);
        else if (msg.event === 'phx_reply' && msg.topic === 'realtime:painel') { live = msg.payload.status === 'ok'; emit(); }
      } catch (e) { /* ignora */ }
    };
    ws.onclose = () => { clearInterval(beat); live = false; emit(); };
    ws.onerror = () => {}; // a consulta periódica cobre a falta do tempo real
  }

  async function start() {
    started = true;
    const meta = await DB.get('meta', 'lastSync'); if (meta) lastSync = new Date(meta.value);
    addEventListener('online', () => { schedule(); realtime(); });
    addEventListener('offline', () => set('offline'));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { schedule(); realtime(); } });
    // consulta periódica: garantia caso o tempo real falhe
    setInterval(() => { if (!document.hidden) { run(); realtime(); } }, 15000);
    realtime();
    return run();
  }

  async function resolve(key, keepMine) {
    const c = await DB.get('conflicts', key);
    if (!c) return;
    if (keepMine) {
      if (c.mine) await DB.put(c.store, { ...c.mine, _v: c.version }); else await DB.del(c.store, c.id);
    }
    await DB.tx(['conflicts'], 'readwrite', t => { t.objectStore('conflicts').delete(key); });
    await counts(); emit();
    schedule();
  }
  window.Sync = { start, run, schedule, status, resolve, pull: rpc, subscribe: f => { listeners.push(f); f(status()); }, onChange: null, onAuthLost: null };
})();
