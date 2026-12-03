import { connect, migrate } from '../server/db.js';
const db = await connect();
try { await migrate(db); console.log('Database schema ready.'); } finally { await db.close(); }
