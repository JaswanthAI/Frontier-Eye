export interface AIDetectionMetric {
  category: string;
  count: number;
  threatRate: number; // percentage
  averageConfidence: number;
  icon: string;
}

export interface HourlyDetection {
  hour: string;
  people: number;
  vehicles: number;
  threats: number;
  crossings: number;
}

export interface SectorThreatData {
  sector: string;
  activeCameras: number;
  threatsToday: number;
  riskScore: number; // 0-100
  status: 'NORMAL' | 'ELEVATED' | 'HIGH ALERT';
}

export interface PersonMatchCandidate {
  id: string;
  confidence: number;
  camera: string;
  cameraId: string;
  location: string;
  sector: string;
  timestamp: string;
  trackingId: string;
  direction: string;
  speed: string;
  snapshotUrl: string;
  facialSimilarity: number;
  clothingMatch: number;
  bodySilhouette: number;
  verified: boolean;
}
