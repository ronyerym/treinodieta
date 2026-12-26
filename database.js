/* database.js — persistência local em IndexedDB */
(function () {
  'use strict';
  const NAME = 'painel-corpo', VERSION = 1;
  const STORES = ['exercises', 'workouts', 'foods', 'meals', 'goals', 'shortcuts', 'settings'];
  let db;
  const keyOf = s => (s === 'settings' ? 'key' : 'id');

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        // Novas versões: aumentar VERSION e criar apenas o que faltar (os dados são preservados)
        STORES.forEach(s => {
          if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: keyOf(s) });
        });
      };
      req.onsuccess = () => { db = req.result; db.onversionchange = () => db.close(); resolve(); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Feche outras abas do painel e tente de novo.'));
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
  window.DB = {
    STORES, keyOf, open,
    all: s => tx([s], 'readonly', t => t.objectStore(s).getAll()),
    put: (s, v) => tx([s], 'readwrite', t => { t.objectStore(s).put(v); }),
    bulkPut: (s, list) => tx([s], 'readwrite', t => { list.forEach(v => t.objectStore(s).put(v)); }),
    del: (s, k) => tx([s], 'readwrite', t => { t.objectStore(s).delete(k); }),
    // grava tudo numa única transação: ou entra tudo, ou nada muda
    writeAll: (data, replace) => tx(STORES, 'readwrite', t => {
      STORES.forEach(s => {
        const os = t.objectStore(s);
        if (replace) os.clear();
        (data[s] || []).forEach(v => os.put(v));
      });
    }),
    uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
  };
})();
