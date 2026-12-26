import { WarningIcon } from '@phosphor-icons/react';
import type { Task } from '@driftline/shared';
import { formatDay } from '../../lib/days';
import { lateText, reasonOf, useForecasts } from '../../lib/risk';
import { EditableDay } from './EditableDay';

type Props = { task: Task; allTasks: Task[]; onSave: (expectedOn: string | null) => void };

/** Where you say that a task will take longer, and what follows from it. The dates of
    the plan stay as they are. */
export function TaskForecast({ task, allTasks, onSave }: Props) {
  const forecast = useForecasts(allTasks).get(task.id);
  const isLate = forecast !== undefined && forecast.daysLate > 0;
  return (
    <div className="-mt-3 flex flex-col gap-3">
      <EditableDay
        label="Expected finish, if not on the due date"
        saved={task.expectedOn}
        onSave={onSave}
      />
      <p role="status">
        {isLate && (
          <span className="flex gap-2.5 rounded-xl bg-late/10 p-3 leading-relaxed text-pretty ring-1 ring-late/20 ring-inset">
            <WarningIcon size={18} weight="fill" className="mt-0.5 shrink-0 text-late" aria-hidden />
            <span>
              Will be <strong className="font-semibold">{lateText(forecast.daysLate)}</strong>,
              finished on {formatDay(forecast.finishOn)}. {reasonOf(task, forecast, allTasks)}
            </span>
          </span>
        )}
      </p>
    </div>
  );
}
