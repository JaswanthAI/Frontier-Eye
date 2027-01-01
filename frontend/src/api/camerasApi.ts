/**
 * Cameras API — CRUD operations and real-time management for border cameras.
 * Maps to backend /cameras router.
 */
import { api } from './apiClient';
import { Camera, CameraCreatePayload, CameraCountResponse, StreamType, CameraType } from '../types/camera';

/** Shape returned by the backend — uses snake_case */
export interface CameraApiResponse {
  id: string;
  name: string;
  location: string;
  sector: string;
  status: string;
  connection_state?: string;
  connection_error?: string;
  signal_quality: number;
  video_quality: string;
  fps: number;
  resolution: string;
  last_seen: string;
  ai_processing: boolean;
  is_pinned: boolean;
  threat_level: string;
  detected_people: number;
  detected_vehicles: number;
  thermal_enabled: boolean;
  night_vision: boolean;
  latitude: number;
  longitude: number;
  rtsp_url: string;
  stream_type?: string;
  stream_url?: string;
  stream_username?: string;
  stream_password?: string;
  camera_type?: string;
  border_boundary_pct?: number;
  has_virtual_border: boolean;
  virtual_border_y: number | null;
  detections: unknown[];
  created_at: string;
  updated_at: string;
}

/** Convert snake_case backend response to camelCase Camera type used by frontend */
export function toCameraFrontend(r: CameraApiResponse): Camera {
  return {
    id: r.id,
    name: r.name,
    location: r.location,
    sector: r.sector as Camera['sector'],
    status: r.status as Camera['status'],
    connectionState: r.connection_state,
    connectionError: r.connection_error,
    signalQuality: r.signal_quality ?? 0,
    videoQuality: (r.video_quality || '1080p HD') as Camera['videoQuality'],
    fps: r.fps ?? 0,
    resolution: r.resolution || '1920x1080',
    lastSeen: r.last_seen || 'Recently',
    aiProcessing: r.ai_processing ?? true,
    isPinned: r.is_pinned ?? false,
    threatLevel: (r.threat_level || 'LOW') as Camera['threatLevel'],
    detectedPeople: r.detected_people ?? 0,
    detectedVehicles: r.detected_vehicles ?? 0,
    thermalEnabled: r.thermal_enabled ?? false,
    nightVision: r.night_vision ?? false,
    latitude: r.latitude ?? 0,
    longitude: r.longitude ?? 0,
    rtspUrl: r.rtsp_url || '',
    streamType: (r.stream_type as StreamType) || 'webcam',
    streamUrl: r.stream_url || '',
    streamUsername: r.stream_username || '',
    streamPassword: r.stream_password || '',
    cameraType: (r.camera_type as CameraType) || 'Fixed',
    borderBoundaryPct: r.border_boundary_pct ?? 50,
    hasVirtualBorder: r.has_virtual_border ?? false,
    virtualBorderY: r.virtual_border_y ?? undefined,
    detections: (r.detections as Camera['detections']) || [],
  };
}

export const camerasApi = {
  list: async (params?: { sector?: string; status?: string }): Promise<Camera[]> => {
    const qs = new URLSearchParams();
    if (params?.sector) qs.set('sector', params.sector);
    if (params?.status) qs.set('status', params.status);
    const query = qs.toString() ? `?${qs}` : '';
    const data = await api.get<CameraApiResponse[]>(`/cameras${query}`);
    return data.map(toCameraFrontend);
  },

  get: async (id: string): Promise<Camera> => {
    const data = await api.get<CameraApiResponse>(`/cameras/${id}`);
    return toCameraFrontend(data);
  },

  getCount: async (): Promise<CameraCountResponse> => {
    return api.get<CameraCountResponse>('/cameras/count');
  },

  createCamera: async (payload: CameraCreatePayload): Promise<Camera> => {
    const data = await api.post<CameraApiResponse>('/cameras', payload);
    return toCameraFrontend(data);
  },

  deleteCamera: async (id: string): Promise<void> => {
    return api.delete<void>(`/cameras/${id}`);
  },

  updatePin: (id: string, isPinned: boolean) =>
    api.patch<CameraApiResponse>(`/cameras/${id}`, { is_pinned: isPinned }),

  updateStatus: (id: string, status: string) =>
    api.patch<CameraApiResponse>(`/cameras/${id}`, { status }),

  patch: (id: string, updates: Partial<CameraApiResponse>) =>
    api.patch<CameraApiResponse>(`/cameras/${id}`, updates),

  reconnect: (id: string) =>
    api.post<{ status: string; message: string }>(`/cameras/${id}/reconnect`, {}),

  getHealth: (id: string) =>
    api.get<Record<string, unknown>>(`/cameras/${id}/health`),

  testStream: (payload: { url: string; username?: string; password?: string; stream_type?: StreamType }) =>
    api.post<{
      success: boolean;
      reachable: boolean;
      effective_url?: string;
      note?: string;
      message?: string;
      error?: string;
      resolution?: string;
      pc_ip?: string;
    }>('/cameras/test-stream', payload),
};

