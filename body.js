/* body.js — cálculos do acompanhamento corporal (sem tela). Todas as regras ficam aqui. */
(function (root) {
  'use strict';
  const TARGET = 15, TOL = 1.0, DAY = 864e5, MONTH = 30.4375;
  // Referência inicial e cronograma: documento "Viabilidade de chegar a 15% de gordura" (28/12/2026)
  const REF = { weight: 88.5, bf: 27.2, bmi: 29.9, muscle: 69.2, height: 1.72, goalMonth: 15, limitMonth: 18 };
  const DOC = [
    { m: 0, weight: 88.5, bf: 27.2, fm: 24.1, ffm: 64.4, note: 'Linha de base' },
    { m: 3, weight: 85.0, bf: 24.1, fm: 20.5, ffm: 64.5, note: 'Cintura menor, mais força' },
    { m: 6, weight: 82.1, bf: 21.2, fm: 17.4, ffm: 64.7, note: 'Tronco mais seco' },
    { m: 9, weight: 79.6, bf: 18.5, fm: 14.7, ffm: 64.9, note: 'Peito menor, ombros mais marcados' },
    { m: 12, weight: 77.7, bf: 16.2, fm: 12.6, ffm: 65.1, note: 'Abdômen começando a aparecer' },
    { m: 18, weight: 77.3, bf: 15.0, fm: 11.6, ffm: 65.7, note: 'Manutenção' },
    { m: 24, weight: 78.0, bf: 15.0, fm: 11.7, ffm: 66.3, note: 'Mais volume muscular' }
  ];
  // alternativa calculada: mesmos marcos até 12 meses e 15% já no mês 15
  const M15 = DOC.slice(0, 5).concat({ m: 15, weight: 76.9, bf: 15.0, fm: 11.5, ffm: 65.4, note: 'Meta (valores calculados, não estão no documento)' }, DOC.slice(5));
  const schedule = ref => (ref === 'm15' ? M15 : DOC);

  const time = d => Date.parse(d + 'T12:00:00Z');
  const days = (a, b) => Math.round((time(b) - time(a)) / DAY);
  const addDays = (d, n) => new Date(time(d) + n * DAY).toISOString().slice(0, 10);
  const addMonths = (d, n) => { const [y, m, day] = d.split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last), 12)).toISOString().slice(0, 10); };
  const weekStart = d => addDays(d, -((new Date(time(d)).getUTCDay() + 6) % 7));
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const bmiOf = (w, h) => (w > 0 && h > 0 ? Math.round(w / (h * h) * 10) / 10 : null);
  const bmiClass = v => (v < 18.5 ? 'Baixo peso' : v < 25 ? 'Peso normal' : v < 30 ? 'Sobrepeso' : v < 35 ? 'Obesidade grau I' : v < 40 ? 'Obesidade grau II' : 'Obesidade grau III');
  const fatKg = r => r.weight * r.bf / 100;
  const leanKg = r => r.weight - fatKg(r);
  const sorted = list => list.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0));
  // registro mais recente de cada grupo (semana, mês, trimestre)
  const lastBy = (list, key) => [...sorted(list).reduce((m, r) => m.set(key(r.date), r), new Map()).values()];
  const weekly = list => lastBy(list, weekStart);
  const groupKey = { week: weekStart, month: d => d.slice(0, 7), quarter: d => d.slice(0, 4) + '-T' + Math.ceil(+d.slice(5, 7) / 3) };

  // valor previsto numa data (linha reta entre os marcos)
  function expected(date, start, ref, key) {
    const s = schedule(ref), m = Math.max(0, days(start, date) / MONTH);
    const i = s.findIndex(p => p.m >= m);
    if (i < 0) return s[s.length - 1][key];
    if (i === 0) return s[0][key];
    const a = s[i - 1], b = s[i];
    return a[key] + (b[key] - a[key]) * (m - a.m) / (b.m - a.m);
  }
  // reta de tendência (mínimos quadrados) com erro padrão da inclinação
  function regress(list, value) {
    if (list.length < 3) return null;
    const x = list.map(r => days(list[0].date, r.date)), y = list.map(value), mx = mean(x), my = mean(y);
    const sxx = x.reduce((s, v) => s + (v - mx) ** 2, 0);
    if (!sxx) return null;
    const slope = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / sxx, c = my - slope * mx;
    const sse = x.reduce((s, v, i) => s + (y[i] - c - slope * v) ** 2, 0);
    return { slope, se: Math.sqrt(sse / (x.length - 2) / sxx), fitted: c + slope * x[x.length - 1], n: list.length, span: x[x.length - 1], perWeek: slope * 7 };
  }
  // ritmo: últimas 16 semanas; exige pelo menos 4 semanas registradas em 21 dias ou mais
  function rate(list, value, window = 16) {
    const w = weekly(list);
    if (!w.length) return null;
    const recent = w.filter(r => days(r.date, w[w.length - 1].date) <= window * 7);
    const t = regress(recent, value);
    return t && recent.length >= 4 && t.span >= 21 ? t : null;
  }
  function forecast(list, target) {
    const w = weekly(list), t = rate(list, r => r.bf);
    if (!t || t.n < 6 || t.span < 42) return { ok: false, why: 'São necessárias pelo menos 6 semanas registradas, cobrindo 6 semanas ou mais.' };
    const last = w[w.length - 1].date;
    if (t.fitted <= target) return { ok: true, reached: true, n: t.n };
    if (t.slope >= 0) return { ok: false, why: 'A tendência atual não é de redução.' };
    const fast = t.slope - 2 * t.se, slow = t.slope + 2 * t.se;
    if (slow >= 0) return { ok: false, why: 'Os registros ainda oscilam demais para uma previsão confiável.' };
    const eta = s => Math.ceil((t.fitted - target) / -s);
    if (eta(t.slope) > 1826) return { ok: false, why: 'No ritmo atual a meta ficaria a mais de 5 anos; a previsão não é útil.' };
    return { ok: true, n: t.n, date: addDays(last, eta(t.slope)), from: addDays(last, eta(fast)), to: eta(slow) > 1826 ? null : addDays(last, eta(slow)) };
  }
  const falling = (w, key) => w.length >= 4 && w.slice(-4).every((r, i, a) => !i || r[key] < a[i - 1][key]);
  const rising = (w, key) => w.length >= 4 && w.slice(-4).every((r, i, a) => !i || r[key] > a[i - 1][key]);

  function alerts(list) {
    const w = weekly(list), out = [];
    if (w.length < 2) return out;
    const a = w[w.length - 2], b = w[w.length - 1];
    if (Math.abs(b.weight - a.weight) > 2 || Math.abs(b.bf - a.bf) > 2 || Math.abs(b.muscle - a.muscle) > 2) out.push({ level: 'warn', text: 'A última medição é muito diferente da anterior. Confira a digitação e as condições da medição antes de tirar conclusões.' });
    else if (b.weight - a.weight > a.weight * 0.01) out.push({ level: 'warn', text: 'O peso subiu mais de 1% em relação ao registro semanal anterior. Uma leitura isolada pode ser só água ou alimentação.' });
    if (rising(w, 'bf')) out.push({ level: 'bad', text: 'O percentual de gordura subiu em 3 semanas registradas seguidas.' });
    if (falling(w, 'muscle')) out.push({ level: 'bad', text: 'A taxa muscular caiu em 3 semanas registradas seguidas. Acompanhe também a força nos treinos.' });
    const span = w.filter(r => days(r.date, b.date) <= 42);
    const tw = rate(span, r => r.weight, 6);
    if (tw && b.bf > TARGET) {
      const loss = -tw.perWeek / b.weight * 100;
      if (loss > 0.7) out.push({ level: 'warn', text: `Perda de peso de ${loss.toFixed(2).replace('.', ',')}% por semana, acima de 0,7%. O plano sugere somar cerca de 200 kcal em carboidrato.` });
      else if (loss < 0.25) out.push({ level: 'warn', text: 'Perda de peso abaixo de 0,25% por semana nas últimas semanas. Se a adesão estiver boa, o plano sugere retirar cerca de 150 kcal.' });
    }
    const month = w.filter(r => days(r.date, b.date) <= 28);
    if (month.length >= 4 && b.bf > TARGET && Math.abs(b.bf - month[0].bf) < 0.3 && Math.abs(b.weight - month[0].weight) < 0.3) out.push({ level: 'warn', text: 'Peso e gordura praticamente parados há cerca de 4 semanas.' });
    return out;
  }

  const CONCLUSION = {
    none: 'Ainda não existem dados suficientes para uma conclusão.',
    goal: 'Sim, está dentro do cronograma.',
    within: 'Sim, está dentro do cronograma.',
    above: 'Sim, está evoluindo acima da projeção.',
    partial: 'Parcialmente, existem indicadores que precisam de atenção.',
    below: 'Não, a evolução está abaixo da trajetória prevista.'
  };
  const LABEL = { none: 'Dados insuficientes', goal: 'Meta alcançada', within: 'Dentro do cronograma', above: 'Acima do esperado', attention: 'Atenção', off: 'Fora do cronograma' };
  function status(list, start, ref) {
    const w = weekly(list);
    const none = { code: 'none', label: LABEL.none, conclusion: CONCLUSION.none, reason: 'São necessárias pelo menos 4 semanas registradas, cobrindo 21 dias ou mais.' };
    if (w.length >= 3 && w.slice(-3).every(r => r.bf <= TARGET)) return { code: 'goal', label: LABEL.goal, conclusion: CONCLUSION.goal, reason: 'As 3 últimas semanas registradas ficaram em 15% ou menos.' };
    if (!start || w.length < 4 || days(w[0].date, w[w.length - 1].date) < 21) return none;
    const gap = r => r.bf - expected(r.date, start, ref, 'bf');
    const four = w.slice(-4), diff = mean(four.map(gap)), trend = rate(list, r => r.bf);
    const concerns = [];
    if (falling(w, 'muscle')) concerns.push('taxa muscular em queda seguida');
    if (rising(w, 'bf')) concerns.push('gordura em alta seguida');
    const tw = rate(w.filter(r => days(r.date, w[w.length - 1].date) <= 42), r => r.weight, 6);
    if (tw && -tw.perWeek / w[w.length - 1].weight > 0.007) concerns.push('perda de peso rápida demais');
    const reason = `Média das 4 últimas semanas ${Math.abs(diff).toFixed(1).replace('.', ',')} ponto(s) ${diff > 0 ? 'acima' : 'abaixo'} do previsto para as mesmas datas (tolerância de ${TOL.toFixed(1).replace('.', ',')}).`;
    const res = (code, conclusion) => ({ code, label: LABEL[code], conclusion: CONCLUSION[conclusion], reason: reason + (concerns.length ? ' Pontos de atenção: ' + concerns.join(', ') + '.' : ''), diff });
    if (diff > 2 && four.every(r => gap(r) > 2) && days(w[0].date, w[w.length - 1].date) >= 56) return res('off', 'below');
    if (diff > TOL) return res('attention', trend && trend.slope < 0 && diff <= 2 ? 'partial' : 'below');
    if (concerns.length) return res('attention', 'partial');
    return diff < -TOL ? res('above', 'above') : res('within', 'within');
  }

  root.Body = { TARGET, TOL, REF, DOC, schedule, expected, weekly, lastBy, groupKey, weekStart, days, addDays, addMonths, bmiOf, bmiClass, fatKg, leanKg, sorted, regress, rate, forecast, alerts, status };
  if (typeof module !== 'undefined') module.exports = root.Body;
})(typeof window !== 'undefined' ? window : globalThis);
