import api from '../services/api';
import type { ServerTask } from './taskModel';

/** A readable message for a failed request, preferring what the server said. */
export const errorText = (error: unknown, fallback = "That didn't save. Check your connection and try again.") => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return "You're offline. Try again when you're back online.";
  const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
  return message || fallback;
};

export type NewTask = {
  organizationId: string;
  assigneeId: string;
  title: string;
  description?: string;
  /** YYYY-MM-DD */
  dueDay?: string | null;
  keyResultId?: string | null;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
  supporterId?: string | null;
  /** YYYY-MM-DD: logs work that is already done and sends it for review. */
  completedOn?: string | null;
  /** Start it straight away instead of as To do. */
  inProgress?: boolean;
};

export async function createTask(input: NewTask): Promise<ServerTask> {
  const res = await api.post('/tasks', {
    organizationId: input.organizationId,
    assigneeId: input.assigneeId,
    title: input.title.trim(),
    description: input.description?.trim() || undefined,
    dueDate: input.dueDay || undefined,
    keyResultId: input.keyResultId || undefined,
    priority: input.priority,
    supporterId: input.supporterId || undefined,
    completedAt: input.completedOn || undefined,
    status: input.inProgress && !input.completedOn ? 'IN_PROGRESS' : undefined,
  });
  return res.data;
}

/** Sends the work for review (the reviewer verifies it or returns it). */
export const submitTask = (taskId: string, note?: string) =>
  api.post(`/tasks/${taskId}/submit`, { description: note?.trim() || undefined });

export const setTaskStatus = (taskId: string, status: 'CREATED' | 'IN_PROGRESS' | 'ON_HOLD' | 'CANCELLED') =>
  api.put(`/tasks/${taskId}`, { status });

/** Moves the due day; null clears it. */
export const setTaskDue = (taskId: string, dueDay: string | null) =>
  api.put(`/tasks/${taskId}`, { dueDate: dueDay });

/** Any of the fields a member can change on their own task. */
export type TaskPatch = {
  title?: string;
  description?: string;
  dueDate?: string | null;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
  supporterId?: string | null;
};
export const updateTask = (taskId: string, patch: TaskPatch) => api.put(`/tasks/${taskId}`, patch);

/** Links the task to one key result, or to none. Replaces any earlier link. */
export const linkKeyResult = (taskId: string, keyResultId: string | null) =>
  api.put(`/tasks/${taskId}/kr-impacts`, { impacts: keyResultId ? [{ okrKeyResultId: keyResultId, actualValue: 0 }] : [] });

export const fetchTask = (taskId: string) => api.get<ServerTask>(`/tasks/${taskId}`).then((res) => res.data);
export const fetchActivity = (taskId: string) => api.get(`/tasks/${taskId}/activity`).then((res) => (Array.isArray(res.data) ? res.data : []));

export const duplicateTask = (taskId: string) => api.post<ServerTask>(`/tasks/${taskId}/duplicate`).then((res) => res.data);
export const deleteTask = (taskId: string) => api.delete(`/tasks/${taskId}`);
export const addComment = (taskId: string, content: string) => api.post(`/tasks/${taskId}/comments`, { content: content.trim() });

export const addEvidenceLink = (taskId: string, url: string, name?: string) =>
  api.post(`/tasks/${taskId}/attachments/link`, { url: url.trim(), fileName: name?.trim() || undefined });

export const uploadEvidence = (taskId: string, file: File) => {
  const form = new FormData();
  form.append('file', file);
  return api.post(`/tasks/${taskId}/attachments`, form);
};
