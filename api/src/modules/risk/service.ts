import { and, eq, isNull } from 'drizzle-orm';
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
import { projects } from '../../db/schema.js';
import { withWorkspace } from '../../db/withWorkspace.js';
import { findOpenTasks } from '../tasks/open-tasks.js';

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
    const openTasks = await findOpenTasks(tx, workspaceId);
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
