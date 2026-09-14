export interface ThreatEvent {
  id: string;
  cameraId: string;
  cameraName: string;
  eventType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  objectType: string;
  trackingId?: number;
  previousRegion: string;
  currentRegion: string;
  direction: string;
  confidence: number;
  snapshotPath: string;
  location: string;
  sector: string;
  status: 'DETECTED' | 'ACKNOWLEDGED' | 'RESOLVED' | 'DISMISSED' | 'NEW' | string;
  timestamp: string;
  createdAt: string;
  updatedAt: string;
}

export interface ThreatEventCount {
  total: number;
  active: number;
  critical: number;
  high: number;
}
