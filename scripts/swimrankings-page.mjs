import { normalizeAthlete } from './swimrankings-data.mjs';

export async function readAthletePage(page, athleteId) {
  const url = new URL('https://www.swimrankings.net/index.php');
  url.search = new URLSearchParams({
    page: 'athleteDetail',
    athleteId,
    athletePage: 'PBEST',
  }).toString();
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  try {
    await page.locator('table.athleteBest').first().waitFor({ state: 'attached', timeout: 45_000 });
  } catch (error) {
    throw new Error(
      'Impossible d’accéder aux meilleurs temps. Swimrankings peut demander une vérification ou une connexion, ou l’identifiant peut être invalide.',
      { cause: error }
    );
  }

  const currentUrl = new URL(page.url());
  if (
    currentUrl.hostname !== 'www.swimrankings.net' ||
    currentUrl.searchParams.get('athleteId') !== athleteId
  ) {
    throw new Error('La page ouverte ne correspond pas à l’identifiant demandé.');
  }
  const raw = await page.evaluate(() => {
    const nameElement = document.querySelector('#athleteinfo #name');
    const text = nameElement?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const match = /^(.*?)\s*\((\d{4})\s*\)/.exec(text);
    const image = nameElement?.querySelector('img')?.getAttribute('src')?.split('/').pop() ?? '';
    const tables = Array.from(document.querySelectorAll('table.athleteBest'));
    const rows = tables.flatMap((table) =>
      Array.from(table.querySelectorAll('tr'))
        .filter((row) => row.querySelector('td.event'))
        .map((row) => {
          const getText = (selector) =>
            row.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
          const result = row.querySelector('td.time a');
          const meet = row.querySelector('td.name a');
          return {
            event: getText('td.event'),
            course: getText('td.course'),
            time: getText('td.time'),
            points: getText('td.code'),
            date: getText('td.date'),
            city: getText('td.city'),
            meet: meet?.getAttribute('title')?.trim() || getText('td.name'),
            resultUrl: result?.href ?? '',
          };
        })
    );
    const period = document.querySelector('select[name="pbestSeason"]')?.value ?? '';
    return {
      name: match?.[1] ?? '',
      birthYear: match?.[2] ?? '',
      genderImage: image,
      period,
      rows,
    };
  });
  if (raw.period !== '-1')
    throw new Error('La page ne présente pas les meilleurs temps « Alltime ».');
  return {
    ...normalizeAthlete(raw, athleteId, url.href),
    syncedAt: new Date().toISOString(),
  };
}
