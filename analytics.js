/* analytics.js — cálculos puros (sem tela). Regras estatísticas, não é IA generativa. */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const date = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((date(b) - date(a)) / 86400000) + 1;
  const weekStart = s => addDays(s, -((date(s).getDay() + 6) % 7));
  const monthStart = s => s.slice(0, 8) + '01';
  const monthEnd = s => { const d = date(s); return iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)); };
  const inRange = (r, p) => r.date >= p.from && r.date <= p.to;
  const sum = (list, f) => list.reduce((a, x) => a + (f(x) || 0), 0);
  const uniq = list => [...new Set(list)];
  const pct = (now, before) => (before ? (now - before) / before * 100 : null);
  const br = (n, d = 0) => (n == null || !isFinite(n) ? '—' : n.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
  const dm = s => s.slice(8) + '/' + s.slice(5, 7);
  const dmy = s => dm(s) + '/' + s.slice(0, 4);

  function preset(name, today, custom) {
    const w = weekStart(today), m = monthStart(today), pm = addDays(m, -1);
    return ({
      hoje: { from: today, to: today }, ontem: { from: addDays(today, -1), to: addDays(today, -1) },
      '7d': { from: addDays(today, -6), to: today }, '30d': { from: addDays(today, -29), to: today },
      semana: { from: w, to: today }, semanaAnt: { from: addDays(w, -7), to: addDays(w, -1) },
      mes: { from: m, to: today }, mesAnt: { from: monthStart(pm), to: pm },
      custom: custom || { from: addDays(today, -29), to: today }
    })[name];
  }
  // período equivalente anterior (mesma quantidade de dias)
  function previous(name, p) {
    if (name === 'semana' || name === 'semanaAnt') return { from: addDays(p.from, -7), to: addDays(p.to, -7) };
    if (name === 'mes') {
      const from = monthStart(addDays(p.from, -1));
      const to = addDays(from, daysBetween(p.from, p.to) - 1), end = monthEnd(from);
      return { from, to: to > end ? end : to };
    }
    if (name === 'mesAnt') { const to = addDays(p.from, -1); return { from: monthStart(to), to }; }
    const n = daysBetween(p.from, p.to);
    return { from: addDays(p.from, -n), to: addDays(p.from, -1) };
  }

  /* ---------- TREINO ---------- */
  const multiplier = e => (e.implements || 1) * (e.unilateral ? 2 : 1);
  const volume = r => (r.measure === 'seg' ? 0 : r.reps.reduce((a, reps, i) => a + reps * r.loads[i], 0) * r.mult);
  const sets = r => r.reps.length;
  const totalReps = r => (r.measure === 'seg' ? 0 : sum(r.reps, x => x) * (r.unilateral ? 2 : 1));
  const maxLoad = r => Math.max(...r.loads);

  function training(list) {
    const byGroup = {};
    list.forEach(r => {
      const g = byGroup[r.group] || (byGroup[r.group] = { sets: 0, volume: 0, days: new Set() });
      g.sets += sets(r); g.volume += volume(r); g.days.add(r.date);
    });
    return {
      entries: list.length, days: uniq(list.map(r => r.date)).length,
      workouts: uniq(list.map(r => r.date + '|' + r.workout)).length,
      exercises: uniq(list.map(r => r.exerciseId)).length,
      sets: sum(list, sets), reps: sum(list, totalReps), volume: sum(list, volume),
      maxLoad: list.length ? Math.max(...list.map(maxLoad)) : null,
      maxLoadRec: list.slice().sort((a, b) => maxLoad(b) - maxLoad(a))[0], byGroup
    };
  }
  // uma linha por exercício e data: maior carga, repetições nessa carga, volume e RIR médio
  function sessions(list, exerciseId) {
    const map = {};
    list.filter(r => r.exerciseId === exerciseId).forEach(r => (map[r.date] = map[r.date] || []).push(r));
    return Object.keys(map).sort().map(d => {
      const rs = map[d], load = Math.max(...rs.map(maxLoad));
      const rirs = rs.filter(r => r.rir != null).map(r => r.rir);
      return {
        date: d, load,
        topReps: sum(rs, r => sum(r.reps.filter((_, i) => r.loads[i] === load), x => x)),
        reps: sum(rs, r => sum(r.reps, x => x)), volume: sum(rs, volume), sets: sum(rs, sets),
        rir: rirs.length ? sum(rirs, x => x) / rirs.length : null, name: rs[0].name
      };
    });
  }
  function records(list) {
    return uniq(list.map(r => r.exerciseId)).map(id => {
      const s = sessions(list, id);
      const best = s.reduce((a, b) => (b.load > a.load || (b.load === a.load && b.topReps > a.topReps) ? b : a));
      return { id, name: best.name, load: best.load, reps: best.topReps, date: best.date, measure: list.find(r => r.exerciseId === id).measure };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }
  function evolution(list, p) {
    return uniq(list.map(r => r.exerciseId)).map(id => {
      const s = sessions(list.filter(r => inRange(r, p)), id);
      if (s.length < 2 || !s[0].load) return null;
      const a = s[0], b = s[s.length - 1];
      return { name: b.name, from: a.load, to: b.load, pct: pct(b.load, a.load) };
    }).filter(Boolean).sort((a, b) => b.pct - a.pct);
  }
  // compara a última sessão de cada exercício na semana com a última anterior à semana
  function progression(all, week) {
    const out = { loadUp: [], loadDown: [], repsUp: [], flat: [], fresh: [], prs: [], stalled: [] };
    uniq(all.filter(r => inRange(r, week)).map(r => r.exerciseId)).forEach(id => {
      const s = sessions(all.filter(r => r.date <= week.to), id);
      const cur = s[s.length - 1], before = s.filter(x => x.date < week.from);
      if (!before.length) { out.fresh.push(cur.name); return; }
      const prev = before[before.length - 1];
      const rirTxt = cur.rir != null && prev.rir != null ? `, RIR ${br(prev.rir, 1)} → ${br(cur.rir, 1)}` : '';
      const txt = `${cur.name}: ${br(prev.load, 1)} kg × ${prev.topReps} → ${br(cur.load, 1)} kg × ${cur.topReps}${rirTxt}`;
      if (cur.load > prev.load) out.loadUp.push(txt);
      else if (cur.load < prev.load) out.loadDown.push(txt);
      else if (cur.topReps > prev.topReps) out.repsUp.push(txt);
      else out.flat.push(txt);
      const best = before.reduce((a, b) => (b.load > a.load || (b.load === a.load && b.topReps > a.topReps) ? b : a));
      const inWeek = s.filter(x => x.date >= week.from);
      if (inWeek.some(x => x.load > best.load || (x.load === best.load && x.topReps > best.topReps))) out.prs.push(txt);
      if (s.length >= 4) {
        const last = s.slice(-3), base = s[s.length - 4];
        if (last.every(x => x.load < base.load || (x.load === base.load && x.topReps <= base.topReps))) out.stalled.push(cur.name);
      }
    });
    return out;
  }

  /* ---------- ALIMENTAÇÃO ---------- */
  const KEYS = ['kcal', 'prot', 'carb', 'fat', 'fib'];
  const isNum = v => typeof v === 'number' && isFinite(v);
  function nutrients(food, qty, unit) {
    const base = unit === 'un' && food.unit !== 'un' ? qty * food.unitG : qty;
    const out = {};
    KEYS.forEach(k => { out[k] = isNum(food[k]) ? base / food.ref * food[k] : null; });
    return out;
  }
  function totals(list) {
    const t = { incomplete: 0, n: list.length };
    KEYS.forEach(k => { t[k] = sum(list, r => r.n[k]); });
    t.incomplete = list.filter(r => KEYS.some(k => r.n[k] == null)).length;
    return t;
  }
  function byDay(list) {
    const map = {};
    list.forEach(r => (map[r.date] = map[r.date] || []).push(r));
    return Object.keys(map).sort().map(d => Object.assign({ date: d, meals: uniq(map[d].map(r => r.meal)) }, totals(map[d])));
  }
  function goalFor(goals, day) {
    const s = goals.slice().sort((a, b) => a.effective.localeCompare(b.effective));
    return s.filter(g => g.effective <= day).pop() || s[0];
  }
  // médias consideram só os dias com registro (ausência de registro ≠ consumo zero)
  function nutritionSummary(list, goals, p, expected) {
    const days = byDay(list.filter(r => inRange(r, p)));
    const avg = {};
    KEYS.forEach(k => { avg[k] = days.length ? sum(days, d => d[k]) / days.length : null; });
    const complete = days.filter(d => expected.every(m => d.meals.includes(m)));
    return {
      days, avg, logged: days.length, complete: complete.length,
      kcalOk: complete.filter(d => Math.abs(d.kcal / goalFor(goals, d.date).kcal - 1) <= 0.1).length,
      protOk: complete.filter(d => d.prot >= goalFor(goals, d.date).prot * 0.9).length
    };
  }

  /* ---------- GASTO ENERGÉTICO (estimativas transparentes) ----------
     Valores MET vêm do 2024 Adult Compendium: musculação com múltiplos exercícios
     3,5 MET; agachamento/terra 5,0 MET; musculação vigorosa 6,0 MET; corrida
     usa a categoria por velocidade/ritmo. Nunca se converte volume de carga em kcal. */
  const MET = { strengthModerate: 3.5, strengthCompound: 5.0, strengthVigorous: 6.0, walk: 3.5, bike: 7.5 };
  const kcalMin = (met, weight) => met * 3.5 * weight / 200;
  const paceToMin = pace => { const m = String(pace || '').match(/^(\d{1,2}):([0-5]\d)$/); return m ? Number(m[1]) + Number(m[2]) / 60 : null; };
  const minToPace = min => { if (!(min > 0)) return ''; const whole = Math.floor(min), sec = Math.round((min - whole) * 60); return `${String(whole + (sec === 60 ? 1 : 0)).padStart(2, '0')}:${String(sec === 60 ? 0 : sec).padStart(2, '0')}`; };
  function strengthDuration(r, opts = {}) {
    if (Number(r.durationMin) > 0) return { minutes: Number(r.durationMin), method: 'Tempo informado pelo usuário', confidence: 'alta' };
    const reps = sum(r.reps || [], x => x), setsN = (r.reps || []).length;
    const secondsPerRep = Number(opts.secondsPerRep) > 0 ? Number(opts.secondsPerRep) : 4;
    const rest = Number(r.restSec) >= 0 ? Number(r.restSec) : Number(opts.defaultRestSec) || 75;
    const minutes = (reps * secondsPerRep + Math.max(0, setsN - 1) * rest) / 60;
    return { minutes, method: `Estimativa: ${secondsPerRep}s/repetição + ${rest}s de intervalo`, confidence: 'moderada' };
  }
  function strengthEnergy(r, weight, opts = {}) {
    const w = Number(weight) > 0 ? Number(weight) : null;
    const duration = strengthDuration(r, opts);
    if (!w || !(duration.minutes > 0)) return { kcal: null, met: null, durationMin: duration.minutes, method: duration.method, confidence: 'baixa' };
    const intensity = String(r.intensity || '').toLowerCase();
    const compound = /agach|terra|levantamento|circuito/.test(String(r.name || '').toLowerCase());
    const met = intensity === 'vigoroso' || intensity === 'alto' ? MET.strengthVigorous : compound ? MET.strengthCompound : MET.strengthModerate;
    return { kcal: kcalMin(met, w) * duration.minutes, met, durationMin: duration.minutes, method: `MET ${met} · fórmula MET × 3,5 × peso ÷ 200 × duração`, confidence: duration.confidence };
  }
  function cardioDuration(distance, pace) { const p = paceToMin(pace); return p && Number(distance) > 0 ? Number(distance) * p : null; }
  function cardioMET(modality, speedKmh, intensity) {
    const m = String(modality || '').toLowerCase(), s = Number(speedKmh) || 0;
    if (m.includes('corr') || m.includes('jog')) {
      if (s >= 14.5) return 12.8; if (s >= 12.1) return 11.5; if (s >= 10.8) return 10.5; if (s >= 9.7) return 9.8; if (s >= 8.4) return 8.5; return 7.0;
    }
    if (m.includes('camin')) return s >= 6.4 ? 5.0 : 3.5;
    if (m.includes('bicic')) return intensity === 'vigoroso' ? 10.0 : 7.5;
    return intensity === 'vigoroso' ? 7.5 : 5.0;
  }
  function cardioEnergy(r, weight) {
    const duration = Number(r.durationMin) > 0 ? Number(r.durationMin) : cardioDuration(r.distanceKm, r.paceMinKm);
    const speed = Number(r.speedKmh) > 0 ? Number(r.speedKmh) : (duration > 0 ? Number(r.distanceKm) / (duration / 60) : 0);
    const met = cardioMET(r.modality, speed, r.intensity);
    return { durationMin: duration, speedKmh: speed, met, kcal: Number(weight) > 0 && duration > 0 ? kcalMin(met, Number(weight)) * duration : null, method: `Compendium 2024 · MET ${met} · fórmula MET × 3,5 × peso ÷ 200 × duração`, confidence: duration > 0 && Number(weight) > 0 ? 'moderada' : 'baixa' };
  }
  function activitySummary(dateISO, workouts, cardio, weight) {
    const w = workouts.filter(r => r.date === dateISO), c = cardio.filter(r => r.date === dateISO);
    const strengthKcal = sum(w, r => Number(r.caloriesEstimated) || 0), cardioKcal = sum(c, r => Number(r.caloriesUsed) || 0);
    return { date: dateISO, strengthKcal, cardioKcal, totalKcal: strengthKcal + cardioKcal,
      durationMin: sum(w, r => Number(r.durationMin) || 0) + sum(c, r => Number(r.durationMin) || 0),
      sessions: uniq(w.map(r => r.date + '|' + r.workout)).length + c.length,
      distanceKm: sum(c, r => Number(r.distanceKm) || 0), workouts: w, cardio: c };
  }
  function activityRangeSummary(workouts, cardio, p) {
    const days = {}; [...workouts, ...cardio].filter(r => inRange(r, p)).forEach(r => (days[r.date] = true));
    return Object.keys(days).sort().map(d => activitySummary(d, workouts, cardio, null));
  }

  root.A = { iso, date, addDays, daysBetween, weekStart, monthStart, monthEnd, inRange, sum, uniq, pct, br, dm, dmy, preset, previous,
    multiplier, volume, sets, totalReps, maxLoad, training, sessions, records, evolution, progression,
    KEYS, nutrients, totals, byDay, goalFor, nutritionSummary, MET, kcalMin, paceToMin, minToPace,
    strengthDuration, strengthEnergy, cardioDuration, cardioMET, cardioEnergy, activitySummary, activityRangeSummary };
  if (typeof module !== 'undefined') module.exports = root.A;
})(typeof window !== 'undefined' ? window : globalThis);
