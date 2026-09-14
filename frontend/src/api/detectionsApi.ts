/**
 * Detections API — query real AI detection events from backend.
 * Maps to backend /detections router.
 */
import { api } from './apiClient';

export interface DetectionEvent {
  id: number;
  camera_id: string;
  label: string;
  confidence: number;
  track_id: number | null;
  anomaly_score: number | null;
  captured_at: string;
}

export const detectionsApi = {
  list: async (params?: {
    camera_id?: string;
    label?: string;
    since?: string;
    limit?: number;
  }): Promise<DetectionEvent[]> => {
    const qs = new URLSearchParams();
    if (params?.camera_id) qs.set('camera_id', params.camera_id);
    if (params?.label) qs.set('label', params.label);
    if (params?.since) qs.set('since', params.since);
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString() ? `?${qs}` : '';
    return api.get<DetectionEvent[]>(`/detections${query}`);
  },
};
