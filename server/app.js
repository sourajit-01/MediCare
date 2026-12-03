import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { authenticate, authRoutes } from './auth.js';
import { clinicRoutes } from './clinic.js';
import { assistant } from './assistant.js';
import { allow, HttpError } from './security.js';

function parseAdditionalOrigins(value) {
  if (!value.trim()) return [];
  return value.split(',').map((entry) => {
    const origin = entry.trim();
    const url = URL.canParse(origin) ? new URL(origin) : null;
    if (!url || url.protocol !== 'https:' || url.origin !== origin || origin.includes('*')) {
      throw new Error('ADDITIONAL_PUBLIC_ORIGINS must contain comma-separated canonical HTTPS origins.');
    }
    return origin;
  });
}

export function makeApp({
  db,
  storage,
  demo = false,
  origin = process.env.PUBLIC_ORIGIN || 'http://localhost:3001',
  additionalOrigins = process.env.ADDITIONAL_PUBLIC_ORIGINS || '',
  reportMaxMb = process.env.VERCEL === '1' ? 4 : 8
}) {
  const app = express();
  const production = process.env.NODE_ENV==='production';
  if (production && (!process.env.PUBLIC_ORIGIN || !origin.startsWith('https://'))) throw new Error('Set PUBLIC_ORIGIN to your HTTPS origin.');
  const origins = new Set([new URL(origin).origin, ...parseAdditionalOrigins(additionalOrigins)]);
  if (!production) for (const host of ['localhost','127.0.0.1']) for (const port of [3001,5173]) origins.add('http://'+host+':'+port);
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
  app.use(helmet({ contentSecurityPolicy:{ directives:{ 'script-src':["'self'"], 'style-src':["'self'","'unsafe-inline'"], 'img-src':["'self'",'data:'], 'upgrade-insecure-requests': production ? [] : null } }, strictTransportSecurity:production ? undefined : false }));
  app.use('/api', (req,res,next) => {
    res.set('Cache-Control','no-store');
    const safe = ['GET','HEAD','OPTIONS'].includes(req.method);
    if (!safe && !origins.has(req.get('Origin'))) throw new HttpError(403,'This browser origin is not allowed.');
    next();
  });
  app.use('/api', rateLimit({ windowMs:60_000,limit:180,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many requests. Try again in a minute.'} }));
  app.use('/api', express.json({ limit:'64kb' }), cookieParser());
  app.get('/api/health', async (req,res) => { await db.query('SELECT 1'); res.json({ status:'ok' }); });
  app.get('/api/config', (req,res) => res.json({
    demo,
    aiEnabled:Boolean(process.env.OPENAI_API_KEY),
    scriptedGuidance:process.env.CARE_GUIDANCE_MODE === 'scripted',
    reportMaxMb
  }));
  app.use('/api/auth',authRoutes({ db,demo,origin }));
  app.use('/api',authenticate(db));
  app.post('/api/chat', allow('patient','doctor'), rateLimit({ windowMs:60_000, limit:12, keyGenerator:(req)=>req.user.id, message:{error:'Please pause before sending another message.'} }), (req,res) => assistant(req,res,{ demo }));
  app.use('/api',clinicRoutes({ db,storage,reportMaxMb }));
  app.use('/api',(req,res) => res.status(404).json({ error:'Page not found.' }));

  const dist = fileURLToPath(new URL('../dist/',import.meta.url));
  if (existsSync(dist)) {
    app.use('/assets',express.static(dist+'assets',{ maxAge:'1y',immutable:true }));
    app.use(express.static(dist,{ index:false }));
    app.get('/{*path}',(req,res) => res.set('Cache-Control','no-cache').sendFile(dist+'index.html'));
  }
  app.use((error,req,res,next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ZodError) return res.status(400).json({ error:error.issues.map((issue) => (issue.path.join('.') ? issue.path.join('.')+' · ' : '')+issue.message).join(' ') });
    if (error instanceof HttpError) return res.status(error.status).json({ error:error.message });
    if (error.code==='23505' || error.code==='23503' || error.code==='40P01') return res.status(409).json({ error:'This item conflicts with an existing entry. Refresh and try again.' });
    if (error.code==='LIMIT_FILE_SIZE' || error.status===413) return res.status(413).json({ error:'The file or request is too large. Reports have a '+reportMaxMb+' MB limit.' });
    if (error.name==='MulterError' || error.status===400) return res.status(400).json({ error:'The request could not be read.' });
    console.error('Request failed',error.code || error.name);
    res.status(500).json({ error:'Something went wrong. Please try again.' });
  });
  return app;
}
