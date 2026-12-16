import { isCalendarDate } from './dates.ts';
import { events, formatTime } from './standards.ts';
import type { Sex } from './standards.ts';
import { decodeSwimmerList } from './sync.ts';
import type { Results, SwimmerSummary } from './sync.ts';

type Metadata = {
  freshness: 'verified' | 'unverified';
  complete: boolean;
  issues: { code: string; count: number }[];
};
type Coverage = { period: string | null; sourceSyncedAt: string | null };

export type ApiProfile = {
  name: string;
  sex: Sex | '';
  birthYear: number | null;
  syncedAt: string | null;
  period: string | null;
  results: Results;
  warnings: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function decodeMetadata(value: unknown): Metadata {
  if (
    !isRecord(value) ||
    (value.freshness !== 'verified' && value.freshness !== 'unverified') ||
    typeof value.checked_at !== 'string' ||
    Number.isNaN(Date.parse(value.checked_at)) ||
    (value.last_verified_at !== null &&
      (typeof value.last_verified_at !== 'string' ||
        Number.isNaN(Date.parse(value.last_verified_at)))) ||
    typeof value.complete !== 'boolean' ||
    !Array.isArray(value.issues)
  ) {
    throw new Error('Métadonnées de l’API invalides.');
  }
  const issues = value.issues.map((item: unknown) => {
    if (
      !isRecord(item) ||
      ![
        'invalid_swimmer_record',
        'invalid_profile_field',
        'invalid_coverage',
        'invalid_performance',
      ].includes(String(item.code)) ||
      typeof item.count !== 'number' ||
      !Number.isSafeInteger(item.count) ||
      item.count < 1
    ) {
      throw new Error('Signalement de l’API invalide.');
    }
    return { code: String(item.code), count: item.count };
  });
  if (value.complete !== (issues.length === 0))
    throw new Error('Métadonnées de complétude incohérentes.');
  return { freshness: value.freshness, complete: value.complete, issues };
}

function metadataWarnings(metadata: Metadata): string[] {
  return [
    ...(metadata.freshness === 'unverified' ? ['Données API non vérifiées récemment.'] : []),
    ...(!metadata.complete
      ? [
          `Données API incomplètes : ${metadata.issues.map((issue) => `${issue.code} (${issue.count})`).join(', ')}.`,
        ]
      : []),
  ];
}

function decodeCoverage(value: unknown): Coverage {
  if (
    !isRecord(value) ||
    (value.period !== null && typeof value.period !== 'string') ||
    (value.source_synced_at !== null &&
      (typeof value.source_synced_at !== 'string' ||
        Number.isNaN(Date.parse(value.source_synced_at))))
  ) {
    throw new Error('Couverture des données API invalide.');
  }
  return { period: value.period, sourceSyncedAt: value.source_synced_at };
}

class ApiResponseError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`API nageurs indisponible (HTTP ${status}).`);
    this.status = status;
  }
}

async function getJson(
  url: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch
): Promise<unknown> {
  const timeout = AbortSignal.timeout(5000);
  const response = await fetcher(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new ApiResponseError(response.status);
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('La réponse de l’API nageurs n’est pas du JSON.');
  return response.json();
}

export async function fetchApiSwimmers(
  baseUrl: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch
): Promise<{ swimmers: SwimmerSummary[]; warnings: string[] }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const swimmers: SwimmerSummary[] = [];
    const ids = new Set<string>();
    const cursors = new Set<string>();
    const warnings = new Set<string>();
    let cursor: string | null = null;
    try {
      do {
        const query = new URLSearchParams({ limit: '100' });
        if (cursor !== null) query.set('cursor', cursor);
        const response = await getJson(`${baseUrl}/v1/swimmers?${query}`, signal, fetcher);
        if (
          !isRecord(response) ||
          !Array.isArray(response.data) ||
          (response.next_cursor !== null &&
            (typeof response.next_cursor !== 'string' || !response.next_cursor))
        ) {
          throw new Error('Liste des nageurs API invalide.');
        }
        for (const warning of metadataWarnings(decodeMetadata(response.metadata)))
          warnings.add(warning);
        for (const item of response.data) {
          if (
            !isRecord(item) ||
            !isIdentifier(item.id) ||
            ids.has(item.id) ||
            (item.name !== null && (typeof item.name !== 'string' || !item.name.trim()))
          ) {
            throw new Error('Nageur invalide dans la liste API.');
          }
          ids.add(item.id);
          if (item.name === null)
            warnings.add('Certains nageurs de l’API n’ont pas de nom disponible.');
          swimmers.push({
            id: item.id,
            name: item.name ?? `Nageur ${item.id} (nom indisponible)`,
          });
        }
        cursor = response.next_cursor;
        if (cursor !== null) {
          if (cursors.has(cursor)) throw new Error('Pagination de l’API incohérente.');
          cursors.add(cursor);
        }
      } while (cursor !== null);
      return { swimmers, warnings: [...warnings] };
    } catch (error) {
      if (error instanceof ApiResponseError && error.status === 409 && attempt === 0) continue;
      throw error;
    }
  }
  throw new Error('Impossible de lire une liste cohérente depuis l’API.');
}

