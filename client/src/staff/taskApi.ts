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
  /** YYYY-MM-DD: logs work that is already done and sends it for review. */
  completedOn?: string | null;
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
    completedAt: input.completedOn || undefined,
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
