import provincial from '../data/standards_provinciaux_qc_2026_2027.json' with { type: 'json' };
import national from '../data/normes_natation_canada_2025_2028.json' with { type: 'json' };
import regional from '../data/standards_regionaux_2019_2020.json' with { type: 'json' };

export type Sex = 'femmes' | 'hommes';
export type Pool = '25m' | '50m';
export type Program =
  | 'espoir'
  | 'championnat'
  | 'bonus'
  | 'coupe-a'
  | 'coupe-b'
  | 'mini'
  | 'regional'
  | 'omnium'
  | 'essais-senior'
  | 'essais-junior'
  | 'usport';

export const programs: { value: Program; label: string; note: string }[] = [
  {
    value: 'espoir',
    label: 'Coupe Espoir',
    note: 'Standards provinciaux 2026–2027 · 12 ans et moins à 17 ans',
  },
  {
    value: 'championnat',
    label: 'Championnat québécois',
    note: 'Qualification · standards provinciaux 2026–2027',
  },
  {
    value: 'bonus',
    label: 'Championnat québécois · bonus',
    note: 'Épreuves bonus · une qualification préalable peut être nécessaire',
  },
  {
    value: 'coupe-a',
    label: 'Coupe du Québec · A ouvert',
    note: 'Standards provinciaux 2026–2027 · catégorie ouverte',
  },
  {
    value: 'coupe-b',
    label: 'Coupe du Québec · B',
    note: 'Standards provinciaux 2026–2027 · 17 ans et plus',
  },
  {
    value: 'mini',
    label: 'Mini Coupe',
    note: 'Standards provinciaux 2026–2027 · bassin de 25 m',
  },
  {
    value: 'regional',
    label: 'Régional · archives',
    note: 'Standards régionaux 2019–2020 · archives, à ne pas considérer comme actuels',
  },
  {
    value: 'omnium',
    label: 'Omnium canadien',
    note: 'Normes de Natation Canada 2025–2028 · selon le bassin',
  },
  {
    value: 'essais-senior',
    label: 'Essais canadiens · senior',
    note: 'Normes de Natation Canada 2025–2028 · grand bassin seulement',
  },
  {
    value: 'essais-junior',
    label: 'Essais canadiens · junior',
    note: 'Normes de Natation Canada 2025–2028 · admissibilité selon l’année de naissance',
  },
  {
    value: 'usport',
    label: 'Essais canadiens · USport',
    note: 'Petit bassin · réservé aux participants des championnats USport',
  },
];

export function poolForProgramSelection(program: Program, currentPool: Pool): Pool {
  if (program === 'omnium' || program === 'essais-senior' || program === 'essais-junior')
    return '50m';
  if (program === 'usport') return '25m';
  return currentPool;
}

export function supportsPool(program: Program, pool: Pool): boolean {
  if (program === 'essais-senior' || program === 'essais-junior') return pool === '50m';
  if (program === 'usport') return pool === '25m';
  return true;
}

export const events = [
  '50m libre',
  '100m libre',
  '200m libre',
  '400m libre',
  '800m libre',
  '1500m libre',
  '50m dos',
  '100m dos',
  '200m dos',
  '50m brasse',
  '100m brasse',
  '200m brasse',
  '50m papillon',
  '100m papillon',
  '200m papillon',
  '100m QNI',
  '200m QNI',
  '400m QNI',
];

