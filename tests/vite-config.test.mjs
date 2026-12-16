import { strict as assert } from 'node:assert';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { isFileServingAllowed, loadConfigFromFile, resolveConfig } from 'vite';

async function loadConfiguration(directory) {
  process.env.SWIMMER_DATA_DIR = directory;
  const previous = process.env.API_BASE_URL;
  process.env.API_BASE_URL = 'https://localhost:8080';
  try {
    const result = await loadConfigFromFile(
      { command: 'build', mode: 'development' },
      resolve('vite.config.ts')
    );
    if (!result) throw new Error('Configuration Vite introuvable');
    return result.config;
  } finally {
    if (previous === undefined) delete process.env.API_BASE_URL;
    else process.env.API_BASE_URL = previous;
  }
}

test('protège le répertoire configuré et conserve l’accès par l’API locale', async () => {
  const previous = process.env.SWIMMER_DATA_DIR;
  const root = await mkdtemp(join(tmpdir(), 'swimmer-vite-'));
  const directory = join(root, 'nageurs[1]');
  const alias = join(root, 'alias');
  try {
    await mkdir(directory);
    await symlink(directory, alias);
    await writeFile(
      join(directory, '123.json'),
      JSON.stringify({ athleteId: '123', athlete: { name: 'Exemple' } })
    );
    const config = await loadConfiguration(alias);
    const resolved = await resolveConfig(
      {
        ...config,
        configFile: false,
        server: {
          ...config.server,
          fs: { ...config.server.fs, allow: [root] },
        },
      },
      'serve',
      'development'
    );
    assert.equal(isFileServingAllowed(resolved, `/@fs/${directory}/123.json`), false);
    assert.equal(isFileServingAllowed(resolved, `/@fs/${alias}/123.json`), false);
    assert.equal(isFileServingAllowed(resolved, `/@fs/${root}/other.json`), true);

    const plugin = config.plugins.find((item) => item?.name === 'local-swimmer-api');
    assert.ok(plugin);
    for (const hook of ['configureServer', 'configurePreviewServer']) {
      let middleware;
      plugin[hook]({
        middlewares: {
          use(handler) {
            middleware = handler;
          },
        },
      });
      let status;
      let body;
      await middleware(
        {
          socket: { remoteAddress: '127.0.0.1', encrypted: true },
          headers: { host: '127.0.0.1:5173', origin: 'https://127.0.0.1:5173' },
          method: 'GET',
          url: '/api/swimmers/123',
        },
        {
          writeHead(code) {
            status = code;
            return this;
          },
          end(value) {
            body = value;
          },
        },
        () => assert.fail('route non traitée')
      );
      assert.equal(status, 200);
      assert.equal(JSON.parse(body).athleteId, '123');
    }
  } finally {
    if (previous === undefined) delete process.env.SWIMMER_DATA_DIR;
    else process.env.SWIMMER_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test('refuse un répertoire de données dans les fichiers publics ou les sources', async () => {
  const previous = process.env.SWIMMER_DATA_DIR;
  try {
    for (const directory of ['public', 'dist', 'src', '.']) {
      await assert.rejects(loadConfiguration(directory), /SWIMMER_DATA_DIR/);
    }
  } finally {
    if (previous === undefined) delete process.env.SWIMMER_DATA_DIR;
    else process.env.SWIMMER_DATA_DIR = previous;
  }
});

test('résout le préfixe ~/ dans le répertoire personnel', async () => {
  const previous = process.env.SWIMMER_DATA_DIR;
  try {
    const config = await loadConfiguration('~/swimmer-vite-test-donnees');
    const resolved = await resolveConfig(
      {
        ...config,
        configFile: false,
        server: {
          ...config.server,
          fs: { ...config.server.fs, allow: [homedir()] },
        },
      },
      'serve',
      'development'
    );
    assert.equal(
      isFileServingAllowed(resolved, `/@fs/${homedir()}/swimmer-vite-test-donnees/123.json`),
      false
    );
  } finally {
    if (previous === undefined) delete process.env.SWIMMER_DATA_DIR;
    else process.env.SWIMMER_DATA_DIR = previous;
  }
});
