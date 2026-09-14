/**
 * Timetable API — CRUD for patrol schedule timetables.
 * Maps to backend /timetables router.
 */
import { api } from './apiClient';

export interface TimetableEntry {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TimetableCreate {
  title: string;
  description?: string;
  location?: string;
  starts_at: string;
  ends_at: string;
  is_active?: boolean;
}

export const timetableApi = {
  list: (skip = 0, limit = 100): Promise<TimetableEntry[]> =>
    api.get<TimetableEntry[]>(`/timetables?skip=${skip}&limit=${limit}`),

  get: (id: number): Promise<TimetableEntry> =>
    api.get<TimetableEntry>(`/timetables/${id}`),

  create: (payload: TimetableCreate): Promise<TimetableEntry> =>
    api.post<TimetableEntry>('/timetables', payload),

  update: (id: number, payload: Partial<TimetableCreate>): Promise<TimetableEntry> =>
    api.patch<TimetableEntry>(`/timetables/${id}`, payload),

  delete: (id: number): Promise<void> =>
    api.delete(`/timetables/${id}`),
};
