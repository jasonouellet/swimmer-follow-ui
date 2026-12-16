import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  compare,
  compareImprovements,
  formatTime,
  highestReachedProgram,
  improvementPercent,
  overviewFor,
  parseTime,
  poolForProgramSelection,
  standardFor,
  supportsPool,
} from '../src/standards.ts';

test('parse et formate les temps sans erreur de précision', () => {
  assert.equal(parseTime('1:08.42'), 6842);
  assert.equal(parseTime('49.6'), 4960);
  assert.equal(parseTime('1:60.00'), null);
  assert.equal(parseTime('0.00'), null);
  assert.equal(formatTime(6842), '1:08.42');
});

test('choisit les standards selon le bassin, le sexe et l’âge', () => {
  assert.equal(standardFor('50m libre', 'femmes', 14, '25m', 'espoir'), '32.08');
  assert.equal(standardFor('50m libre', 'hommes', 14, '50m', 'espoir'), '30.56');
  assert.equal(standardFor('50m libre', 'hommes', 18, '25m', 'espoir'), null);
  assert.equal(standardFor('50m libre', 'hommes', 0, '25m', 'espoir'), null);
  assert.equal(standardFor('50m libre', 'hommes', 16, '25m', 'coupe-b'), null);
  assert.equal(standardFor('50m libre', 'hommes', 17, '25m', 'coupe-b'), '27.55');
});

test('respecte les bassins des normes nationales et les archives régionales', () => {
  assert.equal(standardFor('50m libre', 'femmes', 14, '25m', 'regional'), '00:40.00');
  assert.equal(standardFor('50m libre', 'femmes', 10, '25m', 'regional'), null);
  assert.equal(standardFor('50m libre', 'femmes', 14, '50m', 'regional'), null);
  assert.equal(standardFor('100m libre', 'hommes', 18, '25m', 'usport'), '49.6');
  assert.equal(standardFor('100m libre', 'hommes', 18, '50m', 'usport'), null);
  assert.equal(standardFor('50m dos', 'femmes', 8, '25m', 'mini'), 'Temps prouvé');
});

test('propose les bassins compatibles avec les standards canadiens', () => {
  for (const program of ['essais-senior', 'essais-junior'] as const) {
    assert.equal(poolForProgramSelection(program, '25m'), '50m');
    assert.equal(supportsPool(program, '25m'), false);
    assert.equal(supportsPool(program, '50m'), true);
  }
  assert.equal(poolForProgramSelection('omnium', '25m'), '50m');
  assert.equal(supportsPool('omnium', '25m'), true);
  assert.equal(supportsPool('omnium', '50m'), true);
  assert.equal(poolForProgramSelection('usport', '50m'), '25m');
  assert.equal(supportsPool('usport', '25m'), true);
  assert.equal(supportsPool('usport', '50m'), false);
  assert.equal(poolForProgramSelection('espoir', '25m'), '25m');
  assert.equal(poolForProgramSelection('espoir', '50m'), '50m');
});

test('compare les temps et distingue temps manquant et norme indisponible', () => {
  assert.equal(compare('50m libre', '32.08', '32.08').status, 'reached');
  assert.equal(compare('50m libre', '32.09', '32.08').gap, 1);
  assert.equal(compare('50m libre', '32.09', '32.08').status, 'upcoming');
  assert.equal(compare('50m libre', '', '32.08').status, 'missing');
  assert.equal(compare('50m libre', '32.09', null).status, 'unavailable');
  assert.equal(compare('50m dos', '45.00', 'Temps prouvé').status, 'proven');
});

test('classe les épreuves par amélioration relative au meilleur temps', () => {
  const reached = compare('atteint', '30.00', '31.00');
  const shorter = compare('court', '40.00', '38.00');
  const longer = compare('long', '200.00', '194.00');
  const noStandard = compare('sans norme', '40.00', null);
  const proven = compare('temps prouvé', '40.00', 'Temps prouvé');
  const noTime = compare('sans temps', '', '38.00');
  assert.equal(improvementPercent(reached), 0);
  assert.equal(improvementPercent(shorter), 5);
  assert.equal(improvementPercent(longer), 3);
  assert.equal(improvementPercent(noStandard), null);
  assert.equal(improvementPercent(proven), null);
  assert.equal(improvementPercent(noTime), null);
  assert.deepEqual(
    [shorter, noStandard, longer, reached, proven, noTime]
      .sort(compareImprovements)
      .map((item) => item.event),
    ['atteint', 'long', 'court', 'sans norme', 'temps prouvé', 'sans temps']
  );
});

test('bilan global : standards atteints et prochain seuil le plus proche', () => {
  const result = overviewFor('50m libre', '31.04', 'femmes', 14, '25m');
  assert.deepEqual(
    result.reached.map((standard) => standard.program),
    ['espoir']
  );
  assert.equal(result.next[0].program, 'championnat');
  assert.equal(result.next[0].time, '27.32');
  assert.equal(result.next[0].gap, 372);
  assert.deepEqual(overviewFor('50m libre', '', 'femmes', 14, '25m'), {
    reached: [],
    next: [],
  });
  assert.deepEqual(overviewFor('50m libre', '31.04', 'femmes', 0, '25m'), {
    reached: [],
    next: [],
  });
});

test('propose le niveau le plus élevé atteint dans au moins une épreuve', () => {
  const bestTimes = [
    { event: '50m libre', time: '31.04' },
    { event: '100m libre', time: '59.90' },
  ];
  assert.equal(highestReachedProgram(bestTimes, 'femmes', 14, '25m'), 'championnat');
  assert.equal(
    highestReachedProgram([{ event: '50m libre', time: '31.04' }], 'femmes', 14, '25m'),
    'espoir'
  );
  assert.equal(
    highestReachedProgram([{ event: '50m libre', time: '26.30' }], 'femmes', 14, '50m'),
    'essais-senior'
  );
  assert.equal(
    highestReachedProgram([{ event: '50m libre', time: '32.50' }], 'femmes', 14, '25m'),
    null
  );
  assert.equal(
    highestReachedProgram([{ event: '50m libre', time: '32.50' }], 'femmes', 14, '50m'),
    'espoir'
  );
  assert.equal(
    highestReachedProgram([{ event: '50m libre', time: '31.04' }], 'femmes', 0, '25m'),
    null
  );
  assert.equal(
    highestReachedProgram([{ event: '50m dos', time: '59.00' }], 'femmes', 8, '25m'),
    null
  );
  assert.equal(
    highestReachedProgram([{ event: '50m libre', time: '99.00' }], 'femmes', 14, '25m'),
    null
  );
});
