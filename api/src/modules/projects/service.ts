import { and, asc, count, eq, isNull, max, ne, sql } from 'drizzle-orm';
import type { NewProject, Project, ProjectChange } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { messages, projects, tasks } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { lockWorkspace, nameOfMember, requirePermission, type Actor } from '../access.js';
import { slugsToTry } from '../slug.js';

const projectFields = {
  id: projects.id,
  name: projects.name,
  slug: projects.slug,
  image: projects.image,
  dueOn: projects.dueOn,
  managerId: projects.managerId,
};

export async function listProjects(userId: string, workspaceId: string): Promise<Project[]> {
  return withWorkspace(userId, workspaceId, async (tx) => {
    const counts = tx
      .select({
        projectId: tasks.projectId,
        taskCount: count().as('task_count'),
        doneCount: sql<number>`(count(*) FILTER (WHERE ${tasks.status} = 'done'))::int`.as(
          'done_count',
        ),
      })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, workspaceId), isNull(tasks.deletedAt)))
      .groupBy(tasks.projectId)
      .as('counts');
    const chat = tx
      .select({
        projectId: messages.projectId,
        lastMessageAt: max(messages.createdAt).as('last_message_at'),
      })
      .from(messages)
      .where(
        and(
          eq(messages.workspaceId, workspaceId),
          ne(messages.authorId, userId),
          isNull(messages.deletedAt),
        ),
      )
      .groupBy(messages.projectId)
      .as('chat');

    const rows = await tx
      .select({
        ...projectFields,
        taskCount: counts.taskCount,
        doneCount: counts.doneCount,
        lastMessageAt: chat.lastMessageAt,
      })
      .from(projects)
      .leftJoin(counts, eq(counts.projectId, projects.id))
      .leftJoin(chat, eq(chat.projectId, projects.id))
      .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.deletedAt)))
      .orderBy(asc(projects.name), asc(projects.id));
    return rows.map((row) => ({
      ...row,
      taskCount: row.taskCount ?? 0,
      doneCount: row.doneCount ?? 0,
    }));
  });
}

export async function createProject(
  actor: Actor,
  workspaceId: string,
  { name, dueOn }: NewProject,
): Promise<Project> {
  return withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'projects.manage');
    await lockWorkspace(tx, workspaceId);
    const project = await insertWithFreeSlug(tx, {
      workspaceId,
      name,
      dueOn,
      createdBy: actor.userId,
    });
    await writeAudit(tx, {
      workspaceId,
      projectId: project.id,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'project.created',
      entityType: 'project',
      entityId: project.id,
      after: { name, slug: project.slug, dueOn },
    });
    return project;
  });
}

/** Changes the name, the due date or the manager. The address stays the same. */
export async function changeProject(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  change: ProjectChange,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'projects.manage');
    await lockWorkspace(tx, workspaceId);
    const project = await findProject(tx, workspaceId, projectId);

    // Only what is really different, so the history has no empty entries.
    const before: ProjectChange = {};
    const after: ProjectChange = {};
    const managerName: { before?: string | null; after?: string | null } = {};
    if (change.name !== undefined && change.name !== project.name) {
      before.name = project.name;
      after.name = change.name;
    }
    if (change.dueOn !== undefined && change.dueOn !== project.dueOn) {
      before.dueOn = project.dueOn;
      after.dueOn = change.dueOn;
    }
    if (change.managerId !== undefined && change.managerId !== project.managerId) {
      before.managerId = project.managerId;
      after.managerId = change.managerId;
      managerName.before = await nameOfMember(tx, workspaceId, project.managerId);
      managerName.after = await nameOfMember(tx, workspaceId, change.managerId);
    }
    if (Object.keys(after).length === 0) return;

    await tx.update(projects).set(after).where(isProject(workspaceId, projectId));
    await writeAudit(tx, {
      workspaceId,
      projectId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'project.changed',
      entityType: 'project',
      entityId: projectId,
      // Without a new manager the name is undefined, and JSON leaves that out.
      before: { ...before, manager: managerName.before },
      after: { ...after, manager: managerName.after },
    });
  });
}

/** Saves a new picture, or removes it when `image` is null. */
export async function changeImage(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  image: string | null,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'projects.manage');
    await lockWorkspace(tx, workspaceId);
    const project = await findProject(tx, workspaceId, projectId);
    await tx.update(projects).set({ image }).where(isProject(workspaceId, projectId));
    await writeAudit(tx, {
      workspaceId,
      projectId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'project.image_changed',
      entityType: 'project',
      entityId: projectId,
      // Only whether there was one. The pictures would make the history very large.
      before: { hasImage: project.image !== null },
      after: { hasImage: image !== null },
    });
  });
}

/** Hides the project from everyone, but keeps its rows and its history. */
export async function deleteProject(
  actor: Actor,
  workspaceId: string,
  projectId: string,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, access) => {
    requirePermission(access, 'projects.manage');
    await lockWorkspace(tx, workspaceId);
    await findProject(tx, workspaceId, projectId);
    const deletedAt = new Date();
    await tx.update(projects).set({ deletedAt }).where(isProject(workspaceId, projectId));
    await writeAudit(tx, {
      workspaceId,
      projectId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'project.deleted',
      entityType: 'project',
      entityId: projectId,
      before: { deletedAt: null },
      after: { deletedAt },
    });
  });
}

/** Finds a project that is not deleted. */
export async function findProject(tx: WorkspaceTx, workspaceId: string, projectId: string) {
  const [project] = await tx
    .select()
    .from(projects)
    .where(and(isProject(workspaceId, projectId), isNull(projects.deletedAt)));
  if (!project) throw new HttpError(404, 'Project not found.');
  return project;
}

function isProject(workspaceId: string, projectId: string) {
  return and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId));
}

async function insertWithFreeSlug(
  tx: WorkspaceTx,
  values: { workspaceId: string; name: string; dueOn: string | null; createdBy: string },
): Promise<Project> {
  for (const slug of slugsToTry(values.name, 'project')) {
    // Let the unique rule decide. Looking for a free slug first could go wrong
    // when two people create a project with the same name at the same moment.
    const [project] = await tx
      .insert(projects)
      .values({ ...values, slug })
      .onConflictDoNothing({ target: [projects.workspaceId, projects.slug] })
      .returning(projectFields);
    if (project) return { ...project, taskCount: 0, doneCount: 0, lastMessageAt: null };
  }
  throw new Error('Could not find a free slug');
}
