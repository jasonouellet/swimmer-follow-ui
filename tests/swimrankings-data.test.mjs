import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { normalizeAthlete } from '../scripts/swimrankings-data.mjs';

const row = {
  event: '100m Freestyle',
  course: '25m',
  time: '1:09.40',
  points: '372',
  date: '8 Nov 2026',
  city: 'Ville',
  meet: 'Compétition',
  resultUrl: 'https://www.swimrankings.net/index.php?page=resultDetail&id=123',
};
const raw = {
  name: 'EXEMPLE, Camille',
  birthYear: '2012',
  genderImage: 'gender2.png',
  rows: [row],
};

test('normalise les épreuves, les dates et les bassins sans convertir les temps', () => {
  const result = normalizeAthlete(
    {
      ...raw,
      rows: [row, { ...row, event: '50m Freestyle Lap', points: '-', course: '50m' }],
    },
    '123',
    'https://www.swimrankings.net/'
  );
  assert.equal(result.athlete.sex, 'femmes');
  assert.equal(result.period, 'alltime');
  assert.equal(result.performances[0].event, '100m libre');
  assert.equal(result.performances[0].time, '1:09.40');
  assert.equal(result.performances[0].date, '2026-11-08');
  assert.equal(result.performances[0].points, 372);
  assert.equal(result.performances[1].event, null);
  assert.equal(result.performances[1].split, true);
  assert.equal(result.performances[1].course, '50m');
  assert.equal(result.performances[1].points, null);
});

test('signale les pages et résultats incomplets ou non reconnus', () => {
  assert.throws(() => normalizeAthlete({ ...raw, rows: [] }, '123', ''), /absent ou incomplet/);
  assert.throws(() => normalizeAthlete({ ...raw, genderImage: '' }, '123', ''), /Catégorie/);
  assert.throws(
    () => normalizeAthlete({ ...raw, rows: [{ ...row, event: '100m inconnu' }] }, '123', ''),
    /Épreuve non reconnue/
  );
  assert.throws(
    () => normalizeAthlete({ ...raw, rows: [{ ...row, date: '31 Feb 2026' }] }, '123', ''),
    /Date de résultat invalide/
  );
});
