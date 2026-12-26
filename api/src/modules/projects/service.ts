import { and, asc, eq, isNull } from 'drizzle-orm';
import type { NewProject, Project, ProjectChange } from '@driftline/shared';
import { writeAudit } from '../../audit.js';
import { projects } from '../../db/schema.js';
import { withWorkspace, type WorkspaceTx } from '../../db/withWorkspace.js';
import { HttpError } from '../../errors.js';
import { requirePermission, type Actor } from '../access.js';
import { slugsToTry } from '../slug.js';

const projectFields = {
  id: projects.id,
  name: projects.name,
  slug: projects.slug,
  image: projects.image,
  dueOn: projects.dueOn,
};

export async function listProjects(userId: string, workspaceId: string): Promise<Project[]> {
  return withWorkspace(userId, workspaceId, (tx) =>
    tx
      .select(projectFields)
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.deletedAt)))
      .orderBy(asc(projects.name), asc(projects.id)),
  );
}

export async function createProject(
  actor: Actor,
  workspaceId: string,
  { name, dueOn }: NewProject,
): Promise<Project> {
  return withWorkspace(actor.userId, workspaceId, async (tx, role) => {
    requirePermission(role, 'projects.manage');
    const project = await insertWithFreeSlug(tx, {
      workspaceId,
      name,
      dueOn,
      createdBy: actor.userId,
    });
    await writeAudit(tx, {
      workspaceId,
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

/** Changes the name, the due date, or both. The address stays the same. */
export async function changeProject(
  actor: Actor,
  workspaceId: string,
  projectId: string,
  change: ProjectChange,
): Promise<void> {
  await withWorkspace(actor.userId, workspaceId, async (tx, role) => {
    requirePermission(role, 'projects.manage');
    const project = await lockProject(tx, workspaceId, projectId);

    // Only what is really different, so the history has no empty entries.
    const before: ProjectChange = {};
    const after: ProjectChange = {};
    if (change.name !== undefined && change.name !== project.name) {
      before.name = project.name;
      after.name = change.name;
    }
    if (change.dueOn !== undefined && change.dueOn !== project.dueOn) {
      before.dueOn = project.dueOn;
      after.dueOn = change.dueOn;
    }
    if (Object.keys(after).length === 0) return;

    await tx.update(projects).set(after).where(isProject(workspaceId, projectId));
    await writeAudit(tx, {
      workspaceId,
      actorUserId: actor.userId,
      requestId: actor.requestId,
      action: 'project.changed',
      entityType: 'project',
      entityId: projectId,
      before,
      after,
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
  await withWorkspace(actor.userId, workspaceId, async (tx, role) => {
    requirePermission(role, 'projects.manage');
    const project = await lockProject(tx, workspaceId, projectId);
    await tx.update(projects).set({ image }).where(isProject(workspaceId, projectId));
    await writeAudit(tx, {
      workspaceId,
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
  await withWorkspace(actor.userId, workspaceId, async (tx, role) => {
    requirePermission(role, 'projects.manage');
    await lockProject(tx, workspaceId, projectId);
    const deletedAt = new Date();
    await tx.update(projects).set({ deletedAt }).where(isProject(workspaceId, projectId));
    await writeAudit(tx, {
      workspaceId,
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

/** Reads the project and makes other changes to it wait until we are done. */
async function lockProject(tx: WorkspaceTx, workspaceId: string, projectId: string) {
  const [project] = await tx
    .select()
    .from(projects)
    .where(and(isProject(workspaceId, projectId), isNull(projects.deletedAt)))
    .for('update');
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
    if (project) return project;
  }
  throw new Error('Could not find a free slug');
}
