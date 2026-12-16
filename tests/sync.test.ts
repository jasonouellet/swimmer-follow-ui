import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { competitionAgeForYear, elapsedCalendarDays, isCalendarDate } from '../src/dates.ts';
import { decodeSwimmerList, decodeSyncedProfile } from '../src/sync.ts';

const data = {
  schemaVersion: 1,
  athleteId: '123',
  athlete: { name: 'EXEMPLE, Camille', birthYear: 2012, sex: 'femmes' },
  syncedAt: '2026-01-01T12:00:00Z',
  period: 'season:2027',
  performances: [
    {
      event: '50m libre',
      course: '25m',
      time: '35.00',
      date: '2024-01-01',
      split: false,
    },
    {
      event: '50m libre',
      course: '25m',
      time: '34.00',
      date: '2025-02-28',
      split: false,
    },
    {
      event: '50m libre',
      course: '50m',
      time: '36.00',
      date: '2024-02-29',
      split: false,
    },
    { event: null, course: '25m', time: '30.00', split: true },
    { event: '50m libre', course: '25y', time: '32.00', split: false },
  ],
};

test('conserve le meilleur temps par épreuve et bassin sans importer les passages', () => {
  const result = decodeSyncedProfile(data, '123');
  assert.deepEqual(result.results['25m']['50m libre'], {
    time: '34.00',
    date: '2025-02-28',
  });
  assert.deepEqual(result.results['50m']['50m libre'], {
    time: '36.00',
    date: '2024-02-29',
  });
  assert.equal(result.ignored, 2);
  assert.equal(result.period, 'season:2027');
});

test('refuse un mauvais identifiant ou des résultats invalides', () => {
  assert.throws(() => decodeSyncedProfile(data, '456'), /invalides/);
  assert.throws(() => decodeSyncedProfile({ ...data, period: 'inconnue' }, '123'), /invalides/);
  assert.throws(
    () =>
      decodeSyncedProfile(
        {
          ...data,
          performances: [{ ...data.performances[0], time: 'invalide' }],
        },
        '123'
      ),
    /invalide/
  );
  assert.throws(
    () =>
      decodeSyncedProfile(
        {
          ...data,
          performances: [{ ...data.performances[0], date: '2025-02-29' }],
        },
        '123'
      ),
    /invalide/
  );
  assert.throws(
    () => decodeSyncedProfile({ ...data, performances: [data.performances[3]] }, '123'),
    /Aucun meilleur temps/
  );
});

test('garde une date connue en cas de temps égaux et accepte une date absente', () => {
  const performance = {
    event: '50m libre',
    course: '25m',
    time: '34.00',
    split: false,
  };
  const absent = decodeSyncedProfile({ ...data, performances: [performance] }, '123');
  assert.deepEqual(absent.results['25m']['50m libre'], {
    time: '34.00',
    date: null,
  });
  const tied = decodeSyncedProfile(
    {
      ...data,
      performances: [performance, { ...performance, date: '2026-03-08' }],
    },
    '123'
  );
  assert.deepEqual(tied.results['25m']['50m libre'], {
    time: '34.00',
    date: '2026-03-08',
  });
});

test('calcule les jours civils écoulés, y compris les dates futures', () => {
  const today = new Date(2026, 2, 9, 0, 30);
  assert.equal(elapsedCalendarDays('2026-03-08', today), 1);
  assert.equal(elapsedCalendarDays('2026-03-09', today), 0);
  assert.equal(elapsedCalendarDays('2026-03-10', today), -1);
  assert.equal(elapsedCalendarDays('2024-02-29', new Date(2024, 2, 1)), 1);
  assert.equal(elapsedCalendarDays('2025-02-29', today), null);
  assert.equal(isCalendarDate('2026-3-09'), false);
});

test('calcule un âge indicatif à partir des années et refuse les âges hors limites', () => {
  assert.equal(competitionAgeForYear(2012, 2026), 14);
  assert.equal(competitionAgeForYear(2012, 2027), 15);
  assert.equal(competitionAgeForYear(2026, 2026), null);
  assert.equal(competitionAgeForYear(1925, 2026), null);
  assert.equal(competitionAgeForYear(2027, 2026), null);
  assert.equal(competitionAgeForYear(2012.5, 2026), null);
});

test('valide les éléments de la liste de nageurs et les identifiants invalides', () => {
  const list = {
    swimmers: [{ id: '123', name: 'Exemple' }],
    invalidIds: ['456'],
  };
  assert.deepEqual(decodeSwimmerList(list), list);
  assert.throws(
    () =>
      decodeSwimmerList({
        ...list,
        swimmers: [{ id: '../123', name: 'Exemple' }],
      }),
    /invalide/
  );
  assert.throws(() => decodeSwimmerList({ ...list, invalidIds: [null] }), /invalide/);
});
