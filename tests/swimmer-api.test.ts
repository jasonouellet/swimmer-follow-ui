import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fetchApiProfile, fetchApiSwimmers, fetchSwimmers } from '../src/swimmer-api.ts';

const metadata = {
  freshness: 'verified',
  checked_at: '2026-01-01T12:00:00Z',
  last_verified_at: '2026-01-01T12:00:00Z',
  complete: true,
  issues: [],
};
const coverage = {
  period: 'alltime',
  source_synced_at: '2026-01-01T12:00:00Z',
};
const json = (value: unknown, status = 200) => Response.json(value, { status });

test('pagine la liste API et recommence après un conflit de version', async () => {
  const requests: string[] = [];
  let conflicted = false;
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    if (url.includes('cursor=next') && !conflicted) {
      conflicted = true;
      return json({ code: 'changed', message: 'changed' }, 409);
    }
    return url.includes('cursor=next')
      ? json({ data: [{ id: 'B_2', name: null }], next_cursor: null, metadata })
      : json({
          data: [{ id: '1', name: 'Test' }],
          next_cursor: 'next',
          metadata,
        });
  };
  const list = await fetchApiSwimmers('', undefined, fetcher);
  assert.deepEqual(list.swimmers, [
    { id: '1', name: 'Test' },
    { id: 'B_2', name: 'Nageur B_2 (nom indisponible)' },
  ]);
  assert.match(list.warnings.join(' '), /nom disponible/);
  assert.equal(requests.length, 4);
});

test('utilise la liste locale en cas d’échec API et signale les deux erreurs si nécessaire', async () => {
  const fetcher: typeof fetch = async (input) =>
    String(input).startsWith('/v1/')
      ? json({ code: 'unavailable', message: 'unavailable' }, 503)
      : json({ swimmers: [{ id: '123', name: 'Test' }], invalidIds: [] });
  const list = await fetchSwimmers('', undefined, fetcher);
  assert.equal(list.swimmers[0].id, '123');
  assert.match(list.notice, /HTTP 503.*Liste locale utilisée/);
  await assert.rejects(
    fetchSwimmers('', undefined, async () => json({}, 503)),
    /HTTP 503.*liste des nageurs/
  );
});

test('adapte les profils incomplets et les meilleurs temps sans inventer de catégorie ni arrondir', async () => {
  const partial = {
    ...metadata,
    freshness: 'unverified',
    complete: false,
    issues: [{ code: 'invalid_profile_field', count: 1 }],
  };
  const fetcher: typeof fetch = async (input) =>
    String(input).endsWith('/best-times')
      ? json({
          data: [
            {
              event: '50m libre',
              course: '25m',
              time: '31.04',
              time_ms: 31040,
              date: '2026-01-01',
              meet: 'Test',
              split: false,
              source_event: null,
            },
            {
              event: '100m libre',
              course: '50m',
              time: '1:01.001',
              time_ms: 61001,
              date: '2026-01-01',
              meet: 'Test',
              split: false,
              source_event: null,
            },
            {
              event: '50m dos',
              course: '25m',
              time: '32.00',
              time_ms: 32000,
              date: '2026-01-01',
              meet: 'Test',
              split: true,
              source_event: '100m dos',
            },
            {
              event: '50m dos',
              course: '50m',
              time: '33.00',
              time_ms: 33000,
              date: '2026-01-01',
              meet: 'Test',
              split: true,
              source_event: null,
            },
          ],
          coverage,
          metadata,
        })
      : json({
          data: { id: 'S_1', name: null, sex: null, birth_year: null },
          coverage,
          metadata: partial,
        });
  const profile = await fetchApiProfile('', 'S_1', fetcher);
  assert.equal(profile.name, '');
  assert.equal(profile.sex, '');
  assert.equal(profile.birthYear, null);
  assert.deepEqual(profile.results['25m'], {
    '50m libre': { time: '31.04', date: '2026-01-01' },
    '50m dos': {
      time: '32.00',
      date: '2026-01-01',
      split: true,
      sourceEvent: '100m dos',
    },
  });
  assert.deepEqual(profile.results['50m'], {
    '50m dos': {
      time: '33.00',
      date: '2026-01-01',
      split: true,
      sourceEvent: null,
    },
  });
  assert.match(profile.warnings.join(' '), /non vérifiées.*incomplètes.*Catégorie.*1 résultat/);
  assert.doesNotMatch(profile.warnings.join(' '), /passage/);
});

test('refuse une pagination circulaire et des réponses de profil incohérentes', async () => {
  const looping: typeof fetch = async () => json({ data: [], next_cursor: 'same', metadata });
  await assert.rejects(fetchApiSwimmers('', undefined, looping), /Pagination/);
  const wrongProfile: typeof fetch = async (input) =>
    String(input).endsWith('/best-times')
      ? json({ data: [], coverage, metadata })
      : json({
          data: { id: 'other', name: 'Test', sex: 'femmes', birth_year: 2012 },
          coverage,
          metadata,
        });
  await assert.rejects(fetchApiProfile('', '1', wrongProfile), /invalides/);
});
