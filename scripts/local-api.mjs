import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { readAthletePage } from './swimrankings-page.mjs';

async function fetchAthlete(id) {
  const headed = process.env.SWIMRANKINGS_HEADED === '1';
  let browser;
  try {
    browser = await chromium.launch({ headless: !headed });
    if (headed)
      console.error(
        'Terminez toute vérification de sécurité ou connexion demandée dans le navigateur.'
      );
    return await readAthletePage(await browser.newPage(), id);
  } finally {
    await browser?.close();
  }
}

function isLocalRequest(request) {
  const remote = request.socket.remoteAddress ?? '';
  if (remote !== '::1' && !remote.startsWith('127.') && !remote.startsWith('::ffff:127.'))
    return false;
  try {
    const protocol = request.socket.encrypted ? 'https' : 'http';
    const host = request.headers[':authority'] ?? request.headers.host;
    const url = new URL(`${protocol}://${host}`);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return false;
    const origin = request.headers.origin;
    return (
      (!origin || origin === url.origin) && (request.method !== 'POST' || origin === url.origin)
    );
  } catch {
    return false;
  }
}

function send(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(value));
}

export function createLocalApi({ directory, getAthlete = fetchAthlete }) {
  let synchronizing = false;
  return async (request, response, next) => {
    const path = (request.url ?? '').split('?')[0];
    if (!path.startsWith('/api/')) return next();
    if (!isLocalRequest(request))
      return send(response, 403, {
        error: 'Le service de synchronisation est réservé au navigateur local.',
      });
    if (path === '/api/swimmers') {
      if (request.method !== 'GET') return send(response, 405, { error: 'Méthode non autorisée.' });
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if (error?.code === 'ENOENT') return send(response, 200, { swimmers: [], invalidIds: [] });
        console.error(
          'Liste des nageurs inaccessible :',
          error instanceof Error ? error.message : error
        );
        return send(response, 500, {
          error: 'Impossible de lire la liste des nageurs enregistrés.',
        });
      }
      const files = entries.filter(
        (entry) => entry.isFile() && /^\d{1,20}\.json$/.test(entry.name)
      );
      const records = await Promise.all(
        files.map(async (entry) => {
          const id = entry.name.slice(0, -5);
          try {
            const athlete = JSON.parse(await readFile(join(directory, entry.name), 'utf8'));
            if (
              athlete.athleteId !== id ||
              typeof athlete.athlete?.name !== 'string' ||
              !athlete.athlete.name.trim()
            ) {
              throw new Error('Profil invalide');
            }
            return { id, name: athlete.athlete.name };
          } catch (error) {
            console.error(
              `Fichier de nageur ${id} invalide :`,
              error instanceof Error ? error.message : error
            );
            return { id, name: null };
          }
        })
      );
      const swimmers = records
        .filter((record) => record.name !== null)
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }) || a.id.localeCompare(b.id)
        );
      return send(response, 200, {
        swimmers,
        invalidIds: records.filter((record) => record.name === null).map((record) => record.id),
      });
    }
    const match = /^\/api\/swimmers\/(\d{1,20})$/.exec(path);
    if (!match) return send(response, 404, { error: 'Route ou identifiant invalide.' });
    if (request.method !== 'GET' && request.method !== 'POST')
      return send(response, 405, { error: 'Méthode non autorisée.' });

    const id = match[1];
    const target = join(directory, `${id}.json`);
    if (request.method === 'GET') {
      try {
        const athlete = JSON.parse(await readFile(target, 'utf8'));
        if (athlete.athleteId !== id) throw new Error('Identifiant enregistré incorrect');
        return send(response, 200, athlete);
      } catch (error) {
        if (error?.code === 'ENOENT')
          return send(response, 404, {
            error: 'Aucune synchronisation enregistrée pour cet identifiant.',
          });
        console.error(
          'Lecture du nageur impossible :',
          error instanceof Error ? error.message : error
        );
        return send(response, 500, {
          error: 'La lecture du fichier JSON a échoué.',
        });
      }
    }

    if (synchronizing)
      return send(response, 409, {
        error: 'Une synchronisation est déjà en cours.',
      });
    synchronizing = true;
    let temporary;
    try {
      let athlete;
      try {
        athlete = await getAthlete(id);
      } catch (error) {
        console.error(
          'Synchronisation du nageur impossible :',
          error instanceof Error ? error.message : error
        );
        return send(response, 502, {
          error:
            'Synchronisation impossible : vérifiez Chromium et son installation, l’identifiant et l’accès à Swimrankings. Le site peut demander une vérification ou une connexion. Aucun nouveau résultat n’a été enregistré.',
        });
      }
      if (athlete.athleteId !== id)
        throw new Error('L’identifiant reçu ne correspond pas au nageur demandé.');
      await mkdir(directory, { recursive: true, mode: 0o700 });
      temporary = join(directory, `.${id}.${randomUUID()}.tmp`);
      await writeFile(temporary, `${JSON.stringify(athlete, null, 2)}\n`, {
        flag: 'wx',
        mode: 0o600,
      });
      await rename(temporary, target);
      temporary = undefined;
      return send(response, 200, athlete);
    } catch (error) {
      console.error(
        'Enregistrement du nageur impossible :',
        error instanceof Error ? error.message : error
      );
      return send(response, 500, {
        error:
          'Impossible d’enregistrer le fichier JSON. Les données précédentes ont été conservées.',
      });
    } finally {
      if (temporary) {
        try {
          await unlink(temporary);
        } catch (error) {
          if (error?.code !== 'ENOENT')
            console.error('Nettoyage du fichier temporaire impossible :', error);
        }
      }
      synchronizing = false;
    }
  };
}
