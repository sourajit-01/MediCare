import { connect, migrate } from './db.js';
import { makeStorage } from './storage.js';
import { seedDemo } from './seed.js';
import { makeApp } from './app.js';

const demo = process.env.DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production' && !process.env.DATABASE_URL;
const db = await connect({ local:demo ? '.data/demo-postgres' : '.data/postgres' });
await migrate(db);
if (demo) await seedDemo(db);
const storage = makeStorage(demo ? '.data/demo-reports' : undefined);
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || (process.env.NODE_ENV==='production'?'0.0.0.0':'127.0.0.1');
const server = makeApp({ db,storage,demo }).listen(port,host,() => console.log('MediCare AI · http://'+host+':'+port));
const stop = () => server.close(async () => { await db.close(); });
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
