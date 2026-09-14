export type AlertSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type AlertType = 
  | 'Unauthorized Border Crossing'
  | 'Border Crossing'
  | 'Intrusion Detected'
  | 'Loitering Detected'
  | 'Unauthorized Vehicle'
  | 'Abandoned Object'
  | 'Camera Blocked'
  | 'Camera Disconnected'
  | 'Unusual Movement'
  | 'Person of Interest Match';

export type AlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'INVESTIGATING' | 'RESOLVED';

export interface Alert {
  id: string;
  severity: AlertSeverity;
  alertType: AlertType;
  camera: string;
  cameraId: string;
  location: string;
  sector: string;
  timestamp: string;
  trackingId?: string;
  confidence: number;
  status: AlertStatus;
  description: string;
  snapshotUrl?: string;
  assignedTo?: string;
  createdAt?: string;
  updatedAt?: string;
}
