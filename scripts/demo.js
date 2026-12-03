if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL) {
  throw new Error('The demo uses an isolated embedded PostgreSQL database.');
}
process.env.DEMO_MODE = 'true';
process.env.PORT ??= '3001';
await import('../server/index.js');
