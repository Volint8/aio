import { createContext, useContext } from 'react';
import type { ServerTask } from './taskModel';
import type { FormStatus } from './taskAssist';

/** Opens the New task / Edit task form over whichever screen the person is on. */
export type TaskFormRequest =
  | { mode: 'create'; keyResultId?: string; status?: FormStatus; date?: string; assignee?: { id: string; name: string } }
  | { mode: 'edit'; task: ServerTask };

export const TaskFormContext = createContext<(request: TaskFormRequest) => void>(() => undefined);

export const useTaskForm = () => useContext(TaskFormContext);
