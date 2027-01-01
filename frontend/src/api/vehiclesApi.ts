/**
 * Vehicles & ANPR API — Endpoints for vehicle detection logs, ANPR matching, and suspect database.
 */
import { api } from './apiClient';
import {
  VehicleRecord,
  SuspectVehicle,
  SuspectVehicleCreate,
  SuspectVehicleUpdate,
  VehicleStats,
} from '../types/vehicle';

interface BackendVehicleRecord {
  id: string;
  camera_id: string;
  camera_name: string;
  location: string;
  sector: string;
  tracking_id: number | null;
  plate_number: string;
  plate_confidence: number;
  plate_low_confidence: boolean;
  vehicle_type: string;
  vehicle_color: string;
  snapshot_path: string;
  plate_crop_path: string;
  is_suspect: boolean;
  suspect_vehicle_id: string | null;
  status: string;
  bbox: string;
  detected_at: string;
  created_at: string;
}

interface BackendSuspectVehicle {
  id: string;
  plate_number: string;
  vehicle_type: string;
  vehicle_color: string;
  description: string;
  notes: string;
  severity: string;
  status: string;
  last_seen_camera_id: string | null;
  last_seen_at: string | null;
  detection_count: number;
  created_at: string;
  updated_at: string;
}

function toVehicleRecord(r: BackendVehicleRecord): VehicleRecord {
  return {
    id: r.id,
    cameraId: r.camera_id,
    cameraName: r.camera_name,
    location: r.location,
    sector: r.sector,
    trackingId: r.tracking_id ?? undefined,
    plateNumber: r.plate_number,
    plateConfidence: r.plate_confidence,
    plateLowConfidence: r.plate_low_confidence,
    vehicleType: r.vehicle_type,
    vehicleColor: r.vehicle_color,
    snapshotPath: r.snapshot_path,
    plateCropPath: r.plate_crop_path,
    isSuspect: r.is_suspect,
    suspectVehicleId: r.suspect_vehicle_id ?? undefined,
    status: r.status,
    bbox: r.bbox,
    detectedAt: r.detected_at,
    createdAt: r.created_at,
  };
}

function toSuspectVehicle(r: BackendSuspectVehicle): SuspectVehicle {
  return {
    id: r.id,
    plateNumber: r.plate_number,
    vehicleType: r.vehicle_type,
    vehicleColor: r.vehicle_color,
    description: r.description,
    notes: r.notes,
    severity: (r.severity || 'HIGH') as SuspectVehicle['severity'],
    status: (r.status || 'ACTIVE') as SuspectVehicle['status'],
    lastSeenCameraId: r.last_seen_camera_id ?? undefined,
    lastSeenAt: r.last_seen_at ?? undefined,
    detectionCount: r.detection_count ?? 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const vehiclesApi = {
  getRecords: async (params?: {
    camera_id?: string;
    vehicle_type?: string;
    is_suspect?: boolean;
    limit?: number;
  }): Promise<VehicleRecord[]> => {
    const qs = new URLSearchParams();
    if (params?.camera_id) qs.set('camera_id', params.camera_id);
    if (params?.vehicle_type) qs.set('vehicle_type', params.vehicle_type);
    if (params?.is_suspect !== undefined) qs.set('is_suspect', String(params.is_suspect));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString() ? `?${qs}` : '';
    const res = await api.get<BackendVehicleRecord[]>(`/vehicles/records${query}`);
    return res.map(toVehicleRecord);
  },

  getAnprRecords: async (params?: { query?: string; limit?: number }): Promise<VehicleRecord[]> => {
    const qs = new URLSearchParams();
    if (params?.query) qs.set('plate_number', params.query);
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString() ? `?${qs}` : '';
    const res = await api.get<BackendVehicleRecord[]>(`/vehicles/anpr${query}`);
    return res.map(toVehicleRecord);
  },

  getStats: async (): Promise<VehicleStats> => {
    return api.get<VehicleStats>('/vehicles/stats');
  },

  getSuspects: async (params?: { status?: string; severity?: string }): Promise<SuspectVehicle[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.severity) qs.set('severity', params.severity);
    const query = qs.toString() ? `?${qs}` : '';
    const res = await api.get<BackendSuspectVehicle[]>(`/vehicles/suspects${query}`);
    return res.map(toSuspectVehicle);
  },

  getSuspect: async (id: string): Promise<SuspectVehicle> => {
    const res = await api.get<BackendSuspectVehicle>(`/vehicles/suspects/${id}`);
    return toSuspectVehicle(res);
  },

  createSuspect: async (data: SuspectVehicleCreate): Promise<SuspectVehicle> => {
    const payload = {
      ...data,
      id: data.id || `SUS-${Date.now().toString().slice(-4)}`,
    };
    const res = await api.post<BackendSuspectVehicle>('/vehicles/suspects', payload);
    return toSuspectVehicle(res);
  },

  updateSuspect: async (id: string, data: SuspectVehicleUpdate): Promise<SuspectVehicle> => {
    const res = await api.patch<BackendSuspectVehicle>(`/vehicles/suspects/${id}`, data);
    return toSuspectVehicle(res);
  },

  deleteSuspect: async (id: string): Promise<void> => {
    return api.delete<void>(`/vehicles/suspects/${id}`);
  },
};
