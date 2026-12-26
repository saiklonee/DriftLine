import { and, asc, eq, gt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  auditActionSchema,
  hereSchema,
  liveQuerySchema,
  type Change,
  type LiveMessage,
} from '@driftline/shared';
import { toChange } from '../audit.js';
import { requireUser } from '../auth.js';
import { auditLog, workspaces } from '../db/schema.js';
import { withWorkspace } from '../db/withWorkspace.js';
import { workspaceIdFrom } from '../modules/access.js';
import { LiveHub, tell, type Connection } from './hub.js';

/** Above this, loading everything again is less work than going through the list. */
const MOST_MISSED = 200;

export async function liveRoutes(app: FastifyInstance) {
  const hub = new LiveHub();
  app.addHook('onClose', async () => hub.close());
  app.decorateRequest('userId', '');

  app.get(
    '/api/workspaces/:id/live',
    {
      websocket: true,
      // Runs while this is still a normal request, so a refusal is a normal answer.
      async preHandler(request) {
        const user = await requireUser(request);
        await withWorkspace(user.id, workspaceIdFrom(request), async () => {});
        liveQuerySchema.parse(request.query);
        request.userId = user.id;
      },
    },
    (socket, request) => {
      const workspaceId = workspaceIdFrom(request);
      const { after } = liveQuerySchema.parse(request.query);
      const connection: Connection = {
        socket,
        userId: request.userId,
        projectId: null,
        heardAt: Date.now(),
        waiting: [],
      };
      socket.on('close', () => hub.leave(workspaceId, connection));
      socket.on('error', () => socket.terminate());
      socket.on('message', (data) => {
        const here = hereSchema.safeParse(parseJson(String(data)));
        if (here.success) hub.heard(workspaceId, connection, here.data.projectId);
        else socket.close(1008, 'Not understood');
      });

      catchUp(connection).catch((error: unknown) => {
        request.log.error(error);
        socket.close(1011, 'Connect again');
      });

      async function catchUp(connection: Connection) {
        // Listen first, then look back. The other way around, a change that is saved
        // in between would be in neither. One that is in both is ignored by the browser.
        await hub.join(workspaceId, connection);
        tell(connection, await missedSince(connection.userId, workspaceId, after));
        tell(connection, { type: 'changes', changes: connection.waiting ?? [] });
        connection.waiting = null;
      }
    },
  );
}

async function missedSince(
  userId: string,
  workspaceId: string,
  after: number,
): Promise<LiveMessage> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    const rows = await tx
      .select({
        seq: auditLog.seq,
        action: auditLog.action,
        entityType: auditLog.entityType,
        entityId: auditLog.entityId,
        projectId: auditLog.projectId,
      })
      .from(auditLog)
      .where(and(eq(auditLog.workspaceId, workspaceId), gt(auditLog.seq, after)))
      .orderBy(asc(auditLog.seq))
      .limit(MOST_MISSED + 1);
    if (rows.length > MOST_MISSED) {
      const [workspace] = await tx
        .select({ lastChange: workspaces.lastChange })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      return { type: 'start-over', seq: workspace!.lastChange };
    }
    const changes = rows.map((row): Change =>
      toChange({ ...row, seq: row.seq!, action: auditActionSchema.parse(row.action) }),
    );
    return { type: 'changes', changes };
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the live route once the login is checked. */
    userId: string;
  }
}
