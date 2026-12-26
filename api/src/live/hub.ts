import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import type { Change, LiveMessage, PersonHere } from '@driftline/shared';
import { openChannel, type Channel, type Notice } from './channel.js';

// Every browser says "still here" each 20 seconds, and every server tells the others
// who it has just as often. Someone who is silent for longer than this is gone.
const SILENT_TOO_LONG = 50_000;
const REPEAT_EVERY = 20_000;
// Vercel cuts a connection after 5 minutes. We close it a little earlier ourselves.
// The browser connects again at once, and its login is checked again as well.
const MAX_AGE = 270_000;
// Long enough to connect again, so nobody seems to leave each time that happens.
const TIME_TO_RETURN = 3_000;
// A notice can have 8,000 characters at most. This many people always fit.
const MOST_PEOPLE = 70;

/** One open browser tab. */
export type Connection = PersonHere & {
  socket: WebSocket;
  heardAt: number;
  /** Changes that arrive while we look up what this tab missed. Null once it knows. */
  waiting: Change[] | null;
};

/** One workspace that somebody on this server has open. */
type Room = {
  connections: Set<Connection>;
  /** Who is in this workspace, by server. This server is one of them. */
  servers: Map<string, { people: PersonHere[]; heardAt: number }>;
};

/** Knows which browsers are connected to this server, and passes everything on. */
export class LiveHub {
  private readonly serverId = randomUUID();
  private readonly rooms = new Map<string, Room>();
  private channel: Promise<Channel> | null = null;
  private timer: NodeJS.Timeout | undefined;
  private heardAt = 0;

  /** Resolves once this server hears every new change. */
  async join(workspaceId: string, connection: Connection): Promise<void> {
    let room = this.rooms.get(workspaceId);
    const isNewRoom = !room;
    if (!room) {
      room = { connections: new Set(), servers: new Map() };
      this.rooms.set(workspaceId, room);
    }
    room.connections.add(connection);
    setTimeout(() => connection.socket.close(1000, 'Connect again'), MAX_AGE).unref();

    this.channel ??= this.open();
    const channel = await this.channel;
    if (isNewRoom) channel.send({ type: 'who-is-here', workspaceId });
    else this.announce(workspaceId);
  }

  leave(workspaceId: string, connection: Connection) {
    this.rooms.get(workspaceId)?.connections.delete(connection);
    setTimeout(() => {
      this.announce(workspaceId);
      const room = this.rooms.get(workspaceId);
      if (room?.connections.size === 0) this.rooms.delete(workspaceId);
      if (this.rooms.size === 0) this.close();
    }, TIME_TO_RETURN).unref();
  }

  /** The tab is still there, and says which project it shows. */
  heard(workspaceId: string, connection: Connection, projectId: string | null) {
    connection.heardAt = Date.now();
    if (connection.projectId !== projectId) {
      connection.projectId = projectId;
      this.announce(workspaceId);
    }
    // Always answer, so the browser also knows that we are still there.
    tell(connection, { type: 'people', people: this.peopleIn(workspaceId) });
  }

  /** Stops listening. An idle server can then go to sleep, and so can the database. */
  close() {
    clearInterval(this.timer);
    void this.channel?.then((channel) => channel.close()).catch(() => {});
    this.channel = null;
  }

  private async open(): Promise<Channel> {
    this.heardAt = Date.now();
    this.timer = setInterval(() => this.repeat(), REPEAT_EVERY);
    try {
      return await openChannel(
        (notice) => this.receive(notice),
        () => this.disconnectEveryone(),
      );
    } catch (error) {
      this.disconnectEveryone();
      throw error;
    }
  }

  private receive(notice: Notice) {
    this.heardAt = Date.now();
    const { workspaceId } = notice;
    const room = this.rooms.get(workspaceId);
    if (!room) return;

    if (notice.type === 'who-is-here') this.announce(workspaceId);
    if (notice.type === 'people') {
      const { serverId, people } = notice;
      if (people.length > 0) room.servers.set(serverId, { people, heardAt: Date.now() });
      else room.servers.delete(serverId);
      this.tellPeople(workspaceId);
    }
    if (notice.type === 'change') {
      const { change, entityId } = notice;
      for (const connection of room.connections) {
        if (connection.waiting) connection.waiting.push(change);
        else tell(connection, { type: 'changes', changes: [change] });
        if (hasLostAccess(connection, change, entityId)) {
          connection.socket.close(1008, 'No access');
        }
      }
    }
  }

  /** Tells every server, this one included, who has the workspace open here. */
  private announce(workspaceId: string) {
    const room = this.rooms.get(workspaceId);
    if (!room) return;
    const people = [...room.connections]
      .slice(0, MOST_PEOPLE)
      .map(({ userId, projectId }) => ({ userId, projectId }));
    void this.channel
      ?.then((channel) =>
        channel.send({ type: 'people', workspaceId, serverId: this.serverId, people }),
      )
      .catch(() => {});
  }

  private repeat() {
    const oldest = Date.now() - SILENT_TOO_LONG;
    // Our own notices come back to us as well. If even those stay away, the line to
    // the database is dead, although nothing told us so.
    if (this.heardAt < oldest) return this.disconnectEveryone();
    for (const [workspaceId, room] of this.rooms) {
      for (const connection of room.connections) {
        // A closed laptop does not say goodbye.
        if (connection.heardAt < oldest) connection.socket.terminate();
      }
      for (const [serverId, server] of room.servers) {
        if (server.heardAt < oldest) room.servers.delete(serverId);
      }
      this.announce(workspaceId);
    }
  }

  private peopleIn(workspaceId: string): PersonHere[] {
    const people = new Map<string, PersonHere>();
    for (const server of this.rooms.get(workspaceId)?.servers.values() ?? []) {
      // Someone with two tabs is one person. Prefer the tab that shows a project.
      for (const person of server.people) {
        if (person.projectId || !people.has(person.userId)) people.set(person.userId, person);
      }
    }
    return [...people.values()];
  }

  private tellPeople(workspaceId: string) {
    const people = this.peopleIn(workspaceId);
    for (const connection of this.rooms.get(workspaceId)?.connections ?? []) {
      tell(connection, { type: 'people', people });
    }
  }

  /** We may have missed changes. The browsers connect again and say what they saw
      last, so there is only one way to catch up, and it is used every day. */
  private disconnectEveryone() {
    const rooms = [...this.rooms.values()];
    this.rooms.clear();
    this.close();
    for (const room of rooms) {
      for (const { socket } of room.connections) socket.close(1012, 'Connect again');
    }
  }
}

function hasLostAccess({ userId }: Connection, { action }: Change, entityId: string) {
  if (action === 'workspace.deleted') return true;
  return (action === 'member.removed' || action === 'member.left') && entityId === userId;
}

export function tell({ socket }: Connection, message: LiveMessage) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}
