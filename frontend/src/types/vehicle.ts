export interface VehicleRecord {
  id: string;
  cameraId: string;
  cameraName: string;
  location: string;
  sector: string;
  trackingId?: number;
  plateNumber: string;
  plateConfidence: number;
  plateLowConfidence: boolean;
  vehicleType: string;
  vehicleColor: string;
  snapshotPath: string;
  plateCropPath: string;
  isSuspect: boolean;
  suspectVehicleId?: string;
  status: string;
  bbox: string;
  detectedAt: string;
  createdAt: string;
}

export interface SuspectVehicle {
  id: string;
  plateNumber: string;
  vehicleType: string;
  vehicleColor: string;
  description: string;
  notes: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'ACTIVE' | 'RESOLVED' | 'ARCHIVED';
  lastSeenCameraId?: string;
  lastSeenAt?: string;
  detectionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SuspectVehicleCreate {
  id?: string;
  plate_number: string;
  vehicle_type: string;
  vehicle_color?: string;
  description?: string;
  notes?: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status?: 'ACTIVE' | 'RESOLVED' | 'ARCHIVED';
}

export interface SuspectVehicleUpdate {
  plate_number?: string;
  vehicle_type?: string;
  vehicle_color?: string;
  description?: string;
  notes?: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status?: 'ACTIVE' | 'RESOLVED' | 'ARCHIVED';
}

export interface VehicleStats {
  total_records: number;
  total_suspects: number;
  suspect_detections: number;
  active_suspects: number;
  records_today: number;
  by_type: Record<string, number>;
}