export function parseTime(value: string): number | null {
  const match = /^(?:(\d+):([0-5]\d)|(\d+))\.(\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  const seconds = match[1] ? Number(match[1]) * 60 + Number(match[2]) : Number(match[3]);
  const hundredths = seconds * 100 + Number(match[4].padEnd(2, '0'));
  return hundredths > 0 && Number.isSafeInteger(hundredths) ? hundredths : null;
}

export function formatTime(hundredths: number): string {
  const minutes = Math.floor(hundredths / 6000);
  const seconds = Math.floor((hundredths % 6000) / 100);
  const fraction = String(hundredths % 100).padStart(2, '0');
  return minutes
    ? `${minutes}:${String(seconds).padStart(2, '0')}.${fraction}`
    : `${seconds}.${fraction}`;
}

type ProvincialEvent = {
  Coupe_du_Quebec?: Record<string, string | null>;
  Coupe_Espoir?: Record<string, string | null>;
  Championnat_quebecois?: Record<string, { qualification: string | null; bonus: string | null }>;
};

const provincialSections: {
  sexe: string;
  bassin: string;
  epreuves: Record<string, ProvincialEvent>;
}[] = provincial.sections;
const nationalCategories: Record<
  Sex,
  Record<
    string,
    {
      Essais: Record<string, string | null>;
      Omnium_canadien: Record<string, string | null>;
    }
  >
> = national.categories;
const regionalCategories: Record<string, Record<string, string | null>> = regional.categories;
const miniEvents: Record<string, Record<string, string | null>> = provincial.mini_coupe.epreuves;

function nationalEvent(event: string): string {
  return event
    .replace('m libre', ' L')
    .replace('m dos', ' D')
    .replace('m brasse', ' B')
    .replace('m papillon', ' P')
    .replace('m QNI', ' QNI');
}

export function standardFor(
  event: string,
  sex: Sex,
  age: number,
  pool: Pool,
  program: Program
): string | null {
  if (!Number.isInteger(age) || age < 1 || age > 100) return null;
  if (program === 'regional') {
    if (pool !== '25m' || age < 11) return null;
    return (
      regionalCategories[sex === 'femmes' ? 'filles' : 'garcons'][event.replace('m ', ' ')] ?? null
    );
  }
  if (program === 'mini') {
    if (pool !== '25m' || age > 12) return null;
    const key = age <= 8 ? '8 ans -' : `${age} ans`;
    return miniEvents[event]?.[key] ?? null;
  }
  if (program === 'omnium' || program.startsWith('essais-') || program === 'usport') {
    const entry = nationalCategories[sex][nationalEvent(event)];
    if (!entry) return null;
    if (program === 'omnium') return entry.Omnium_canadien[pool === '25m' ? 'PB' : 'GB'] ?? null;
    if (program === 'usport') return pool === '25m' ? (entry.Essais.Usport_PB ?? null) : null;
    if (pool !== '50m') return null;
    return entry.Essais[program === 'essais-senior' ? 'Senior' : 'Junior'] ?? null;
  }
  const section = provincialSections.find((item) => item.sexe === sex && item.bassin === pool);
  const entry = section?.epreuves[event];
  if (!entry) return null;
  if (program === 'coupe-a') return entry.Coupe_du_Quebec?.A_Ouvert ?? null;
  if (program === 'coupe-b')
    return age >= 17 ? (entry.Coupe_du_Quebec?.B_17_ans_plus ?? null) : null;
  if (program === 'espoir') {
    if (age > 17) return null;
    return entry.Coupe_Espoir?.[age <= 12 ? '12 ans -' : `${age} ans`] ?? null;
  }
  const ageKey = age <= 12 ? '12 ans -' : age >= 17 ? '17 ans +' : `${age} ans`;
  return (
    entry.Championnat_quebecois?.[ageKey]?.[program === 'bonus' ? 'bonus' : 'qualification'] ?? null
  );
}

export type Comparison = {
  event: string;
  best: string;
  standard: string;
  bestTime: number | null;
  standardTime: number | null;
  status: 'reached' | 'upcoming' | 'missing' | 'unavailable' | 'proven';
  gap: number | null;
};

export function compare(event: string, best: string, standard: string | null): Comparison {
  const bestTime = parseTime(best);
  const standardTime = standard ? parseTime(standard) : null;
  let status: Comparison['status'];
  if (standard === 'Temps prouvé') status = bestTime === null ? 'missing' : 'proven';
  else if (standardTime === null) status = 'unavailable';
  else if (bestTime === null) status = 'missing';
  else status = bestTime <= standardTime ? 'reached' : 'upcoming';
  return {
    event,
    best,
    standard: standard ?? '',
    bestTime,
    standardTime,
    status,
    gap: bestTime !== null && standardTime !== null ? bestTime - standardTime : null,
  };
}

export function improvementPercent(comparison: Comparison): number | null {
  if (comparison.bestTime === null || comparison.bestTime <= 0 || comparison.gap === null)
    return null;
  return (Math.max(0, comparison.gap) / comparison.bestTime) * 100;
}

export function compareImprovements(a: Comparison, b: Comparison): number {
  const first = improvementPercent(a);
  const second = improvementPercent(b);
  if (first === null) return second === null ? 0 : 1;
  if (second === null) return -1;
  return first - second;
}

const overviewPrograms: Program[] = [
  'mini',
  'espoir',
  'championnat',
  'coupe-a',
  'coupe-b',
  'omnium',
  'essais-senior',
];

const levelPrograms: Program[] = [
  'essais-senior',
  'omnium',
  'coupe-a',
  'coupe-b',
  'championnat',
  'espoir',
  'mini',
];

export function highestReachedProgram(
  bestTimes: ReadonlyArray<{ event: string; time: string }>,
  sex: Sex,
  age: number,
  pool: Pool
): Program | null {
  return (
    levelPrograms.find((program) =>
      bestTimes.some(({ event, time }) => {
        const bestTime = parseTime(time);
        const standard = standardFor(event, sex, age, pool, program);
        const standardTime = standard ? parseTime(standard) : null;
        return bestTime !== null && standardTime !== null && bestTime <= standardTime;
      })
    ) ?? null
  );
}

export function overviewFor(event: string, best: string, sex: Sex, age: number, pool: Pool) {
  const bestTime = parseTime(best);
  if (bestTime === null) return { reached: [], next: [] };

  const standards = overviewPrograms.flatMap((program) => {
    const time = standardFor(event, sex, age, pool, program);
    const value = time ? parseTime(time) : null;
    const label = programs.find((item) => item.value === program)?.label;
    return time && value !== null && label
      ? [{ program, label, time, value, gap: bestTime - value }]
      : [];
  });
  const reached = standards.filter((item) => item.gap <= 0).sort((a, b) => a.value - b.value);
  const upcoming = standards.filter((item) => item.gap > 0).sort((a, b) => a.gap - b.gap);
  return {
    reached,
    next: upcoming.filter((item) => item.gap === upcoming[0]?.gap),
  };
}
