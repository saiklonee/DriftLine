import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import pg from 'pg';

// The first step of `npm run db:live`. Run it on your own computer.
// It creates the two logins on the live database and saves them in two files that
// Git ignores: .env.live for the next steps, and .env.vercel to paste into Vercel.
//
// Do not create these logins in Neon's website instead. Logins made there may skip
// row-level security, and then every workspace could see every other one.

const LIVE_SITE = 'https://driftline-project.vercel.app';

if (existsSync('../.env.live')) {
  console.log('Using the logins saved in .env.live.');
} else {
  await createLogins();
}

async function createLogins() {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question('Paste the connection string from Neon: ');
  terminal.close();

  const adminUrl = answer.match(/postgres(ql)?:\/\/[^\s'"]+/)?.[0];
  if (!adminUrl) throw new Error('That is not a connection string. It starts with postgresql://');

  // Neon has two addresses for one database. The app uses the "-pooler" one, which
  // shares a few connections between many requests. Migrations need the direct one.
  const direct = new URL(adminUrl);
  direct.hostname = direct.hostname.replace('-pooler', '');
  // Encrypt the connection, and check that the server really is Neon.
  direct.search = '?sslmode=verify-full';
  const pooled = new URL(direct);
  pooled.hostname = direct.hostname.replace('.', '-pooler.');

  const ownerPassword = randomBytes(24).toString('hex');
  const appPassword = randomBytes(24).toString('hex');

  const client = new pg.Client({ connectionString: direct.toString() });
  await client.connect();
  try {
    await client.query('BEGIN');
    await saveLogin(client, 'driftline_owner', ownerPassword);
    await saveLogin(client, 'driftline_app', appPassword);
    // Lets the owner login create tables. The app login gets its rights from the
    // migrations, so it starts with none.
    const database = client.escapeIdentifier(direct.pathname.slice(1));
    await client.query(`GRANT CREATE ON DATABASE ${database} TO driftline_owner`);
    await client.query('GRANT CREATE ON SCHEMA public TO driftline_owner');
    await client.query('COMMIT');
  } finally {
    await client.end();
  }

  const migrationUrl = withLogin(direct, 'driftline_owner', ownerPassword);
  const appUrl = withLogin(pooled, 'driftline_app', appPassword);
  save('../.env.live', [`MIGRATION_DATABASE_URL=${migrationUrl}`, `DATABASE_URL=${appUrl}`]);
  save('../.env.vercel', [
    `DATABASE_URL=${appUrl}`,
    `BETTER_AUTH_URL=${LIVE_SITE}`,
    `BETTER_AUTH_SECRET=${randomBytes(32).toString('hex')}`,
  ]);
  console.log('Created the live logins. Saved .env.live and .env.vercel. Keep both private.');
}

/** Creates a login, or gives it a new password if an earlier run stopped halfway. */
async function saveLogin(client: pg.Client, name: string, password: string) {
  const { rows } = await client.query('SELECT FROM pg_roles WHERE rolname = $1', [name]);
  const action = rows.length > 0 ? 'ALTER' : 'CREATE';
  // Postgres takes no $1 here. Both values are made above, never typed by someone.
  await client.query(`${action} ROLE ${name} LOGIN PASSWORD '${password}' NOBYPASSRLS`);
}

function withLogin(address: URL, username: string, password: string) {
  const url = new URL(address);
  url.username = username;
  url.password = password;
  return url.toString();
}

function save(path: string, lines: string[]) {
  // 0o600: only your own computer account may read the file.
  writeFileSync(path, lines.join('\n') + '\n', { mode: 0o600 });
}
