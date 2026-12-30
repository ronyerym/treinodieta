/* export.js — CSV, backup JSON, restauração e validação */
(function (root) {
  'use strict';
  const TRAIN = ['data', 'treino', 'exercicio', 'grupo', 'cargas_kg', 'repeticoes', 'rir', 'multiplicador', 'unidade', 'observacoes'];
  const CARDIO = ['data', 'modalidade', 'distancia_km', 'ritmo_min_km', 'duracao_min', 'velocidade_kmh', 'calorias_manuais', 'calorias_estimadas', 'calorias_usadas', 'fonte_calorias', 'observacoes'];
  const FOOD = ['data', 'horario', 'refeicao', 'alimento', 'quantidade', 'unidade', 'kcal', 'proteina_g', 'carboidrato_g', 'gordura_g', 'fibra_g', 'observacoes'];
  const cell = v => {
    let s = v == null ? '' : String(v);
    if (typeof v === 'number') s = String(Math.round(v * 100) / 100).replace('.', ',');
    else if (/^[=+\-@]/.test(s)) s = "'" + s; // evita fórmulas ao abrir no Excel
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const toCSV = (head, rows) => '\ufeff' + [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n');
  function parseCSV(text) {
    const rows = [[]]; let v = '', q = false;
    text = text.replace(/^\ufeff/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
      else if (c === '"') q = true;
      else if (c === ';') { rows[rows.length - 1].push(v); v = ''; }
      else if (c === '\n') { rows[rows.length - 1].push(v); v = ''; rows.push([]); }
      else if (c !== '\r') v += c;
    }
    rows[rows.length - 1].push(v);
    const head = rows.shift().map(h => h.trim().toLowerCase());
    return { head, rows: rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').replace(/^'(?=[=+\-@])/, '').trim()]))) };
  }
  const trainingRows = list => list.map(r => [r.date, r.workout, r.name, r.group, r.loads.map(x => String(x).replace('.', ',')).join('/'), r.reps.join('/'), r.rir, r.mult, r.measure, r.notes]);
  const foodRows = list => list.map(r => [r.date, r.time, r.meal, r.name, r.qty, r.unit, r.n.kcal, r.n.prot, r.n.carb, r.n.fat, r.n.fib, r.notes]);
  const cardioRows = list => list.map(r => [r.date, r.modality, r.distanceKm, r.paceMinKm, r.durationMin, r.speedKmh, r.caloriesManual, r.caloriesEstimated, r.caloriesUsed, r.calorieSource, r.notes]);

  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isNum = v => typeof v === 'number' && isFinite(v) && v >= 0;
  const optNum = v => v == null || isNum(v);
  const str = v => typeof v === 'string';
  const rules = {
    exercises: r => str(r.id) && str(r.name) && str(r.group) && isNum(r.implements),
    workouts: r => str(r.id) && isDate(r.date) && str(r.name) && str(r.group) && Array.isArray(r.reps) && Array.isArray(r.loads) && r.reps.length > 0 && r.reps.length === r.loads.length && r.reps.every(isNum) && r.loads.every(isNum) && isNum(r.mult) && optNum(r.rir),
    cardio: r => str(r.id) && isDate(r.date) && str(r.modality) && isNum(r.distanceKm) && r.distanceKm > 0 && isNum(r.durationMin) && r.durationMin > 0 && optNum(r.caloriesUsed),
    foods: r => str(r.id) && str(r.name) && isNum(r.ref) && r.ref > 0 && ['kcal', 'prot', 'carb', 'fat', 'fib'].every(k => optNum(r[k])),
    meals: r => str(r.id) && isDate(r.date) && str(r.name) && str(r.meal) && isNum(r.qty) && r.n && ['kcal', 'prot', 'carb', 'fat', 'fib'].every(k => optNum(r.n[k])),
    goals: r => str(r.id) && isDate(r.effective) && ['kcal', 'prot', 'carb', 'fat', 'fib', 'freq', 'sets', 'weight', 'bf'].every(k => isNum(r[k])),
    shortcuts: r => str(r.id) && str(r.name) && Array.isArray(r.items) && r.items.every(i => str(i.foodId) && isNum(i.qty)),
    settings: r => str(r.key),
    body: r => str(r.id) && isDate(r.date) && isNum(r.weight) && r.weight > 0 && isNum(r.bmi) && isNum(r.bf) && r.bf < 100 && isNum(r.muscle) && r.muscle <= 100
  };
  function validateBackup(obj) {
    if (!obj || obj.app !== 'painel-corpo' || !obj.data) throw new Error('Este arquivo não é um backup deste painel.');
    Object.keys(rules).forEach(s => {
      if ((s === 'body' || s === 'cardio') && obj.data[s] === undefined) return; // compatibilidade com backups anteriores às novas coleções
      if (!Array.isArray(obj.data[s])) throw new Error(`Backup incompleto: falta "${s}".`);
      const bad = obj.data[s].findIndex(r => !r || !rules[s](r));
      if (bad >= 0) throw new Error(`Registro inválido em "${s}" (posição ${bad + 1}). Nada foi alterado.`);
    });
    if (!obj.data.goals.length) throw new Error('Backup sem metas. Nada foi alterado.');
    return obj.data;
  }
  root.Export = { TRAIN, FOOD, CARDIO, toCSV, parseCSV, trainingRows, foodRows, cardioRows, download, validateBackup, isDate };
  if (typeof module !== 'undefined') module.exports = root.Export;
})(typeof window !== 'undefined' ? window : globalThis);
