import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import {
  forecastProject,
  forecastTasks,
  nextWorkday,
  rootOf,
  type Forecast,
  type ProjectRisk,
  type Risk,
  type TaskWarning,
} from '@driftline/shared';
import { projects, taskDependencies, tasks } from '../../db/schema.js';
import { withWorkspace } from '../../db/withWorkspace.js';

const MOST_WARNINGS = 30;

/**
 * How all projects are doing, and which of your own tasks need attention. Nothing of
 * this is saved. It is calculated from the tasks each time, so it is never out of date.
 */
export async function readRisk(userId: string, workspaceId: string, today: string): Promise<Risk> {
  const { openProjects, openTasks } = await withWorkspace(userId, workspaceId, async (tx) => {
    const openProjects = await tx
      .select({ id: projects.id, dueOn: projects.dueOn })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), isNull(projects.deletedAt)));
    const rows = await tx
      .select({
        id: tasks.id,
        projectId: tasks.projectId,
        number: tasks.number,
        title: tasks.title,
        status: tasks.status,
        assigneeId: tasks.assigneeId,
        startOn: tasks.startOn,
        dueOn: tasks.dueOn,
        expectedOn: tasks.expectedOn,
      })
      .from(tasks)
      .where(
        and(eq(tasks.workspaceId, workspaceId), isNull(tasks.deletedAt), ne(tasks.status, 'done')),
      )
      .orderBy(asc(tasks.dueOn), asc(tasks.id));
    const links = await tx
      .select({ taskId: taskDependencies.taskId, dependsOnId: taskDependencies.dependsOnId })
      .from(taskDependencies)
      .where(eq(taskDependencies.workspaceId, workspaceId));

    const waitsFor = new Map<string, string[]>();
    for (const { taskId, dependsOnId } of links) {
      const list = waitsFor.get(taskId);
      if (list) list.push(dependsOnId);
      else waitsFor.set(taskId, [dependsOnId]);
    }
    const openTasks = rows.map((row) => ({ ...row, waitsFor: waitsFor.get(row.id) ?? [] }));
    return { openProjects, openTasks };
  });

  const projectRisks: ProjectRisk[] = [];
  const myTasks: TaskWarning[] = [];
  const soon = nextWorkday(today);

  for (const project of openProjects) {
    const inProject = openTasks.filter((task) => task.projectId === project.id);
    const forecasts = forecastTasks(inProject, today);
    const { finishOn, daysLate } = forecastProject(forecasts, project.dueOn);
    if (finishOn) projectRisks.push({ projectId: project.id, finishOn, daysLate });

    for (const task of inProject) {
      if (task.assigneeId !== userId || task.dueOn === null) continue;
      const { daysLate } = forecasts.get(task.id)!;
      if (daysLate === 0 && task.dueOn > soon) continue;
      const { id, projectId, number, title, dueOn } = task;
      const because = daysLate > 0 ? causeOf(id, forecasts) : null;
      myTasks.push({ id, projectId, number, title, dueOn, daysLate, because });
    }
  }
  // Nobody reads hundreds of them. The latest ones matter most.
  myTasks.sort((one, other) => other.daysLate - one.daysLate);
  return { projects: projectRisks, myTasks: myTasks.slice(0, MOST_WARNINGS) };

  function causeOf(id: string, forecasts: Map<string, Forecast>) {
    const root = rootOf(forecasts, id);
    if (root === id) return null;
    const { number, title } = openTasks.find((task) => task.id === root)!;
    return { number, title };
  }
}
