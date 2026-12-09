/** Applies db/migrations/*.sql in order, once each. Usage: npm run db:migrate */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query('create table if not exists schema_migration (name text primary key, applied_at timestamptz not null default now())');
    const dir = join(process.cwd(), 'db', 'migrations');
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      const done = await client.query('select 1 from schema_migration where name = $1', [name]);
      if (done.rowCount) continue;
      await client.query('begin');
      try {
        await client.query(readFileSync(join(dir, name), 'utf8'));
        await client.query('insert into schema_migration (name) values ($1)', [name]);
        await client.query('commit');
        console.log(`applied ${name}`);
      } catch (err) {
        await client.query('rollback');
        throw err;
      }
    }
    console.log('database is up to date');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
