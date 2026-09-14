/**
 * Incidents API — fetch and update incident investigations.
 * Maps to backend /incidents router.
 */
import { api } from './apiClient';
import { IncidentInvestigation, IncidentTimelineStep } from '../types/incident';
import { AlertSeverity, AlertType } from '../types/alert';

export interface IncidentApiResponse {
  id: string;
  threat_type: string;
  severity: string;
  camera: string;
  camera_id: string;
  location: string;
  sector: string;
  timestamp: string;
  tracking_id: string;
  confidence: number;
  status: string;
  summary: string;
  snapshot: string;
  assigned_team: string;
  operator_notes: string[];
  timeline: {
    time: string;
    stage: string;
    description: string;
    actor: string;
    badgeType: string;
  }[];
  trajectory: { x: number; y: number; time: string; zone: string }[];
  camera_health: { fps: number; latency: string; signal: number; packetLoss: string };
  created_at: string;
  updated_at: string;
}

function toIncidentFrontend(r: IncidentApiResponse): IncidentInvestigation {
  return {
    id: r.id,
    threatType: r.threat_type as AlertType,
    severity: r.severity as AlertSeverity,
    camera: r.camera,
    cameraId: r.camera_id,
    location: r.location,
    sector: r.sector,
    timestamp: r.timestamp,
    trackingId: r.tracking_id,
    confidence: r.confidence,
    status: r.status as IncidentInvestigation['status'],
    summary: r.summary,
    timeline: r.timeline.map((t) => ({
      ...t,
      badgeType: t.badgeType as IncidentTimelineStep['badgeType'],
    })),
    trajectory: r.trajectory,
    snapshot: r.snapshot,
    assignedTeam: r.assigned_team,
    operatorNotes: r.operator_notes,
    cameraHealth: r.camera_health,
  };
}

export const incidentsApi = {
  list: async (params?: { status?: string; severity?: string }): Promise<IncidentInvestigation[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.severity) qs.set('severity', params.severity);
    const query = qs.toString() ? `?${qs}` : '';
    const data = await api.get<IncidentApiResponse[]>(`/incidents${query}`);
    return data.map(toIncidentFrontend);
  },

  get: async (id: string): Promise<IncidentInvestigation> => {
    const data = await api.get<IncidentApiResponse>(`/incidents/${id}`);
    return toIncidentFrontend(data);
  },

  addNote: async (id: string, currentNotes: string[], newNote: string): Promise<IncidentInvestigation> => {
    const data = await api.patch<IncidentApiResponse>(`/incidents/${id}`, {
      operator_notes: [...currentNotes, newNote],
    });
    return toIncidentFrontend(data);
  },

  updateStatus: async (id: string, status: string): Promise<IncidentInvestigation> => {
    const data = await api.patch<IncidentApiResponse>(`/incidents/${id}`, { status });
    return toIncidentFrontend(data);
  },
};
