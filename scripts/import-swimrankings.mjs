import { chromium } from 'playwright';
import { readAthletePage } from './swimrankings-page.mjs';

const args = process.argv.slice(2);
const headed = args.includes('--headed');
const ids = args.filter((arg) => arg !== '--headed');

if (ids.length !== 1 || !/^\d+$/.test(ids[0])) {
  console.error('Utilisation : node scripts/import-swimrankings.mjs <athleteId> [--headed]');
  process.exitCode = 1;
} else {
  const athleteId = ids[0];
  let browser;
  try {
    browser = await chromium.launch({ headless: !headed });
    const page = await browser.newPage();
    if (headed)
      console.error(
        'Terminez toute vérification de sécurité ou connexion demandée dans le navigateur.'
      );
    console.log(JSON.stringify(await readAthletePage(page, athleteId), null, 2));
  } catch (error) {
    console.error(
      `Import Swimrankings impossible : ${error instanceof Error ? error.message : String(error)}`
    );
    process.exitCode = 1;
  } finally {
    await browser?.close();
  }
}
