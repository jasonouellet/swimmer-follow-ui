import react from '@vitejs/plugin-react';
import { readFileSync, realpathSync } from 'node:fs';
import { Agent } from 'node:https';
import { homedir } from 'node:os';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { rootCertificates } from 'node:tls';
import { defineConfig, loadEnv, normalizePath } from 'vite';
import { fileURLToPath } from 'node:url';
import { createLocalApi } from './scripts/local-api.mjs';

function containsPath(parent: string, child: string) {
  const path = relative(parent, child);
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

function realPathWithMissingDirectories(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    const parent = resolve(path, '..');
    if (parent === path) throw error;
    return resolve(realPathWithMissingDirectories(parent), relative(parent, path));
  }
}

export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), [
    'API_BASE_URL',
    'DEV_TLS_',
    'API_TLS_',
    'SWIMMER_DATA_DIR',
  ]);
  const root = fileURLToPath(new URL('.', import.meta.url));
  const dataPath = env.SWIMMER_DATA_DIR || 'data/nageurs';
  const directory =
    dataPath === '~'
      ? homedir()
      : dataPath.startsWith('~/')
        ? resolve(homedir(), dataPath.slice(2))
        : resolve(root, dataPath);
  const realRoot = realPathWithMissingDirectories(root);
  const realDirectory = realPathWithMissingDirectories(directory);
  const defaultDirectory = resolve(root, 'data/nageurs');
  const realDefaultDirectory = resolve(realRoot, 'data/nageurs');
  const servedDirectories = ['public', 'dist'].map((path) =>
    realPathWithMissingDirectories(resolve(root, path))
  );
  if (
    containsPath(directory, root) ||
    containsPath(realDirectory, realRoot) ||
    (containsPath(root, directory) && !containsPath(defaultDirectory, directory)) ||
    (containsPath(realRoot, realDirectory) && !containsPath(realDefaultDirectory, realDirectory)) ||
    servedDirectories.some(
      (path) => containsPath(path, realDirectory) || containsPath(realDirectory, path)
    )
  ) {
    throw new Error('SWIMMER_DATA_DIR doit être hors du projet ou dans data/nageurs.');
  }
  const protectedPaths = [directory, realDirectory].map(
    (path) => `${normalizePath(path).replace(/([*?{}()[\]!+@\\])/g, '\\$1')}/**`
  );
  const apiUrl = env.API_BASE_URL || 'https://localhost:8080';
  if (new URL(apiUrl).protocol !== 'https:') throw new Error('API_BASE_URL doit utiliser HTTPS.');
  const serving = command === 'serve' || isPreview;
  let https: { cert: Buffer; key: Buffer } | undefined;
  let proxy:
    | {
        '/v1/swimmers': { target: string; changeOrigin: boolean; agent: Agent };
      }
    | undefined;
  if (serving) {
    try {
      https = {
        cert: readFileSync(env.DEV_TLS_CERT_FILE || '.certs/localhost.pem'),
        key: readFileSync(env.DEV_TLS_KEY_FILE || '.certs/localhost-key.pem'),
      };
      const ca = readFileSync(env.API_TLS_CA_FILE || '.certs/rootCA.pem');
      proxy = {
        '/v1/swimmers': {
          target: apiUrl,
          changeOrigin: true,
          agent: new Agent({ ca: [...rootCertificates, ca] }),
        },
      };
    } catch (error) {
      throw new Error(
        'Certificats TLS locaux indisponibles. Consultez la section HTTPS local du README.',
        { cause: error }
      );
    }
  }
  return {
    server: {
      host: '127.0.0.1',
      https,
      fs: {
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem,key}',
          '**/.certs/**',
          '**/.git/**',
          '**/data/**',
          ...protectedPaths,
        ],
      },
      proxy,
    },
    preview: { host: '127.0.0.1', https, proxy },
    plugins: [
      react(),
      {
        name: 'local-swimmer-api',
        configureServer(server) {
          server.middlewares.use(createLocalApi({ directory }));
        },
        configurePreviewServer(server) {
          server.middlewares.use(createLocalApi({ directory }));
        },
      },
    ],
  };
});
