import { lstat, mkdir, mkdtemp, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

function readApiOrigin(value) {
  const input = value?.trim() ?? '';
  const origin = URL.canParse(input) ? new URL(input) : null;
  if (!origin || origin.protocol !== 'https:' || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Set MEDICARE_API_ORIGIN to the HTTPS origin of the deployed Express API.');
  }
  return origin.origin;
}

const apiOrigin = readApiOrigin(process.env.MEDICARE_API_ORIGIN);
const projectRoot = await realpath(fileURLToPath(new URL('..', import.meta.url)));
const vercelDir = join(projectRoot, '.vercel');
await mkdir(vercelDir, { recursive: true });
if (relative(vercelDir, await realpath(vercelDir))) {
  throw new Error('The .vercel directory must be inside this project.');
}

const staging = await mkdtemp(join(vercelDir, 'medicare-build-'));
if (relative(staging, await realpath(staging))) {
  throw new Error('The Vercel staging directory must be inside this project.');
}
const destination = join(vercelDir, 'output');
const staticOutput = join(staging, 'static');
const apiHeaders = { 'x-vercel-enable-rewrite-caching': '0', 'Cache-Control': 'private, no-store' };
const configuration = {
  version: 3,
  routes: [
    {
      src: '^/.*$',
      headers: {
        'Content-Security-Policy': "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; style-src 'self' 'unsafe-inline'",
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff'
      },
      continue: true
    },
    { src: '^/api$', dest: `${apiOrigin}/api`, headers: apiHeaders },
    { src: '^/api/(.*)$', dest: `${apiOrigin}/api/$1`, headers: apiHeaders },
    { handle: 'filesystem' }
  ]
};

try {
  await build({ root: projectRoot, build: { outDir: staticOutput } });
  if (!(await stat(join(staticOutput, 'index.html'))).isFile()) {
    throw new Error('The Vercel build did not produce index.html.');
  }
  await writeFile(join(staging, 'config.json'), JSON.stringify(configuration, null, 2) + '\n');

  const existing = await lstat(destination).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) {
    if (!existing.isDirectory() || relative(destination, await realpath(destination))) {
      throw new Error('The Vercel output path must be a directory inside this project.');
    }
    await rm(destination, { recursive: true });
  }
  await rename(staging, destination);
  console.log('Vercel frontend artifact prepared in .vercel/output.');
} finally {
  await rm(staging, { recursive: true, force: true });
}