export async function fetchSwimmers(
  baseUrl: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch
): Promise<{
  swimmers: SwimmerSummary[];
  invalidIds: string[];
  notice: string;
}> {
  let apiError: string;
  try {
    const list = await fetchApiSwimmers(baseUrl, signal, fetcher);
    return {
      swimmers: list.swimmers,
      invalidIds: [],
      notice: list.warnings.join(' '),
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    apiError = error instanceof Error ? error.message : 'Erreur inconnue.';
  }
  try {
    const response = await fetcher('/api/swimmers', { signal });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Impossible de charger la liste des nageurs. Vérifiez le serveur local.');
    }
    const list = decodeSwimmerList(await response.json());
    return {
      ...list,
      notice: `API nageurs indisponible : ${apiError} Liste locale utilisée.`,
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    const localError =
      error instanceof TypeError
        ? 'Impossible de joindre le serveur local. Démarrez l’application avec npm run dev.'
        : error instanceof Error
          ? error.message
          : 'Impossible de charger la liste des nageurs.';
    throw new Error(`API nageurs indisponible : ${apiError} ${localError}`);
  }
}

export async function fetchApiProfile(
  baseUrl: string,
  id: string,
  fetcher: typeof fetch = fetch
): Promise<ApiProfile> {
  if (!isIdentifier(id)) throw new Error('Identifiant de nageur API invalide.');
  const path = `${baseUrl}/v1/swimmers/${encodeURIComponent(id)}`;
  const [profile, bestTimes] = await Promise.all([
    getJson(path, undefined, fetcher),
    getJson(`${path}/best-times`, undefined, fetcher),
  ]);
  if (
    !isRecord(profile) ||
    !isRecord(profile.data) ||
    profile.data.id !== id ||
    (profile.data.name !== null &&
      (typeof profile.data.name !== 'string' || !profile.data.name.trim())) ||
    (profile.data.sex !== null && typeof profile.data.sex !== 'string') ||
    (profile.data.birth_year !== null &&
      (typeof profile.data.birth_year !== 'number' ||
        !Number.isInteger(profile.data.birth_year))) ||
    !isRecord(bestTimes) ||
    !Array.isArray(bestTimes.data)
  ) {
    throw new Error('Profil ou meilleurs temps API invalides.');
  }
  const profileCoverage = decodeCoverage(profile.coverage);
  const timesCoverage = decodeCoverage(bestTimes.coverage);
  const warnings = new Set([
    ...metadataWarnings(decodeMetadata(profile.metadata)),
    ...metadataWarnings(decodeMetadata(bestTimes.metadata)),
  ]);
  const sex =
    profile.data.sex === 'femmes' || profile.data.sex === 'hommes' ? profile.data.sex : '';
  if (!sex)
    warnings.add(
      'Catégorie du nageur indisponible ou non reconnue ; sélectionnez-la dans le profil.'
    );
  if (profile.data.name === null) warnings.add('Nom du nageur indisponible.');
  if (profile.data.birth_year === null)
    warnings.add('Année de naissance indisponible ; saisissez l’âge de compétition.');
  const period = profileCoverage.period === timesCoverage.period ? profileCoverage.period : null;
  if (profileCoverage.period !== timesCoverage.period)
    warnings.add('Les périodes du profil et des temps API ne correspondent pas.');
  if (profileCoverage.sourceSyncedAt !== timesCoverage.sourceSyncedAt)
    warnings.add('Les dates de synchronisation du profil et des temps API ne correspondent pas.');
  const results: Results = { '25m': {}, '50m': {} };
  let ignored = 0;
  for (const item of bestTimes.data) {
    if (
      !isRecord(item) ||
      typeof item.event !== 'string' ||
      (item.course !== '25m' && item.course !== '50m') ||
      typeof item.time !== 'string' ||
      typeof item.time_ms !== 'number' ||
      !Number.isSafeInteger(item.time_ms) ||
      item.time_ms <= 0 ||
      typeof item.date !== 'string' ||
      !isCalendarDate(item.date) ||
      typeof item.meet !== 'string' ||
      !item.meet.trim() ||
      typeof item.split !== 'boolean' ||
      (item.source_event !== null && typeof item.source_event !== 'string')
    ) {
      throw new Error('Meilleur temps API invalide.');
    }
    if (!events.includes(item.event) || item.time_ms % 10 !== 0) {
      ignored++;
      continue;
    }
    if (results[item.course][item.event]) throw new Error('Meilleurs temps API en double.');
    results[item.course][item.event] = {
      time: formatTime(item.time_ms / 10),
      date: item.date,
      ...(item.split ? { split: true, sourceEvent: item.source_event } : {}),
    };
  }
  if (ignored)
    warnings.add(`${ignored} résultat(s) API ignorés : épreuves ou précision non pris en charge.`);
  return {
    name: profile.data.name ?? '',
    sex,
    birthYear: profile.data.birth_year,
    syncedAt: profileCoverage.sourceSyncedAt,
    period,
    results,
    warnings: [...warnings],
  };
}
