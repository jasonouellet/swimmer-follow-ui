import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLocalApi } from '../scripts/local-api.mjs';

test('enregistre et recharge un JSON local sans écraser les données en cas d’échec', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'swimmer-api-test-'));
  let fails = false;
  const athlete = {
    athleteId: '123',
    athlete: { name: 'Exemple' },
    performances: [],
  };
  const api = createLocalApi({
    directory,
    getAthlete: async () => {
      if (fails) throw new Error('Service indisponible');
      return athlete;
    },
  });
  const server = createServer(
    (request, response) => void api(request, response, () => response.writeHead(404).end())
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Serveur de test indisponible');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(`${base}/api/swimmers/123`)).status, 404);
    assert.equal(
      (
        await fetch(`${base}/api/swimmers/123`, {
          method: 'POST',
          headers: { Origin: 'https://unrelated.example' },
        })
      ).status,
      403
    );
    const saved = await fetch(`${base}/api/swimmers/123`, {
      method: 'POST',
      headers: { Origin: base },
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(JSON.parse(await readFile(join(directory, '123.json'), 'utf8')), athlete);
    assert.deepEqual(await (await fetch(`${base}/api/swimmers/123`)).json(), athlete);
    fails = true;
    assert.equal(
      (
        await fetch(`${base}/api/swimmers/123`, {
          method: 'POST',
          headers: { Origin: base },
        })
      ).status,
      502
    );
    assert.deepEqual(JSON.parse(await readFile(join(directory, '123.json'), 'utf8')), athlete);
    assert.equal((await fetch(`${base}/api/swimmers/abc`)).status, 404);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
    await unlink(join(directory, '123.json'));
    await rmdir(directory);
  }
});

test('liste les fichiers locaux valides et signale les fichiers invalides', async () => {
  const root = await mkdtemp(join(tmpdir(), 'swimmer-list-test-'));
  const directory = join(root, 'nageurs');
  const api = createLocalApi({ directory });
  const server = createServer(
    (request, response) => void api(request, response, () => response.writeHead(404).end())
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Serveur de test indisponible');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.deepEqual(await (await fetch(`${base}/api/swimmers`)).json(), {
      swimmers: [],
      invalidIds: [],
    });
    assert.equal(
      (
        await fetch(`${base}/api/swimmers`, {
          headers: { Origin: 'https://unrelated.example' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${base}/api/swimmers`, {
          method: 'POST',
          headers: { Origin: base },
        })
      ).status,
      405
    );
    await mkdir(directory);
    await writeFile(
      join(directory, '2.json'),
      JSON.stringify({ athleteId: '2', athlete: { name: 'Zoé' } })
    );
    await writeFile(
      join(directory, '1.json'),
      JSON.stringify({ athleteId: '1', athlete: { name: 'Alice' } })
    );
    await writeFile(join(directory, '3.json'), '{');
    await writeFile(
      join(directory, '4.json'),
      JSON.stringify({ athleteId: '5', athlete: { name: 'Erreur' } })
    );
    await writeFile(join(directory, 'autre.json'), '{');
    const response = await fetch(`${base}/api/swimmers`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      swimmers: [
        { id: '1', name: 'Alice' },
        { id: '2', name: 'Zoé' },
      ],
      invalidIds: ['3', '4'],
    });
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
    for (const file of ['1.json', '2.json', '3.json', '4.json', 'autre.json'])
      await unlink(join(directory, file));
    await rmdir(directory);
    await rmdir(root);
  }
});

test('accepte uniquement la même origine HTTPS pour les requêtes locales chiffrées', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'swimmer-https-test-'));
  const api = createLocalApi({
    directory,
    getAthlete: async (id) => ({ athleteId: id }),
  });
  async function request(origin, method = 'GET', url = '/api/swimmers', http2 = false) {
    let status;
    const response = {
      writeHead(code) {
        status = code;
        return this;
      },
      end() {},
    };
    const headers = http2
      ? { ':authority': '127.0.0.1:5173', origin }
      : { host: '127.0.0.1:5173', origin };
    await api(
      {
        socket: { remoteAddress: '127.0.0.1', encrypted: true },
        headers,
        method,
        url,
      },
      response,
      () => assert.fail('route non traitée')
    );
    return status;
  }
  try {
    assert.equal(await request('https://127.0.0.1:5173'), 200);
    assert.equal(await request('http://127.0.0.1:5173'), 403);
    assert.equal(await request('https://unrelated.example'), 403);
    assert.equal(await request('https://127.0.0.1:5173', 'GET', '/api/swimmers', true), 200);
    assert.equal(await request('https://unrelated.example', 'GET', '/api/swimmers', true), 403);
    assert.equal(await request(undefined, 'POST', '/api/swimmers/123'), 403);
    assert.equal(await request('https://127.0.0.1:5173', 'POST', '/api/swimmers/123'), 200);
  } finally {
    await unlink(join(directory, '123.json'));
    await rmdir(directory);
  }
});
