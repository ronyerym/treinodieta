/* energy.js — estimativas de gasto energético (cálculos puros, sem tela).
   kcal/min = MET × 3,5 × peso(kg) / 200. MET: 2024 Adult Compendium of Physical Activities (pacompendium.com). */
(function (root) {
  'use strict';
  const A = root.A || (typeof require !== 'undefined' ? require('./analytics.js') : null);
  const DEF = { age: 44, sex: 'M', factor: 1.3, spr: 3, rest: 90, effort: 'moderado' };
  const EFFORTS = ['leve', 'moderado', 'vigoroso'];
  const TYPES = { corrida: 'Corrida', caminhada: 'Caminhada', bicicleta: 'Bicicleta', outra: 'Outra' };
  const ROUTES = { rua: 'Rua', esteira: 'Esteira', pista: 'Pista', outro: 'Outro' };

  // código: [MET, descrição]
  const STRENGTH = {
    '02054': [3.5, 'musculação, vários exercícios, 8–15 repetições'],
    '02050': [6.0, 'musculação/pesos livres, esforço vigoroso'],
    '02052': [5.0, 'agachamento e levantamento terra'],
    '02056': [3.0, 'exercícios com peso corporal, geral'],
    '02057': [6.5, 'exercícios com peso corporal, alta intensidade']
  };
  // [mph mínima, mph máxima, MET, código]
  const BANDS = {
    corrida: [[2.6, 3.7, 3.3, '12026'], [4, 4.2, 6.5, '12028'], [4.3, 4.8, 7.8, '12029'], [5, 5.2, 8.5, '12030'], [5.5, 5.8, 9, '12045'], [6, 6.3, 9.3, '12050'], [6.7, 6.7, 10.5, '12060'], [7, 7, 11, '12070'], [7.5, 7.5, 11.8, '12080'], [8, 8, 12, '12090'], [8.6, 8.6, 12.5, '12100'], [9, 9, 13, '12110'], [9.3, 10, 14.8, '12115'], [11, 11, 16.8, '12130'], [12, 12, 18.5, '12132'], [13, 13, 19.8, '12134'], [14, 14, 23, '12135']],
    caminhada: [[0, 1.9, 2.3, '17151'], [2, 2.4, 2.8, '17152'], [2.8, 3.4, 3.8, '17190'], [3.5, 3.9, 4.8, '17200'], [4, 4.4, 5.5, '17220'], [4.5, 4.9, 7, '17230'], [5, 5.5, 8.5, '17231']],
    bicicleta: [[0, 5.5, 3.5, '01018'], [9.4, 9.4, 5.8, '01019'], [10, 11.9, 6.8, '01020'], [12, 13.9, 8, '01030'], [14, 15.9, 10, '01040'], [16, 19, 12, '01050'], [20, 30, 16.8, '01060']]
  };
  const kcal = (met, kg, min) => met * 3.5 * kg / 200 * min;
  const params = p => Object.assign({}, DEF, p || {});

  // peso válido na data: último registro corporal até aquele dia; sem registro, o peso de referência
  function weightOn(body, date, ref) {
    const list = (body || []).filter(b => b.date <= date).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
    const b = list[list.length - 1];
    return b ? { kg: b.weight, from: b.date } : { kg: ref, from: null };
  }

  /* ---------- MUSCULAÇÃO ---------- */
  const workSeconds = r => r.reps.reduce((a, x) => a + x, 0) * (r.unilateral ? 2 : 1);
  function estimateMinutes(r, p) {
    const secs = workSeconds(r) * (r.measure === 'seg' ? 1 : p.spr) + r.reps.length * (r.rest ?? p.rest);
    return secs / 60;
  }
  function strengthMet(r, p) {
    const effort = r.effort || p.effort, body = r.loads.every(x => x === 0);
    let code;
    if (body) code = effort === 'vigoroso' ? '02057' : '02056';
    else if (effort === 'vigoroso') code = '02050';
    else if (/agachamento|terra|stiff/i.test(r.name)) code = '02052';
    else code = '02054';
    return { code, met: STRENGTH[code][0], label: STRENGTH[code][1], effort, specific: code === '02052' };
  }
  /* Uma linha por exercício. Com duração real da sessão (data), os tempos estimados são
     proporcionalmente ajustados a ela, para a soma dos exercícios ser igual ao total da sessão. */
  function strength(list, opt) {
    const p = params(opt.params), rows = [], byDate = {};
    list.forEach(r => (byDate[r.date] = byDate[r.date] || []).push(r));
    Object.keys(byDate).sort().forEach(date => {
      const rs = byDate[date], w = weightOn(opt.body, date, opt.ref);
      const base = rs.map(r => (r.dur > 0 ? r.dur : estimateMinutes(r, p)));
      const planned = base.reduce((a, x) => a + x, 0);
      const real = opt.sessions && opt.sessions[date] > 0 ? opt.sessions[date] : null;
      rs.forEach((r, i) => {
        const m = strengthMet(r, p), min = real ? base[i] * real / planned : base[i];
        const source = real ? 'sessão real (rateio)' : r.dur > 0 ? 'informado' : 'estimado';
        rows.push({ rec: r, date, min, source, planned: base[i], met: m.met, code: m.code, label: m.label, effort: m.effort, kg: w.kg, weightFrom: w.from, kcal: kcal(m.met, w.kg, min), confidence: source === 'informado' && m.specific ? 'média' : source === 'estimado' ? 'baixa' : 'média-baixa' });
      });
    });
    return rows;
  }

  /* ---------- CARDIO ---------- */
  const parsePace = s => {
    const m = /^\s*(\d{1,2}):([0-5]\d)\s*$/.exec(String(s));
    const v = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
    return v > 0 ? v : NaN;
  };
  const fmtPace = sec => { if (!(sec > 0)) return '—'; const t = Math.round(sec); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const fmtDur = min => { if (!(min > 0)) return '—'; const t = Math.round(min * 60), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + 'h ' : '') + String(m).padStart(h ? 2 : 1, '0') + 'min' + (s ? ' ' + String(s).padStart(2, '0') + 's' : ''); };
  const duration = (km, pace) => km * pace / 60;
  const speed = (km, min) => (km > 0 && min > 0 ? km / (min / 60) : null);
  function cardioMet(type, kmh) {
    const bands = BANDS[type];
    if (!bands || !(kmh > 0)) return null;
    const mph = Math.round(kmh / 1.609344 * 10) / 10;
    let best = null, dist = Infinity;
    bands.forEach(b => { const d = mph < b[0] ? b[0] - mph : mph > b[1] ? mph - b[1] : 0; if (d < dist - 1e-9) { dist = d; best = b; } });
    return { met: best[2], code: best[3], mph, exact: dist < 1e-9 };
  }
  // estimativa MET, valor manual e qual dos dois entra na consolidação diária (nunca os dois)
  function cardio(r, opt) {
    const w = weightOn(opt.body, r.date, opt.ref), m = cardioMet(r.type, r.speed);
    const est = m && r.dur > 0 ? kcal(m.met, w.kg, r.dur) : null;
    const manual = r.kcal > 0 ? r.kcal : null;
    let source = r.use === 'estimate' && est != null ? 'estimativa' : manual != null ? 'manual' : est != null ? 'estimativa' : null;
    const used = source === 'manual' ? manual : source === 'estimativa' ? est : null;
    return { est, manual, used, source, diff: est != null && manual != null ? manual - est : null, met: m && m.met, code: m && m.code, exact: m && m.exact, mph: m && m.mph, kg: w.kg, weightFrom: w.from, confidence: est == null ? null : m.exact ? 'média' : 'baixa' };
  }

  /* ---------- CONSOLIDAÇÃO ---------- */
  function daily(workouts, cardios, opt) {
    const map = {};
    const day = d => map[d] || (map[d] = { date: d, strength: 0, cardio: 0, strengthMin: 0, cardioMin: 0, sessions: {}, cardioN: 0, km: 0, volume: 0, netKcal: 0, manualN: 0, estN: 0, noKcal: 0 });
    strength(workouts, opt).forEach(x => {
      const d = day(x.date);
      d.strength += x.kcal; d.strengthMin += x.min; d.sessions[x.rec.workout] = 1; d.volume += A.volume(x.rec);
      d.netKcal += kcal(x.met - 1, x.kg, x.min);
    });
    cardios.forEach(r => {
      const c = cardio(r, opt), d = day(r.date);
      d.cardioN++; d.km += r.km || 0; d.cardioMin += r.dur || 0;
      if (c.used == null) d.noKcal++;
      else {
        d.cardio += c.used; if (c.source === 'manual') d.manualN++; else d.estN++;
        d.netKcal += Math.max(0, c.used - kcal(1, c.kg, r.dur || 0)); // desconta o repouso do mesmo intervalo
      }
    });
    return Object.keys(map).sort().map(k => { const d = map[k]; d.strengthN = Object.keys(d.sessions).length; delete d.sessions; d.total = d.strength + d.cardio; d.min = d.strengthMin + d.cardioMin; return d; });
  }
  // gasto diário total estimado: Mifflin-St Jeor × fator de atividade fora do treino + exercício líquido
  function tdee(kg, heightM, p, netExercise) {
    const q = params(p);
    const bmr = 10 * kg + 6.25 * heightM * 100 - 5 * q.age + (q.sex === 'F' ? -161 : 5);
    return { bmr, total: bmr * q.factor + netExercise };
  }
  function pearson(pairs) {
    const n = pairs.length;
    if (n < 3) return null;
    const mx = pairs.reduce((a, p) => a + p[0], 0) / n, my = pairs.reduce((a, p) => a + p[1], 0) / n;
    let xy = 0, xx = 0, yy = 0;
    pairs.forEach(([x, y]) => { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; });
    return xx && yy ? xy / Math.sqrt(xx * yy) : null;
  }

  root.Energy = { DEF, EFFORTS, TYPES, ROUTES, STRENGTH, BANDS, kcal, params, weightOn, estimateMinutes, strengthMet, strength, parsePace, fmtPace, fmtDur, duration, speed, cardioMet, cardio, daily, tdee, pearson };
  if (typeof module !== 'undefined') module.exports = root.Energy;
})(typeof window !== 'undefined' ? window : globalThis);
