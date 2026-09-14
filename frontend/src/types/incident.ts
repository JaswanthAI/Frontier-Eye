import { AlertSeverity, AlertType } from './alert';

export interface IncidentTimelineStep {
  time: string;
  stage: string;
  description: string;
  actor: string;
  badgeType: 'critical' | 'warning' | 'info' | 'success';
}

export interface IncidentInvestigation {
  id: string; // e.g. INC-2026-00421
  threatType: AlertType;
  severity: AlertSeverity;
  camera: string;
  cameraId: string;
  location: string;
  sector: string;
  timestamp: string;
  trackingId: string;
  confidence: number;
  status: 'ACTIVE' | 'UNDER INVESTIGATION' | 'CONTAINED' | 'RESOLVED';
  summary: string;
  timeline: IncidentTimelineStep[];
  trajectory: { x: number; y: number; time: string; zone: string }[];
  snapshot: string;
  assignedTeam: string;
  operatorNotes: string[];
  cameraHealth: {
    fps: number;
    latency: string;
    signal: number;
    packetLoss: string;
  };
}

export interface InfrastructureIssue {
  id: string;
  camera: string;
  cameraId: string;
  sector: string;
  issue: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  detectedAt: string;
  duration: string;
  status: 'Active' | 'Investigating' | 'Resolved';
  impact: string;
}
