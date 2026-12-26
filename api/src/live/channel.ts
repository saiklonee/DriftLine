import pg from 'pg';
import type { Change, PersonHere } from '@driftline/shared';

// Live, several copies of this server can run at once, and each holds the live
// connections of some people. They talk to each other through Postgres: NOTIFY sends
// a short text, and every server that said LISTEN gets it.

export const CHANNEL = 'driftline_live';

/** What the servers tell each other. Only ids, because any database login can listen. */
export type Notice =
  // Something was saved. `entityId` says who, when a member was removed.
  | { type: 'change'; workspaceId: string; change: Change; entityId: string }
  // These people have the workspace open on the server with this id.
  | { type: 'people'; workspaceId: string; serverId: string; people: PersonHere[] }
  // A server that has just started asks the others who is there.
  | { type: 'who-is-here'; workspaceId: string };

export type Channel = { send: (notice: Notice) => void; close: () => void };

/** Starts listening. `onLost` means that notices may have been missed. */
export async function openChannel(
  onNotice: (notice: Notice) => void,
  onLost: () => void,
): Promise<Channel> {
  const client = new pg.Client({ connectionString: directAddress(process.env.DATABASE_URL!) });
  let isClosed = false;
  let lastSend: Promise<unknown> = Promise.resolve();
  function lose() {
    if (isClosed) return;
    isClosed = true;
    onLost();
    client.end().catch(() => {}); // it may be gone already
  }

  client.on('notification', ({ payload }) => onNotice(JSON.parse(payload!) as Notice));
  client.on('error', lose);
  client.on('end', lose);
  await client.connect();
  await client.query(`LISTEN ${CHANNEL}`);

  return {
    send(notice) {
      // One after the other, because a connection can only do one thing at a time.
      lastSend = lastSend
        .then(() => client.query('SELECT pg_notify($1, $2)', [CHANNEL, JSON.stringify(notice)]))
        .catch(lose);
    },
    close() {
      isClosed = true;
      // Let "nobody is here any more" go out first.
      void lastSend.then(() => client.end()).catch(() => {});
    },
  };
}

/** Neon's "-pooler" address shares connections between requests, so LISTEN does not
    work there. The same address without it goes straight to the database. */
function directAddress(address: string) {
  const url = new URL(address);
  url.hostname = url.hostname.replace('-pooler.', '.');
  return url.toString();
}
