import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStaff } from './staffContext';
import { useTaskForm } from './taskFormContext';
import { dueDayOf, type ServerTask } from './taskModel';
import type { QuickAction } from './taskActions';
import { deleteTask, duplicateTask, errorText, setTaskDue, setTaskStatus, submitTask } from './taskApi';
import { reviewerName } from './taskDetailModel';
import { dayLabel, nextWeekDay } from './week';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Runs a ··· menu action or a task page button, with the design's confirmation messages.
 * `busyId` is the task being changed, so its buttons can wait.
 */
export function useTaskAction(options: { afterChange?: () => Promise<unknown>; onDeleted?: () => void } = {}) {
  const { org, today, refreshTasks, toast } = useStaff();
  const openForm = useTaskForm();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = async (task: ServerTask, action: QuickAction) => {
    if (action === 'edit') {
      openForm({ mode: 'edit', task });
      return;
    }
    if (busyId) return;
    const reviewer = cap(reviewerName(org, task.assigneeId));
    setBusyId(task.id);
    try {
      let message = '';
      switch (action) {
        case 'start':
          await setTaskStatus(task.id, 'IN_PROGRESS');
          message = 'Marked In progress. Submit it for review when it’s finished.';
          break;
        case 'resume':
          await setTaskStatus(task.id, 'IN_PROGRESS');
          message = 'Task resumed.';
          break;
        case 'not-started':
          await setTaskStatus(task.id, 'CREATED');
          message = 'Moved back to To do.';
          break;
        case 'withdraw':
          await setTaskStatus(task.id, 'IN_PROGRESS');
          message = 'Submission withdrawn. You can edit the task again.';
          break;
        case 'cancel':
          await setTaskStatus(task.id, 'CANCELLED');
          message = 'Task cancelled. It stays in your history but no longer counts as open.';
          break;
        case 'hold':
          await setTaskStatus(task.id, 'ON_HOLD');
          message = 'Task put on hold. Whoever verifies your work can see it’s paused.';
          break;
        case 'next-week': {
          const day = nextWeekDay(dueDayOf(task), today);
          await setTaskDue(task.id, day);
          message = `Moved to ${dayLabel(day)}.`;
          break;
        }
        case 'submit':
          await submitTask(task.id);
          message = `Submitted. ${reviewer} has been asked to verify it. It’s locked until then.`;
          break;
        case 'duplicate': {
          const copy = await duplicateTask(task.id);
          message = 'Copy created as To do. Edit it to change the details.';
          await refreshTasks();
          toast(message);
          if (copy?.id) navigate(`/tasks/${copy.id}`);
          return;
        }
        case 'delete':
          await deleteTask(task.id);
          await refreshTasks();
          toast('Task deleted.');
          options.onDeleted?.();
          return;
      }
      await Promise.all([refreshTasks(), options.afterChange?.()]);
      toast(message);
    } catch (err) {
      toast(errorText(err, 'That didn’t work. Check your connection and try again.'));
    } finally {
      setBusyId(null);
    }
  };

  return { run, busyId };
}
