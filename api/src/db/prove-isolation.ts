import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';

// Runs prove-isolation.sql as the app login and prints each PASS line.
// It is a small script so that it also works on a laptop without psql.

// npm runs this from the api folder, so .env is one level up.
if (existsSync('../.env')) process.loadEnvFile('../.env');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');

const client = new pg.Client({ connectionString });
client.on('notice', (notice) => console.log(notice.message));

await client.connect();
try {
  await client.query(readFileSync(new URL('prove-isolation.sql', import.meta.url), 'utf8'));
  console.log('All rules hold.');
} catch (error) {
  console.error('FAIL ', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
