/**
 * Threat Events API — Cross-border movements, intrusions, and border-region events.
 */
import { api } from './apiClient';
import { ThreatEvent, ThreatEventCount } from '../types/threat';

interface BackendThreatEvent {
  id: string;
  camera_id: string;
  camera_name: string;
  event_type: string;
  severity: string;
  object_type: string;
  tracking_id: number | null;
  previous_region: string;
  current_region: string;
  direction: string;
  confidence: number;
  snapshot_path: string;
  location: string;
  sector: string;
  status: string;
  timestamp: string;
  created_at: string;
  updated_at: string;
}

function toThreatEvent(r: BackendThreatEvent): ThreatEvent {
  return {
    id: r.id,
    cameraId: r.camera_id,
    cameraName: r.camera_name,
    eventType: r.event_type,
    severity: (r.severity || 'HIGH') as ThreatEvent['severity'],
    objectType: (r.object_type || 'unknown') as ThreatEvent['objectType'],
    trackingId: r.tracking_id ?? undefined,
    previousRegion: r.previous_region,
    currentRegion: r.current_region,
    direction: (r.direction || 'INTRUSION') as ThreatEvent['direction'],
    confidence: r.confidence,
    snapshotPath: r.snapshot_path,
    location: r.location,
    sector: r.sector,
    status: (r.status || 'DETECTED') as ThreatEvent['status'],
    timestamp: r.timestamp,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const threatEventsApi = {
  list: async (params?: {
    camera_id?: string;
    status?: string;
    severity?: string;
    limit?: number;
  }): Promise<ThreatEvent[]> => {
    const qs = new URLSearchParams();
    if (params?.camera_id) qs.set('camera_id', params.camera_id);
    if (params?.status) qs.set('status', params.status);
    if (params?.severity) qs.set('severity', params.severity);
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString() ? `?${qs}` : '';
    const res = await api.get<BackendThreatEvent[]>(`/threat-events${query}`);
    return res.map(toThreatEvent);
  },

  getCount: async (): Promise<ThreatEventCount> => {
    return api.get<ThreatEventCount>('/threat-events/count');
  },

  get: async (id: string): Promise<ThreatEvent> => {
    const res = await api.get<BackendThreatEvent>(`/threat-events/${id}`);
    return toThreatEvent(res);
  },

  acknowledge: async (id: string, notes?: string): Promise<ThreatEvent> => {
    const res = await api.post<BackendThreatEvent>(`/threat-events/${id}/acknowledge`, { notes });
    return toThreatEvent(res);
  },

  resolve: async (id: string, notes?: string): Promise<ThreatEvent> => {
    const res = await api.post<BackendThreatEvent>(`/threat-events/${id}/resolve`, { notes });
    return toThreatEvent(res);
  },

  patch: async (id: string, updates: { status?: string }): Promise<ThreatEvent> => {
    const res = await api.patch<BackendThreatEvent>(`/threat-events/${id}`, updates);
    return toThreatEvent(res);
  },
};
