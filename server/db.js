import { mkdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export async function connect({ url = process.env.DATABASE_URL, local = '.data/postgres' } = {}) {
  if (url) {
    const ssl = process.env.DB_TLS === 'true' ? {
      rejectUnauthorized: true,
      ca: process.env.DB_CA_FILE ? await readFile(process.env.DB_CA_FILE, 'utf8') : undefined
    } : undefined;
    const pool = new pg.Pool({ connectionString: url, ssl, max: 12, connectionTimeoutMillis: 7000 });
    pool.on('error', () => console.error('A PostgreSQL connection closed unexpectedly.'));
    return {
      query: pool.query.bind(pool),
      close: pool.end.bind(pool),
      transaction: async (operation) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await operation(client);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally { client.release(); }
      }
    };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production.');
  if (local !== 'memory://') await mkdir(local, { recursive:true, mode:0o700 });
  const client = await PGlite.create(local);
  const adapt = (connection) => ({
    async query(...args) {
      const result = await connection.query(...args);
      return { ...result, rowCount:result.fields.length ? result.rows.length : result.affectedRows };
    }
  });
  return {
    ...adapt(client),
    transaction:(operation)=>client.transaction((tx)=>operation(adapt(tx))),
    close:client.close.bind(client)
  };
}

export async function migrate(db) {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(7540041)');
    for (const statement of sql.split(';').map((item) => item.trim()).filter(Boolean)) {
      await tx.query(statement);
    }
  });
}
