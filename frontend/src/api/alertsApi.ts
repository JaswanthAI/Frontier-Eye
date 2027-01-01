/**
 * Alerts API — CRUD + acknowledge/resolve.
 * Maps to backend /alerts router.
 */
import { api } from './apiClient';
import { Alert } from '../types/alert';

export interface AlertApiResponse {
  id: string;
  severity: string;
  alert_type: string;
  camera: string;
  camera_id: string;
  location: string;
  sector: string;
  timestamp: string;
  tracking_id: string | null;
  confidence: number;
  status: string;
  description: string;
  snapshot_url: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

function toAlertFrontend(r: AlertApiResponse): Alert {
  return {
    id: r.id,
    severity: r.severity as Alert['severity'],
    alertType: r.alert_type as Alert['alertType'],
    camera: r.camera,
    cameraId: r.camera_id,
    location: r.location,
    sector: r.sector,
    timestamp: r.timestamp,
    trackingId: r.tracking_id ?? undefined,
    confidence: r.confidence,
    status: r.status as Alert['status'],
    description: r.description,
    snapshotUrl: r.snapshot_url ?? undefined,
    assignedTo: r.assigned_to ?? undefined,
    createdAt: r.created_at ?? undefined,
    updatedAt: r.updated_at ?? undefined,
  };
}

export const alertsApi = {
  list: async (params?: { status?: string; severity?: string; sector?: string; skip?: number; limit?: number }): Promise<Alert[]> => {
    const qs = new URLSearchParams();
    qs.set('limit', String(params?.limit ?? 50));
    if (params?.skip) qs.set('skip', String(params.skip));
    if (params?.status) qs.set('status', params.status);
    if (params?.severity) qs.set('severity', params.severity);
    if (params?.sector) qs.set('sector', params.sector);
    const query = qs.toString() ? `?${qs}` : '';
    const data = await api.get<AlertApiResponse[]>(`/alerts${query}`);
    return data.map(toAlertFrontend);
  },

  get: async (id: string): Promise<Alert> => {
    const data = await api.get<AlertApiResponse>(`/alerts/${id}`);
    return toAlertFrontend(data);
  },

  acknowledge: async (id: string): Promise<Alert> => {
    const data = await api.post<AlertApiResponse>(`/alerts/${id}/acknowledge`, {});
    return toAlertFrontend(data);
  },

  resolve: async (id: string): Promise<Alert> => {
    const data = await api.post<AlertApiResponse>(`/alerts/${id}/resolve`, {});
    return toAlertFrontend(data);
  },

  patch: async (id: string, updates: { status?: string; assigned_to?: string }) => {
    const data = await api.patch<AlertApiResponse>(`/alerts/${id}`, updates);
    return toAlertFrontend(data);
  },
};
