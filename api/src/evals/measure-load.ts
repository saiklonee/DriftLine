import { randomInt, randomUUID } from 'node:crypto';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { WebSocket } from 'ws';
import { startApi } from '../test/start-api.js';

// npm run load:measure
//
// How fast is the API with a lot of data and many people? Starts the real server on its own
// database, driftline_load, fills it once with made-up data, and sends real requests. The
// numbers are for this computer: the live server is smaller, and its database is elsewhere.

const DATABASE = 'driftline_load';
const MESSAGES = 100_000;
const TASKS = 500;
const PEOPLE = 50;
const PORT = 3198;
const ORIGIN = process.env.BETTER_AUTH_URL!;

const ownerUrl = process.env.MIGRATION_DATABASE_URL;
const appUrl = process.env.DATABASE_URL;
if (!ownerUrl || !appUrl) throw new Error('Copy .env.example to .env.');

await createDatabase();
const api = await startApi(PORT, { DATABASE_URL: inLoadDatabase(appUrl), AI_API_KEY: '' });
try {
  const cookies = await signUpAll();
  const place = await fillOnce(cookies);
  await measureAll(cookies, place);
} finally {
  await api.crash();
}

function inLoadDatabase(url: string) {
  const changed = new URL(url);
  changed.pathname = DATABASE;
  return changed.toString();
}

async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function createDatabase() {
  await withClient(ownerUrl!, async (client) => {
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [DATABASE]);
    if (found.rowCount === 0) await client.query(`CREATE DATABASE ${DATABASE}`);
  });
  await withClient(inLoadDatabase(ownerUrl!), async (client) => {
    const migrationsFolder = fileURLToPath(new URL('../db/migrations', import.meta.url));
    await migrate(drizzle(client), { migrationsFolder });
    await client.query('DELETE FROM rate_limit');
  });
}

type Method = 'GET' | 'POST' | 'PATCH';

