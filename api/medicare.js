import express from 'express';
import { connect, migrate } from '../server/db.js';
import { makeStorage } from '../server/storage.js';

function productionOrigin() {
  const configured = process.env.PUBLIC_ORIGIN?.trim();
  const hostname = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const input = configured || (hostname && `https://${hostname}`);
  const url = input && URL.canParse(input) ? new URL(input) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Set PUBLIC_ORIGIN to the production HTTPS origin.');
  }
  return url.origin;
}

async function initialize() {
  const origin = productionOrigin();
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  process.env.NODE_ENV = 'production';
  if (process.env.VERCEL === '1') process.env.TRUST_PROXY ??= '1';
  const storage = makeStorage();
  // Authentication sets its cookie policy when the module is first loaded.
  const { makeApp } = await import('../server/app.js');
  const db = await connect();
  try {
    await migrate(db);
    // Keep the existing Express HTTPS origin guard and reset links on the canonical domain.
    process.env.PUBLIC_ORIGIN = origin;
    return makeApp({ db, storage, origin, demo: false, reportMaxMb: 4 });
  } catch (error) {
    await db.close();
    throw error;
  }
}

const handler = express();
handler.disable('x-powered-by');
let ready;

// The Node runtime passes raw request streams to exported Express apps.
handler.use(async (request, response) => {
  const requestUrl = new URL(request.url, 'http://localhost');
  if (requestUrl.pathname === '/api/medicare') {
    // Restore the public path if the platform passes the rewrite destination to Node.
    const path = requestUrl.searchParams.get('__medicare_path');
    if (!path || !/^[a-zA-Z0-9/_-]+$/.test(path)) {
      response.set('Cache-Control', 'no-store').status(404).json({ error: 'Page not found.' });
      return;
    }
    requestUrl.searchParams.delete('__medicare_path');
    request.url = request.originalUrl = '/api/' + path + requestUrl.search;
  }
  ready ??= initialize().catch((error) => {
    console.error('MediCare startup failed', error.code || error.name);
    ready = undefined;
    throw error;
  });
  let app;
  try {
    app = await ready;
  } catch {
    response.set('Cache-Control', 'no-store').status(503).json({ error: 'The care portal is temporarily unavailable.' });
    return;
  }
  app(request, response);
});

export default handler;
