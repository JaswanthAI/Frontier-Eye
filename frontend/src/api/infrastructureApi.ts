/**
 * Infrastructure Issues API.
 * Maps to backend /infrastructure router.
 */
import { api } from './apiClient';
import { InfrastructureIssue } from '../types/incident';

export interface InfrastructureApiResponse {
  id: string;
  camera: string;
  camera_id: string;
  sector: string;
  issue: string;
  severity: string;
  detected_at: string;
  duration: string;
  status: string;
  impact: string;
  created_at: string;
  updated_at: string;
}

function toFrontend(r: InfrastructureApiResponse): InfrastructureIssue {
  return {
    id: r.id,
    camera: r.camera,
    cameraId: r.camera_id,
    sector: r.sector,
    issue: r.issue,
    severity: r.severity as InfrastructureIssue['severity'],
    detectedAt: r.detected_at,
    duration: r.duration,
    status: r.status as InfrastructureIssue['status'],
    impact: r.impact,
  };
}

export const infrastructureApi = {
  list: async (params?: { status?: string; severity?: string }): Promise<InfrastructureIssue[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.severity) qs.set('severity', params.severity);
    const query = qs.toString() ? `?${qs}` : '';
    const data = await api.get<InfrastructureApiResponse[]>(`/infrastructure${query}`);
    return data.map(toFrontend);
  },

  get: async (id: string): Promise<InfrastructureIssue> => {
    const data = await api.get<InfrastructureApiResponse>(`/infrastructure/${id}`);
    return toFrontend(data);
  },

  updateStatus: async (id: string, status: string): Promise<InfrastructureIssue> => {
    const data = await api.patch<InfrastructureApiResponse>(`/infrastructure/${id}`, { status });
    return toFrontend(data);
  },
};
