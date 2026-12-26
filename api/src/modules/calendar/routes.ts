import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { CalendarSetting, NewCalendar } from '@driftline/shared';
import { requireUser } from '../../auth.js';
import { workspaceIdFrom } from '../access.js';
import {
  createCalendar,
  deleteCalendar,
  readCalendar,
  readCalendarSetting,
} from './service.js';

export async function calendarRoutes(app: FastifyInstance) {
  // Each of these is about your own calendar. You cannot see or change the link of others.
  app.get('/api/workspaces/:id/calendar', async (request, reply): Promise<CalendarSetting> => {
    const user = await requireUser(request, reply);
    return readCalendarSetting(user.id, workspaceIdFrom(request));
  });

  app.post('/api/workspaces/:id/calendar', async (request, reply): Promise<NewCalendar> => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    reply.status(201);
    return createCalendar(actor, workspaceIdFrom(request));
  });

  app.delete('/api/workspaces/:id/calendar', async (request, reply) => {
    const user = await requireUser(request, reply);
    const actor = { userId: user.id, requestId: request.id };
    await deleteCalendar(actor, workspaceIdFrom(request));
    return reply.status(204).send();
  });

  // For calendar apps, which cannot log in. The secret is in the address, so this route
  // writes no normal lines into our log.
  app.get('/api/calendar/:file', { logLevel: 'error' }, async (request, reply) => {
    const { file } = z.object({ file: z.string().max(100) }).parse(request.params);
    const calendar = await readCalendar(file.replace(/\.ics$/, ''));
    reply.header('content-type', 'text/calendar; charset=utf-8');
    // Nobody in between may keep a copy.
    reply.header('cache-control', 'private, no-store');
    return calendar;
  });
}
