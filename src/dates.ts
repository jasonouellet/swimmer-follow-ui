export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function competitionAgeForYear(birthYear: number, year: number): number | null {
  const age = year - birthYear;
  return Number.isInteger(birthYear) && Number.isInteger(year) && age >= 1 && age <= 100
    ? age
    : null;
}

export function elapsedCalendarDays(value: string, today: Date): number | null {
  if (!isCalendarDate(value)) return null;
  const date = Date.parse(`${value}T00:00:00.000Z`);
  const currentDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return (currentDay - date) / 86_400_000;
}
