import { existsSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

// Vitest runs this once, before any test. It builds an empty database from our
// migrations, so tests never touch your development data. A separate database
// is needed because audit rows cannot be deleted afterwards.

const TEST_DATABASE = 'driftline_test';

export default async function setup() {
  // Tests start in the repo root. GitHub has no .env: it sets the variables itself.
  if (existsSync('.env')) process.loadEnvFile('.env');
  const appUrl = process.env.DATABASE_URL;
  const ownerUrl = process.env.MIGRATION_DATABASE_URL;
  if (!appUrl || !ownerUrl) {
    throw new Error('Database settings are missing. Copy .env.example to .env.');
  }

  await runAsOwner(ownerUrl, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${TEST_DATABASE}`);
  });
  await runAsOwner(useTestDatabase(ownerUrl), (client) =>
    migrate(drizzle(client), { migrationsFolder: 'api/src/db/migrations' }),
  );

  // The test processes start after this and inherit it.
  process.env.DATABASE_URL = useTestDatabase(appUrl);
  process.env.BETTER_AUTH_URL = 'http://localhost:5173';
  process.env.BETTER_AUTH_SECRET = 'only-for-tests-only-for-tests-only-for-tests';
  // No test may ask the real AI, also not by mistake. They use fake-ai.ts.
  process.env.AI_API_KEY = 'only-for-tests';
  process.env.AI_API_URL = 'http://ai.invalid';
  process.env.AI_QUIET_MS = '0';
  // The model takes 450 MB in each test process. Only search.test.ts turns it on.
  process.env.SEARCH_BY_MEANING = 'off';
}

async function runAsOwner(url: string, work: (client: pg.Client) => Promise<void>) {
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    await work(client);
  } catch (cause) {
    throw new Error('Could not build the test database. See "Set up the database" in docs/SETUP.md.', {
      cause,
    });
  } finally {
    await client.end();
  }
}

function useTestDatabase(url: string) {
  const testUrl = new URL(url);
  testUrl.pathname = TEST_DATABASE;
  return testUrl.toString();
}
