/* seed.js — configuração inicial extraída do documento "Projeto de Transformação Corporal" (25/12/2026) */
(function () {
  'use strict';
  const GROUPS = ['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Quadríceps', 'Posteriores', 'Glúteos', 'Panturrilhas', 'Core'];
  const MEALS = ['Pré-treino', 'Café da manhã', 'Lanche da manhã', 'Almoço', 'Pós-treino', 'Lanche da tarde', 'Jantar', 'Ceia'];

  // id, nome, grupo, secundários, tipo, equipamento, nº de implementos com a carga, unilateral, unidade, observações
  const X = (id, name, group, sec, type, equip, implementsN, uni, measure, notes) =>
    ({ id, name, group, secondary: sec, type, equipment: equip, implements: implementsN, unilateral: uni, measure, notes });
  const exercises = [
    X('supino-barra', 'Supino reto com barra', 'Peito', 'Tríceps, Ombros', 'Composto', 'Barra de supino, banco', 1, false, 'reps', 'Carga = barra + anilhas. Sozinho, nunca ir à falha.'),
    X('supino-incl', 'Supino inclinado com halteres', 'Peito', 'Ombros, Tríceps', 'Composto', 'Halteres, banco', 2, false, 'reps', 'Banco a 30°. Se não inclinar, usar flexão com pés elevados.'),
    X('crucifixo', 'Crucifixo com halteres', 'Peito', 'Ombros', 'Isolado', 'Halteres, banco', 2, false, 'reps', 'Amplitude sem dor.'),
    X('supino-halt', 'Supino reto com halteres', 'Peito', 'Tríceps, Ombros', 'Composto', 'Halteres, banco', 2, false, 'reps', ''),
    X('flexao', 'Flexão de braços', 'Peito', 'Tríceps, Ombros', 'Composto', 'Peso corporal', 1, false, 'reps', 'Carga 0 = peso corporal.'),
    X('flexao-elev', 'Flexão com pés elevados', 'Peito', 'Ombros, Tríceps', 'Composto', 'Peso corporal, banco', 1, false, 'reps', 'Alternativa ao supino inclinado.'),
    X('elev-lat', 'Elevação lateral', 'Ombros', '', 'Isolado', 'Halteres', 2, false, 'reps', ''),
    X('desenv', 'Desenvolvimento sentado com halteres', 'Ombros', 'Tríceps', 'Composto', 'Halteres, banco', 2, false, 'reps', ''),
    X('cruc-inv', 'Crucifixo inverso', 'Ombros', 'Costas', 'Isolado', 'Halteres, banco', 2, false, 'reps', ''),
    X('triceps-testa', 'Tríceps testa com barra W', 'Tríceps', '', 'Isolado', 'Barra W, banco', 1, false, 'reps', ''),
    X('triceps-frances', 'Tríceps francês com halter', 'Tríceps', '', 'Isolado', 'Halter', 1, false, 'reps', ''),
    X('remada-uni', 'Remada unilateral apoiada no banco', 'Costas', 'Bíceps', 'Composto', 'Halter, banco', 1, true, 'reps', 'Repetições por lado.'),
    X('remada-barra', 'Remada curvada com barra', 'Costas', 'Bíceps', 'Composto', 'Barra', 1, false, 'reps', 'Coluna neutra.'),
    X('pullover', 'Pullover com halter', 'Costas', 'Peito', 'Isolado', 'Halter, banco', 1, false, 'reps', ''),
    X('rosca-w', 'Rosca direta com barra W', 'Bíceps', '', 'Isolado', 'Barra W', 1, false, 'reps', ''),
    X('rosca-alt', 'Rosca alternada', 'Bíceps', '', 'Isolado', 'Halteres', 1, true, 'reps', 'Carga por halter; repetições por braço.'),
    X('bulgaro', 'Búlgaro com halteres', 'Quadríceps', 'Glúteos', 'Composto', 'Halteres, banco', 2, true, 'reps', 'Expirar na subida. Repetições por perna.'),
    X('goblet', 'Agachamento goblet até o banco', 'Quadríceps', 'Glúteos', 'Composto', 'Halter, banco', 1, false, 'reps', 'RIR 3. Sem prender a respiração.'),
    X('afundo', 'Afundo para trás', 'Quadríceps', 'Glúteos', 'Composto', 'Halteres', 2, true, 'reps', ''),
    X('rdl', 'Terra romeno com halteres', 'Posteriores', 'Glúteos', 'Composto', 'Halteres', 2, false, 'reps', 'RIR 3. Sem Valsalva.'),
    X('flex-joelho', 'Flexão de joelhos deitado com halter', 'Posteriores', '', 'Isolado', 'Halter, banco', 1, false, 'reps', ''),
    X('pelvica', 'Elevação pélvica no banco', 'Glúteos', 'Posteriores', 'Composto', 'Barra, banco', 1, false, 'reps', 'Expirar ao subir.'),
    X('panturrilha', 'Panturrilha em pé', 'Panturrilhas', '', 'Isolado', 'Halteres', 2, false, 'reps', ''),
    X('panturrilha-uni', 'Panturrilha unilateral', 'Panturrilhas', '', 'Isolado', 'Halter', 1, true, 'reps', ''),
    X('dead-bug', 'Dead bug', 'Core', '', 'Estabilidade', 'Peso corporal', 1, true, 'reps', 'Repetições por lado.'),
    X('prancha-lat', 'Prancha lateral', 'Core', '', 'Estabilidade', 'Peso corporal', 1, true, 'seg', 'Informar SEGUNDOS por lado.'),
    X('abdominal', 'Abdominal curto', 'Core', '', 'Isolado', 'Peso corporal', 1, false, 'reps', 'Expirar no esforço.')
  ];

  // Treinos prescritos: [exercício, séries, faixa, RIR]
  const plan = {
    A: [['supino-barra', 3, '6–10', '2'], ['supino-incl', 3, '8–12', '2'], ['crucifixo', 2, '10–15', '2'], ['elev-lat', 3, '12–20', '1–2'], ['triceps-testa', 3, '10–15', '2']],
    B: [['bulgaro', 3, '8–12', '2–3'], ['rdl', 3, '8–12', '3'], ['pelvica', 3, '10–15', '2–3'], ['panturrilha', 4, '12–20', '1–2'], ['dead-bug', 3, '8', '3']],
    C: [['remada-uni', 4, '8–12', '2'], ['remada-barra', 3, '8–12', '3'], ['pullover', 3, '10–15', '2'], ['desenv', 3, '8–12', '2'], ['cruc-inv', 3, '12–20', '2'], ['rosca-w', 3, '8–12', '2']],
    D: [['goblet', 3, '10–15', '3'], ['afundo', 2, '10–12', '3'], ['flex-joelho', 3, '10–15', '2–3'], ['panturrilha-uni', 3, '12–20', '1–2'], ['prancha-lat', 3, '20–30 s', '3'], ['abdominal', 2, '12–15', '3']],
    E: [['supino-halt', 3, '8–12', '2'], ['flexao', 2, '8–20', '1–2'], ['remada-uni', 3, '10–12', '2'], ['elev-lat', 3, '12–20', '1–2'], ['rosca-alt', 3, '10–15', '2'], ['triceps-frances', 3, '10–15', '2']]
  };

  // Valores por 100 g ou 100 ml: kcal, proteína, carboidrato, gordura, fibra
  const F = (id, name, prep, unit, unitG, v, source, estimate) =>
    ({ id, name, prep, unit, ref: 100, unitG, kcal: v[0], prot: v[1], carb: v[2], fat: v[3], fib: v[4], source, estimate });
  const foods = [
    F('ovo', 'Ovo de galinha cozido', 'Cozido (mexido sem contar o óleo)', 'g', 50, [146, 13.3, 0.6, 9.5, 0], 'TACO (aprox.)', false),
    F('frango', 'Peito de frango grelhado', 'Grelhado', 'g', null, [159, 32, 0, 2.5, 0], 'TACO (aprox.)', false),
    F('arroz', 'Arroz branco cozido', 'Cozido', 'g', null, [128, 2.5, 28.1, 0.2, 1.6], 'TACO (aprox.)', false),
    F('batata', 'Batata-doce cozida', 'Cozida', 'g', null, [77, 0.6, 18.4, 0.1, 2.2], 'TACO (aprox.)', false),
    F('aveia', 'Aveia em flocos crua', 'Crua (peso seco)', 'g', null, [394, 13.9, 66.6, 8.5, 9.1], 'TACO (aprox.)', false),
    F('banana', 'Banana-prata', 'Crua', 'g', 80, [98, 1.3, 26, 0.1, 2], 'TACO (aprox.)', false),
    F('manga', 'Manga', 'Crua', 'g', null, [51, 0.9, 12.8, 0.2, 2.1], 'TACO (aprox.)', false),
    F('mamao', 'Mamão formosa', 'Cru', 'g', null, [45, 0.8, 11.6, 0.1, 1.8], 'TACO (aprox.)', false),
    F('mel', 'Mel', 'Pronto', 'g', null, [309, 0, 84, 0, 0], 'TACO (aprox.)', false),
    F('doce', 'Doce de leite cremoso', 'Pronto', 'g', null, [306, 5.5, 59.5, 6, 0], 'TACO (aprox.)', false),
    F('abacate', 'Abacate', 'Cru', 'g', null, [96, 1.2, 6, 8.4, 6.3], 'TACO (aprox.)', false),
    F('pao', 'Pão francês', 'Pronto', 'g', 50, [300, 8, 58.6, 3.1, 2.3], 'TACO (aprox.)', false),
    F('azeite', 'Azeite de oliva', 'Cru', 'g', null, [884, 0, 0, 100, 0], 'TACO (aprox.)', false),
    F('leite', 'Leite desnatado', 'Líquido', 'ml', null, [35, 3.4, 4.9, 0.1, 0], 'Estimativa: conferir rótulo', true),
    F('chocolate', 'Chocolate 70% cacau', 'Pronto', 'g', null, [475, 4.9, 62.4, 29.9, 4.9], 'Estimativa (TACO meio amargo): conferir rótulo', true),
    F('whisky', 'Uísque', 'Dose', 'ml', 50, [230, 0, 0, 0, 0], 'Estimativa (~115 kcal por 50 ml; álcool)', true)
  ];

  const SC = (id, name, meal, time, items) => ({ id, name, meal, time, items: items.map(([foodId, qty]) => ({ foodId, qty, unit: foodId === 'leite' ? 'ml' : 'g' })) });
  const shortcuts = [
    SC('s1', 'Pré-treino do plano', 'Pré-treino', '05:30', [['banana', 80]]),
    SC('s2', 'Café da manhã do plano', 'Café da manhã', '07:15', [['ovo', 150], ['pao', 50], ['aveia', 40], ['mel', 10], ['leite', 250], ['mamao', 100]]),
    SC('s3', 'Almoço do plano', 'Almoço', '11:00', [['frango', 130], ['arroz', 150], ['abacate', 70], ['azeite', 5], ['manga', 100]]),
    SC('s4', 'Lanche da tarde do plano', 'Lanche da tarde', '16:00', [['frango', 110], ['arroz', 120], ['banana', 80], ['doce', 15]]),
    SC('s5', 'Jantar do plano', 'Jantar', '19:30', [['frango', 70], ['ovo', 100], ['batata', 200], ['azeite', 5]])
  ];

  const goals = [{ id: 'g-inicial', effective: '2026-12-25', kcal: 2300, prot: 165, carb: 275, fat: 60, fib: 25, freq: 5, sets: 82, weight: 88.5, bf: 15 }];
  const settings = [
    { key: 'expectedMeals', value: ['Pré-treino', 'Café da manhã', 'Almoço', 'Lanche da tarde', 'Jantar'] },
    { key: 'seeded', value: true }
  ];
  window.SEED = { GROUPS, MEALS, plan, data: { exercises, foods, shortcuts, goals, settings } };
})();
