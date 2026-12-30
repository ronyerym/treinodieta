/* database.js — IndexedDB. Modo local: banco original 'painel-corpo'.
   Modo nuvem: cache por usuário + fila de envio (o servidor é a fonte oficial). */
(function () {
  'use strict';
  const LEGACY = 'painel-corpo', VERSION = 3;
  const STORES = ['exercises', 'workouts', 'foods', 'meals', 'goals', 'shortcuts', 'settings', 'body', 'cardio'];
  const CORE = STORES.slice(0, 7); // coleções que já existiam na primeira versão
  const SYNC_STORES = ['outbox', 'versions', 'conflicts', 'meta'];
  const SYNCED_SETTINGS = ['expectedMeals', 'bodyProfile'];
  let db, cloud = false;
  const keyOf = s => (s === 'settings' || SYNC_STORES.includes(s) ? 'key' : 'id');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const isSynced = (store, id) => store !== 'settings' || SYNCED_SETTINGS.includes(id) || String(id).startsWith('session:');
  // sem campos internos (_v) e com chaves em ordem, para comparar e enviar
  const clean = v => { const o = { ...v }; delete o._v; return o; };
  const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().filter(i => x[i] !== null && x[i] !== '' && x[i] !== undefined && i !== '_v').map(i => [i, x[i]])) : x));

  function open(name = LEGACY, isCloud = false) {
    cloud = isCloud;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(name, VERSION);
      req.onupgradeneeded = () => {
        (isCloud ? STORES.concat(SYNC_STORES) : STORES).forEach(s => {
          if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: keyOf(s) });
        });
      };
      req.onsuccess = () => { db = req.result; db.onversionchange = () => db.close(); resolve(); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Feche outras abas do painel e tente de novo.'));
    });
  }
  // lê os dados da versão anterior SEM alterar ou apagar nada
  function readLegacy() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(LEGACY);
      let absent = false;
      req.onupgradeneeded = () => { absent = true; req.transaction.abort(); };
      req.onerror = () => (absent ? resolve(null) : reject(req.error));
      req.onsuccess = () => {
        const old = req.result, data = {};
        if (!CORE.every(s => old.objectStoreNames.contains(s))) { old.close(); return resolve(null); }
        const present = STORES.filter(s => old.objectStoreNames.contains(s));
        const t = old.transaction(present, 'readonly');
        present.forEach(s => { const g = t.objectStore(s).getAll(); g.onsuccess = () => { data[s] = g.result; }; });
        t.oncomplete = () => { old.close(); resolve(data); };
        t.onerror = () => { old.close(); reject(t.error); };
      };
    });
  }
  function tx(stores, mode, work) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      let out;
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      t.onerror = t.onabort = () => reject(t.error || new Error('Falha ao gravar'));
      try { out = work(t); } catch (e) { t.abort(); reject(e); }
    });
  }
  const all = s => tx([s], 'readonly', t => t.objectStore(s).getAll());
  const get = (s, k) => tx([s], 'readonly', t => t.objectStore(s).get(k));

  // grava no cache e coloca na fila, na MESMA transação
  function change(t, store, id, value) {
    const os = t.objectStore(store);
    const sync = cloud && isSynced(store, id);
    if (!sync) { if (value) os.put(clean(value)); else os.delete(id); return; }
    const key = store + '|' + id, out = t.objectStore('outbox');
    const pending = out.get(key);
    pending.onsuccess = () => {
      const ver = t.objectStore('versions').get(key);
      ver.onsuccess = () => {
        const current = ver.result ? ver.result.v : 0;
        // base = versão que a pessoa estava vendo ao editar (protege contra sobrescrever algo mais novo)
        const base = pending.result ? pending.result.base : (value && value._v !== undefined ? value._v : current);
        out.put({ key, store, id, data: value ? clean(value) : null, base, op: uid(), at: Date.now() });
        if (value) os.put({ ...clean(value), _v: current }); else os.delete(id);
      };
    };
  }
  const changeStores = stores => (cloud ? [...new Set(stores.concat('outbox', 'versions'))] : stores);
  const changed = () => { if (cloud && window.Sync) window.Sync.schedule(); };

  const put = async (s, v) => { await tx(changeStores([s]), 'readwrite', t => change(t, s, v[keyOf(s)], v)); changed(); };
  const bulkPut = async (s, list) => { await tx(changeStores([s]), 'readwrite', t => list.forEach(v => change(t, s, v[keyOf(s)], v))); changed(); };
  const del = async (s, k) => { await tx(changeStores([s]), 'readwrite', t => change(t, s, k, null)); changed(); };
  // grava várias coleções de uma vez: ou entra tudo, ou nada muda
  async function writeAll(data, replace) {
    const before = {};
    for (const s of STORES) before[s] = await all(s);
    await tx(changeStores(STORES), 'readwrite', t => {
      STORES.forEach(s => {
        const k = keyOf(s), now = new Map(before[s].map(v => [v[k], v]));
        const keep = new Set((data[s] || []).map(v => v[k]));
        // backup antigo sem uma coleção nova não apaga o que existe nela
        if (replace && data[s]) before[s].forEach(v => { if (!keep.has(v[k])) change(t, s, v[k], null); });
        (data[s] || []).forEach(v => { const old = now.get(v[k]); if (!old || canon(old) !== canon(v)) { const n = clean(v); change(t, s, v[k], n); } });
      });
    });
    changed();
  }

  window.DB = { STORES, keyOf, open, readLegacy, all, get, put, bulkPut, del, writeAll, uid, tx, clean, canon, isSynced, isCloud: () => cloud, close: () => db && db.close() };
})();
