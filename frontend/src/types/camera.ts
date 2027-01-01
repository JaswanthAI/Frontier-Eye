export type CameraStatus = 
  | 'ONLINE' 
  | 'OFFLINE' 
  | 'BLOCKED' 
  | 'DISCONNECTED' 
  | 'DEGRADED' 
  | 'SUSPECTED DAMAGE';

export type BorderSector = 
  | 'Sector 1 - North Outpost'
  | 'Sector 2 - River Boundary'
  | 'Sector 3 - Valley Pass'
  | 'Sector 4 - High Altitude Ridge'
  | 'Sector 5 - Eastern Gate'
  | 'Sector 6 - Buffer Zone Alpha'
  | 'Sector 7 - Perimeter Fence'
  | 'Sector 8 - Southern Desert';

export type StreamType = 'webcam' | 'rtsp' | 'mjpeg' | 'webrtc' | 'file';
export type CameraType = 'Fixed' | 'PTZ' | 'Bullet' | 'Dome' | 'Thermal' | 'Panoramic';

export interface BoundingBox {
  id: string;
  type: 'person' | 'vehicle' | 'threat' | 'unknown' | 'object';
  label: string;
  trackingId: string;
  confidence: number;
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  width: number;
  height: number;
  speed?: string;
  direction?: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
  movementTrail?: { x: number; y: number }[];
  isCrossingBorder?: boolean;
}

export interface Camera {
  connectionState?: string;
  connectionError?: string;
  id: string;
  name: string;
  location: string;
  sector: BorderSector;
  status: CameraStatus;
  signalQuality: number; // 0-100
  videoQuality: '4K Ultra' | '1080p HD' | '720p Fair' | 'Degraded' | 'N/A';
  fps: number;
  resolution: string;
  lastSeen: string;
  aiProcessing: boolean;
  isPinned: boolean;
  threatLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  detectedPeople: number;
  detectedVehicles: number;
  thermalEnabled: boolean;
  nightVision: boolean;
  latitude: number;
  longitude: number;
  rtspUrl: string;
  streamType?: StreamType;
  streamUrl?: string;
  streamUsername?: string;
  streamPassword?: string;
  cameraType?: CameraType;
  borderBoundaryPct?: number;
  hasVirtualBorder: boolean;
  virtualBorderY?: number; // percentage Y line
  detections: BoundingBox[];
}

export interface CameraCreatePayload {
  id?: string;
  name: string;
  location: string;
  sector: string;
  status?: CameraStatus;
  stream_type?: string;
  stream_url?: string;
  stream_username?: string;
  stream_password?: string;
  camera_type?: string;
  fps?: number;
  resolution?: string;
  ai_processing?: boolean;
  border_boundary_pct?: number;
  has_virtual_border?: boolean;
  virtual_border_y?: number;
  rtsp_url?: string;
  latitude?: number;
  longitude?: number;
}

export interface CameraCountResponse {
  total: number;
  online: number;
  offline: number;
}
