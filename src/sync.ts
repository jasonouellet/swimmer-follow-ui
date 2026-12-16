import { events, parseTime } from './standards.ts';
import type { Pool, Sex } from './standards.ts';
import { isCalendarDate } from './dates.ts';

export type Results = Record<
  Pool,
  Record<
    string,
    {
      time: string;
      date: string | null;
      split?: boolean;
      sourceEvent?: string | null;
    }
  >
>;

export type SyncedProfile = {
  name: string;
  sex: Sex;
  birthYear: number;
  syncedAt: string;
  period: string;
  results: Results;
  ignored: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type SwimmerSummary = { id: string; name: string };

export function decodeSwimmerList(value: unknown): {
  swimmers: SwimmerSummary[];
  invalidIds: string[];
} {
  if (!isRecord(value) || !Array.isArray(value.swimmers) || !Array.isArray(value.invalidIds)) {
    throw new Error('La liste des nageurs enregistrés est invalide.');
  }
  const swimmers = value.swimmers.map((item: unknown) => {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !/^\d{1,20}$/.test(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim()
    ) {
      throw new Error('La liste des nageurs enregistrés est invalide.');
    }
    return { id: item.id, name: item.name };
  });
  const invalidIds = value.invalidIds.map((id: unknown) => {
    if (typeof id !== 'string' || !/^\d{1,20}$/.test(id))
      throw new Error('La liste des nageurs enregistrés est invalide.');
    return id;
  });
  return { swimmers, invalidIds };
}

export function decodeSyncedProfile(value: unknown, athleteId: string): SyncedProfile {
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    value.athleteId !== athleteId ||
    !isRecord(value.athlete) ||
    typeof value.athlete.name !== 'string' ||
    !value.athlete.name.trim() ||
    (value.athlete.sex !== 'femmes' && value.athlete.sex !== 'hommes') ||
    typeof value.athlete.birthYear !== 'number' ||
    !Number.isInteger(value.athlete.birthYear) ||
    typeof value.syncedAt !== 'string' ||
    Number.isNaN(Date.parse(value.syncedAt)) ||
    typeof value.period !== 'string' ||
    !/^(?:alltime|season:\d{4})$/.test(value.period) ||
    !Array.isArray(value.performances)
  ) {
    throw new Error('Les données synchronisées sont invalides ou ne correspondent pas au nageur.');
  }
  const results: Results = { '25m': {}, '50m': {} };
  let ignored = 0;
  for (const item of value.performances) {
    if (
      !isRecord(item) ||
      typeof item.time !== 'string' ||
      parseTime(item.time) === null ||
      typeof item.course !== 'string' ||
      typeof item.split !== 'boolean' ||
      (typeof item.event !== 'string' && item.event !== null) ||
      (item.date != null && (typeof item.date !== 'string' || !isCalendarDate(item.date)))
    ) {
      throw new Error('Une performance synchronisée est invalide.');
    }
    if (
      item.split ||
      item.event === null ||
      !events.includes(item.event) ||
      (item.course !== '25m' && item.course !== '50m')
    ) {
      ignored++;
      continue;
    }
    const previous = results[item.course][item.event];
    const date = item.date == null ? null : item.date;
    if (
      !previous ||
      parseTime(item.time)! < parseTime(previous.time)! ||
      (parseTime(item.time) === parseTime(previous.time) && !previous.date && date)
    ) {
      results[item.course][item.event] = { time: item.time, date };
    }
  }
  if (!Object.keys(results['25m']).length && !Object.keys(results['50m']).length) {
    throw new Error('Aucun meilleur temps individuel compatible avec les bassins de 25 m ou 50 m.');
  }
  return {
    name: value.athlete.name,
    sex: value.athlete.sex,
    birthYear: value.athlete.birthYear,
    syncedAt: value.syncedAt,
    period: value.period,
    results,
    ignored,
  };
}
