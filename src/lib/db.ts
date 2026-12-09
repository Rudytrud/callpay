import { Pool, type PoolClient } from 'pg';
import type { Sql } from './sql';

let pool: Pool | null = null;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function wrap(runner: Pool | PoolClient, root: Pool): Sql {
  return {
    async query(text, params) {
      const res = await runner.query(text, params as unknown[]);
      return { rows: res.rows };
    },
    async tx(fn) {
      const client = await root.connect();
      try {
        await client.query('begin');
        const out = await fn(wrap(client, root));
        await client.query('commit');
        return out;
      } catch (err) {
        await client.query('rollback');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export function getSql(): Sql {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  return wrap(pool, pool);
}
