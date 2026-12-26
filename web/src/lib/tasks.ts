import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Task, TaskChange, TaskMove, TaskStatus } from '@driftline/shared';
import { addDependency, changeTask, createTask, deleteTask, moveTask, removeDependency } from './api';
import { today } from './days';
import { queryKeys } from './queries';
import { useProject, useWorkspace } from './shell';

export const statusName: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
};
/** From left to right on the board, and from top to bottom in the list. */
export const statuses: TaskStatus[] = ['todo', 'in_progress', 'done'];

/** Open, and its due date has passed. The only thing that is allowed to be amber. */
export function isLate({ status, dueOn }: Pick<Task, 'status' | 'dueOn'>) {
  return status !== 'done' && dueOn !== null && dueOn < today();
}

/** The unfinished tasks that this one waits for. */
export function blockersOf(task: Task, tasks: Task[]) {
  return tasks.filter((other) => task.waitsFor.includes(other.id) && other.status !== 'done');
}

/** The same list with one task in its new place. The API does this with numbers. */
export function withMoved(tasks: Task[], task: Task, { status, afterId }: TaskMove): Task[] {
  const others = tasks.filter((other) => other.id !== task.id);
  const place =
    afterId === null
      ? others.findIndex((other) => other.status === status)
      : others.findIndex((other) => other.id === afterId) + 1;
  return others.toSpliced(place === -1 ? others.length : place, 0, { ...task, status });
}

type Changed = { task: Task; change: TaskChange };
type Moved = { task: Task; move: TaskMove };
type Linked = { task: Task; dependsOnId: string };

/**
 * Everything you can do with the tasks of the open project. Changes show at once. If
 * saving fails, the list goes back to what the API has, and `error` says why.
 */
export function useTaskActions() {
  const workspace = useWorkspace();
  const project = useProject();
  const queryClient = useQueryClient();
  const queryKey = queryKeys.tasks(workspace.id, project.id);
  const mutationKey = ['save-task', project.id];

  function show(update: (tasks: Task[]) => Task[]) {
    // A request that is on its way has the old list. Do not let it overwrite this.
    void queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<Task[]>(queryKey, (tasks) => tasks && update(tasks));
  }
  async function refresh() {
    // While another change is being saved, the API's list would undo it on the screen.
    if (queryClient.isMutating({ mutationKey }) > 1) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: queryKeys.projects(workspace.id) }),
    ]);
  }
  const options = { mutationKey, onSettled: refresh };

  const create = useMutation({
    ...options,
    mutationFn: (task: { title: string; status: TaskStatus }) =>
      createTask(workspace.id, project.id, task),
  });
  const change = useMutation({
    ...options,
    mutationFn: ({ task, change }: Changed) => changeTask(workspace.id, task.id, change),
  });
  const move = useMutation({
    ...options,
    mutationFn: ({ task, move }: Moved) => moveTask(workspace.id, task.id, move),
  });
  const remove = useMutation({
    ...options,
    mutationFn: (task: Task) => deleteTask(workspace.id, task.id),
  });
  const link = useMutation({
    ...options,
    mutationFn: ({ task, dependsOnId }: Linked) =>
      addDependency(workspace.id, task.id, dependsOnId),
  });
  const unlink = useMutation({
    ...options,
    mutationFn: ({ task, dependsOnId }: Linked) =>
      removeDependency(workspace.id, task.id, dependsOnId),
  });

  return {
    create,
    remove,
    change(task: Task, changes: TaskChange) {
      show((tasks) =>
        tasks.map((other) => (other.id === task.id ? { ...other, ...changes } : other)),
      );
      return change.mutateAsync({ task, change: changes });
    },
    move(task: Task, to: TaskMove) {
      show((tasks) => withMoved(tasks, task, to));
      move.mutate({ task, move: to });
    },
    link(task: Task, dependsOnId: string) {
      link.mutate({ task, dependsOnId });
    },
    unlink(task: Task, dependsOnId: string) {
      unlink.mutate({ task, dependsOnId });
    },
    isLinking: link.isPending || unlink.isPending,
    /** What went wrong last, for a message that can be closed. */
    error: change.error ?? move.error ?? link.error ?? unlink.error,
    clearError() {
      for (const mutation of [change, move, link, unlink]) mutation.reset();
    },
  };
}