async function call(cookie: string, method: Method, path: string, body?: object) {
  const response = await fetch(api.address + path, {
    method,
    headers: {
      cookie,
      origin: ORIGIN,
      // Another address each time, or the login limit would stop us.
      'x-forwarded-for': `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`,
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  // The whole answer counts, not only its beginning.
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return { headers: response.headers, json: () => JSON.parse(text) };
}

/** The first of them owns the workspace. New people each time, because it is quick. */
async function signUpAll(): Promise<string[]> {
  const cookies: string[] = [];
  for (let index = 0; index < PEOPLE; index += 1) {
    const { headers } = await call('', 'POST', '/api/auth/sign-up/email', {
      name: `Person ${index + 1}`,
      email: `${randomUUID()}@test.invalid`,
      password: 'a password for the load test',
    });
    cookies.push(headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; '));
  }
  return cookies;
}

type Place = { workspaceId: string; projectId: string };

/** 100,000 messages and 500 tasks in one workspace. The next run finds them again. */
async function fillOnce(cookies: string[]): Promise<Place> {
  const ids: string[] = [];
  for (const cookie of cookies) ids.push((await call(cookie, 'GET', '/api/me')).json().id);
  const workspaceId = '10ad0000-0000-4000-8000-000000000001';
  const projectId = '10ad0000-0000-4000-8000-000000000002';

  await withClient(inLoadDatabase(appUrl!), async (client) => {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('app.user_id', $1, true), set_config('app.workspace_id', $2, true)`,
      [ids[0], workspaceId],
    );
    const { rows } = await client.query('SELECT count(*)::int AS count FROM search_items');
    if (rows[0].count < MESSAGES) {
      console.log(`Filling the database with ${MESSAGES} messages. Only the first run does this.`);
      await fill(client, workspaceId, projectId, ids[0]!);
    }
    for (const id of ids) {
      await client.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')`,
        [workspaceId, id],
      );
    }
    await client.query('COMMIT');
  });
  await withClient(inLoadDatabase(ownerUrl!), (client) => client.query('ANALYZE'));
  return { workspaceId, projectId };
}

async function fill(client: pg.Client, workspaceId: string, projectId: string, userId: string) {
  await client.query(
    `INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, 'Load', 'load', $2)`,
    [workspaceId, userId],
  );
  await client.query(
    `INSERT INTO projects (id, workspace_id, name, slug, created_by, next_task_number)
     VALUES ($1, $2, 'Everything', 'everything', $3, $4)`,
    [projectId, workspaceId, userId, TASKS + 1],
  );
  // Sentences of 12 words out of 60, always different ones.
  const words =
    'launch website design client login page database photo budget invoice meeting friday delay ' +
    'review test deploy server mobile email customer order payment shipping stock copy text banner ' +
    'logo brand report chart team hire contract lawyer venue catering speaker ticket late early ' +
    'blocked ready waiting keys access draft final version colour price discount tax refund ' +
    'printer truck garden plant window door';
  // A trigger puts each of them into the search.
  await client.query(
    `INSERT INTO messages (id, workspace_id, project_id, author_id, body, created_at)
     SELECT gen_random_uuid(), $1, $2, $3,
            (SELECT string_agg(word, ' ') FROM (
               SELECT word FROM unnest(string_to_array($4, ' ')) word
               WHERE number = number ORDER BY random() LIMIT 12) picked),
            now() - (${MESSAGES} - number) * interval '1 minute'
     FROM generate_series(1, ${MESSAGES}) number`,
    [workspaceId, projectId, userId, words],
  );
  // Every fifth task waits for the one before it.
  await client.query(
    `INSERT INTO tasks (workspace_id, project_id, number, title, position, start_on, due_on, created_by)
     SELECT $1, $2, number, 'Task ' || number, number, '2030-01-07', '2030-01-09', $3
     FROM generate_series(1, ${TASKS}) number`,
    [workspaceId, projectId, userId],
  );
  await client.query(
    `INSERT INTO task_dependencies (workspace_id, project_id, task_id, depends_on_id, created_by)
     SELECT $1, $2, task.id, before.id, $3
     FROM tasks task JOIN tasks before ON before.number = task.number - 1
     WHERE task.number % 5 = 0`,
    [workspaceId, projectId, userId],
  );
  // Made-up meanings. The model would need hours for this many texts, and the time that a
  // search takes does not depend on what the numbers are.
  await client.query(
    `UPDATE search_items SET embedding =
       (SELECT array_agg(random() - 0.5)::vector FROM generate_series(1, 384) WHERE item_id = item_id)`,
  );
}

/** Everyone sends one request after the other, all at the same time. */
async function measure(
  what: string,
  cookies: string[],
  each: number,
  request: (cookie: string, index: number) => Promise<unknown>,
) {
  await request(cookies[0]!, 999); // The first one has to warm up, and does not count.
  const times: number[] = [];
  const start = performance.now();
  await Promise.all(
    cookies.map(async (cookie, person) => {
      for (let index = 0; index < each; index += 1) {
        const before = performance.now();
        await request(cookie, person * each + index);
        times.push(performance.now() - before);
      }
    }),
  );
  return summary(what, cookies.length, times, performance.now() - start);
}

function summary(what: string, people: number, times: number[], total: number) {
  const sorted = times.toSorted((one, other) => one - other);
  const under = (part: number) => Math.round(sorted[Math.ceil(sorted.length * part) - 1]!);
  return {
    what,
    people,
    requests: times.length,
    'half under (ms)': under(0.5),
    '95% under (ms)': under(0.95),
    'slowest (ms)': under(1),
    'per second': Math.round((times.length / total) * 1000),
  };
}

async function measureAll(cookies: string[], { workspaceId, projectId }: Place) {
  const base = `/api/workspaces/${workspaceId}`;
  const inProject = `${base}/projects/${projectId}`;
  const searched = ['blocked payment', 'who pays the printer', 'late truck', 'new logo', 'tax'];
  const search = (cookie: string, index: number) =>
    call(cookie, 'GET', `${base}/search?q=${encodeURIComponent(searched[index % 5]!)}`);
  const say = (cookie: string) =>
    call(cookie, 'POST', `${inProject}/messages`, { id: randomUUID(), body: 'Good morning' });
  const ten = cookies.slice(0, 10);

  const rows = [
    await measure('Search in 100,000 items', cookies.slice(0, 1), 30, search),
    await measure('Search in 100,000 items', cookies.slice(0, 5), 6, search),
    await measure('Open a project with 500 tasks', ten, 20, (cookie) =>
      call(cookie, 'GET', `${inProject}/tasks`),
    ),
    await measure('Calculate all delays', ten, 20, (cookie) =>
      call(cookie, 'GET', `${base}/risk?today=2030-01-07`),
    ),
    await measure('Open the chat', ten, 20, (cookie) => call(cookie, 'GET', `${inProject}/messages`)),
    await measure('Send a message', cookies, 10, say),
    await measureLive(cookies, base, () => say(cookies[0]!)),
  ];
  console.log(`\n${cpus().length} processors (${cpus()[0]!.model}), Postgres on the same computer`);
  console.table(rows);
}

/** From pressing Enter until it is on the screens of all the others. */
async function measureLive(cookies: string[], base: string, say: () => Promise<unknown>) {
  const { lastChange } = (await call(cookies[0]!, 'GET', base)).json();
  let arrived = () => {};
  const sockets = await Promise.all(
    cookies.map(async (cookie) => {
      const url = `${api.address.replace('http', 'ws')}${base}/live?after=${lastChange}`;
      const socket = new WebSocket(url, { headers: { cookie, origin: ORIGIN } });
      await new Promise((resolve, reject) => {
        socket.once('open', resolve);
        socket.once('error', reject);
      });
      socket.on('message', (data) => {
        if (JSON.parse(String(data)).type === 'changes') arrived();
      });
      return socket;
    }),
  );
  const times: number[] = [];
  const start = performance.now();
  for (let index = 0; index < 50; index += 1) {
    let missing = sockets.length;
    const allArrived = new Promise<void>((resolve) => {
      arrived = () => {
        missing -= 1;
        if (missing === 0) resolve();
      };
    });
    const before = performance.now();
    await say();
    await allArrived;
    times.push(performance.now() - before);
  }
  const total = performance.now() - start;
  for (const socket of sockets) socket.terminate();
  return summary('A message reaches all open browsers', cookies.length, times, total);
}
