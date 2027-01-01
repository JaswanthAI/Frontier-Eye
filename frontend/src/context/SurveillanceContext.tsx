import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Camera, CameraStatus, BorderSector } from '../types/camera';
import { Alert, AlertStatus } from '../types/alert';
import { camerasApi } from '../api/camerasApi';
import { alertsApi } from '../api/alertsApi';

export type NavigationPage =
  | 'dashboard'
  | 'surveillance'
  | 'cameras'
  | 'border-map'
  | 'ai-detection'
  | 'video-enhancement'
  | 'person-matching'
  | 'alerts'
  | 'incident-investigation'
  | 'event-history'
  | 'infrastructure'
  | 'analytics'
  | 'reports'
  | 'settings'
  | 'vehicles';

export type ThreatLevel = 'LOW' | 'GUARDED' | 'ELEVATED' | 'HIGH' | 'CRITICAL';

export interface ActivityEvent {
  id: string;
  time: string;
  type: 'critical' | 'warning' | 'info' | 'success';
  title: string;
  camera: string;
  sector: string;
  trackingId?: string;
}

export interface ActiveCrossingThreat {
  id: string;
  camera: string;
  trackingId: string;
  direction: string;
  severity: string;
  timestamp: string;
  snapshotUrl?: string;
}

interface SurveillanceContextType {
  isLoading: boolean;
  loadError: string | null;
  currentPage: NavigationPage;
  setCurrentPage: (page: NavigationPage) => void;
  cameras: Camera[];
  setCameras: (cameras: Camera[]) => void;
  alerts: Alert[];
  threatLevel: ThreatLevel;
  activeThreatCount: number;
  peopleDetectedCount: number;
  vehiclesDetectedCount: number;
  borderCrossingsCount: number;
  infrastructureIssuesCount: number;
  gridSize: 1 | 4 | 9 | 16;
  setGridSize: (size: 1 | 4 | 9 | 16) => void;
  selectedSector: string;
  setSelectedSector: (sector: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedCamera: Camera | null;
  setSelectedCamera: (cam: Camera | null) => void;
  selectedIncidentId: string;
  setSelectedIncidentId: (id: string) => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => void;
  threatAlarmEnabled: boolean;
  setThreatAlarmEnabled: (enabled: boolean) => void;
  activeCrossingThreat: ActiveCrossingThreat | null;
  dismissCrossingThreat: () => void;
  triggerAlarmSound: () => Promise<boolean>;
  activityFeed: ActivityEvent[];
  acknowledgeAlert: (id: string) => Promise<void>;
  resolveAlert: (id: string) => Promise<void>;
  togglePinCamera: (id: string) => void;
  restartCamera: (id: string) => void;
  testCameraSignal: (id: string) => void;
  currentTime: string;
  currentDate: string;
  timeUTC: string;
  dateUTC: string;
  timeIST: string;
  dateIST: string;
  triggerSoundPing: () => void;
}

const SurveillanceContext = createContext<SurveillanceContextType | undefined>(undefined);

export const SurveillanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const getPageFromHash = (): NavigationPage => {
    try {
      const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      const validPages: NavigationPage[] = [
        'dashboard', 'surveillance', 'cameras', 'border-map',
        'ai-detection', 'video-enhancement', 'person-matching',
        'alerts', 'incident-investigation', 'event-history',
        'infrastructure', 'analytics', 'reports', 'settings', 'vehicles'
      ];
      return validPages.includes(hash as NavigationPage) ? (hash as NavigationPage) : 'dashboard';
    } catch {
      return 'dashboard';
    }
  };

  const [currentPage, setCurrentPageState] = useState<NavigationPage>(getPageFromHash);

  const setCurrentPage = (page: NavigationPage) => {
    setCurrentPageState(page);
    try {
      window.location.hash = `#/${page}`;
    } catch { }
  };

  useEffect(() => {
    const onHashChange = () => {
      setCurrentPageState(getPageFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [gridSize, setGridSize] = useState<1 | 4 | 9 | 16>(4);
  const [selectedSector, setSelectedSector] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCamera, setSelectedCamera] = useState<Camera | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  // Settings: Notifications and Threat Alarm Sound with persistent localStorage
  const [notificationsEnabled, setNotificationsEnabledState] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('surv_notifications_enabled');
      return stored !== 'false';
    } catch {
      return true;
    }
  });

  const setNotificationsEnabled = (val: boolean) => {
    setNotificationsEnabledState(val);
    try {
      localStorage.setItem('surv_notifications_enabled', String(val));
    } catch { }
  };

  const [threatAlarmEnabled, setThreatAlarmEnabledState] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('surv_alarm_sound_enabled');
      return stored !== 'false';
    } catch {
      return true;
    }
  });

  const setThreatAlarmEnabled = (val: boolean) => {
    setThreatAlarmEnabledState(val);
    try {
      localStorage.setItem('surv_alarm_sound_enabled', String(val));
    } catch { }
  };

  const [activeCrossingThreat, setActiveCrossingThreat] = useState<ActiveCrossingThreat | null>(null);
  const dismissCrossingThreat = () => setActiveCrossingThreat(null);

  // Audio Alarm instance
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const triggerAlarmSound = useCallback(async (): Promise<boolean> => {
    if (!threatAlarmEnabled) return false;
    try {
      if (!audioRef.current) {
        audioRef.current = new Audio('/alarm.wav');
      }
      audioRef.current.currentTime = 0;
      audioRef.current.volume = Number(localStorage.getItem('surv_alarm_volume') ?? 0.85);
      await audioRef.current.play();
      return true;
    } catch (err) {
      console.warn('[SurveillanceContext] Audio playback blocked by browser policy:', err);
      return false;
    }
  }, [threatAlarmEnabled]);

  // Track alert IDs to notify on newly arrived events
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const isInitialAlertLoadRef = useRef<boolean>(true);
  // Only show error banner after 3 consecutive total failures (both cameras + alerts)
  const consecutiveFailsRef = useRef<number>(0);

  // KPI counts — derived from real data only
  const [peopleDetectedCount, setPeopleDetectedCount] = useState<number>(0);
  const [vehiclesDetectedCount, setVehiclesDetectedCount] = useState<number>(0);
  const [borderCrossingsCount, setBorderCrossingsCount] = useState<number>(0);
  const [infrastructureIssuesCount, setInfrastructureIssuesCount] = useState<number>(0);

  // Live dual time ticker (India IST & Global UTC)
  const [currentTime, setCurrentTime] = useState<string>('');
  const [currentDate, setCurrentDate] = useState<string>('');
  const [timeUTC, setTimeUTC] = useState<string>('');
  const [dateUTC, setDateUTC] = useState<string>('');
  const [timeIST, setTimeIST] = useState<string>('');
  const [dateIST, setDateIST] = useState<string>('');

  // Activity feed — populated from real alert/detection data only
  const [activityFeed, setActivityFeed] = useState<ActivityEvent[]>([]);

  // Clock updates every second: India Standard Time (IST) and Global Time (UTC)
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();

      const istTimeStr = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);

      const istDateStr = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(now);

      const utcTimeStr = now.toLocaleTimeString('en-US', {
        timeZone: 'UTC',
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }) + ' UTC';

      const utcDateStr = now.toLocaleDateString('en-US', {
        timeZone: 'UTC',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      setCurrentTime(istTimeStr);
      setCurrentDate(istDateStr);
      setTimeIST(istTimeStr);
      setDateIST(istDateStr);
      setTimeUTC(utcTimeStr);
      setDateUTC(utcDateStr);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch cameras and alerts from backend — no mock fallback
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const loadAll = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const [camResult, alertResult] = await Promise.allSettled([
          camerasApi.list(),
          alertsApi.list(),
        ]);
        if (cancelled) return;

        const camOk = camResult.status === 'fulfilled';
        const altOk = alertResult.status === 'fulfilled';

        if (!camOk && !altOk) {
          consecutiveFailsRef.current += 1;
          // Only show the banner when:
          // 1. We have NO cached camera data at all (first-load failure), OR
          // 2. 10+ consecutive total failures (prolonged backend outage)
          // This prevents noisy transient-error banners while data is still displayed.
          if (consecutiveFailsRef.current >= 10) {
            setLoadError('Backend unavailable. Retrying automatically.');
          }
        } else {
          consecutiveFailsRef.current = 0;
          setLoadError(null);
        }

        const cams = camOk ? (camResult as PromiseFulfilledResult<Camera[]>).value : null;
        const alts = altOk ? (alertResult as PromiseFulfilledResult<typeof alerts>).value : null;

        if (cams) setCameras(cams);
        if (alts) setAlerts(alts);

        // KPI counts — use whatever data we have
        if (cams) {
          setPeopleDetectedCount(cams.reduce((s, c) => s + (c.detectedPeople || 0), 0));
          setVehiclesDetectedCount(cams.reduce((s, c) => s + (c.detectedVehicles || 0), 0));
        }
        if (alts) {
          setBorderCrossingsCount(
            alts.filter(a =>
              (a.alertType === 'Unauthorized Border Crossing' ||
                a.alertType === 'Border Crossing' ||
                a.description?.includes('BORDER CROSSING')) &&
              a.status === 'ACTIVE'
            ).length
          );
          setInfrastructureIssuesCount(
            alts.filter(a =>
              a.alertType === 'Camera Disconnected' || a.alertType === 'Camera Blocked'
            ).length
          );
        }

        // New crossing threat popup + alarm (only on fresh alerts)
        if (alts) {
          const activeCrossings = alts.filter(a =>
            (a.alertType === 'Unauthorized Border Crossing' ||
              a.alertType === 'Border Crossing' ||
              a.alertType === 'Person of Interest Match' ||
              a.description?.includes('BORDER CROSSING')) &&
            a.status === 'ACTIVE'
          );

          if (!isInitialAlertLoadRef.current) {
            for (const ca of activeCrossings) {
              if (!seenAlertIdsRef.current.has(ca.id)) {
                let direction = 'BORDER A → BORDER B';
                if (ca.description?.includes('BORDER B → BORDER A')) {
                  direction = 'BORDER B → BORDER A';
                } else if (ca.description?.includes('BORDER A → BORDER B')) {
                  direction = 'BORDER A → BORDER B';
                }
                if (notificationsEnabled) {
                  setActiveCrossingThreat({
                    id: ca.id,
                    camera: ca.camera || ca.cameraId || 'CAM-001',
                    trackingId: ca.trackingId || 'N/A',
                    direction,
                    severity: ca.severity || 'HIGH',
                    timestamp: ca.timestamp
                      ? (ca.timestamp.includes('T')
                        ? ca.timestamp.split('T')[1].slice(0, 8)
                        : ca.timestamp.slice(11, 19))
                      : new Date().toLocaleTimeString(),
                    snapshotUrl: ca.snapshotUrl,
                  });
                }
                if (threatAlarmEnabled) triggerAlarmSound();
                break;
              }
            }
          }
          isInitialAlertLoadRef.current = false;
          seenAlertIdsRef.current = new Set(alts.map(a => a.id));

          // Activity feed from real alerts (newest first, max 20)
          setActivityFeed(
            alts.slice(0, 20).map(a => ({
              id: `alt-${a.id}`,
              time: a.timestamp || new Date(a.createdAt || '').toTimeString().split(' ')[0],
              type: a.severity === 'CRITICAL' ? 'critical'
                : a.severity === 'HIGH' || a.severity === 'MEDIUM' ? 'warning'
                  : 'info',
              title: a.alertType,
              camera: a.cameraId,
              sector: a.sector,
              trackingId: a.trackingId || undefined,
            } as ActivityEvent))
          );
        }

      } catch (err) {
        console.error('[SurveillanceContext] Failed to load data from backend:', err);
      } finally {
        inFlight = false;
        if (!cancelled) setIsLoading(false);
      }
    };
    loadAll();
    // Keep the control-plane polling light; live video uses MJPEG/WebSocket.
    // A long interval prevents slow/offline cameras from piling up requests.
    const interval = setInterval(loadAll, 10_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [notificationsEnabled, threatAlarmEnabled, triggerAlarmSound]);

  // Web Audio Tactical Beep
  const triggerSoundPing = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.onended = () => { void ctx.close(); };
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // Audio context might be restricted before user interaction
    }
  }, [soundEnabled]);

  // Keyboard shortcut Ctrl+K / Cmd+K for global search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Alert management actions — optimistic local update + backend sync
  const acknowledgeAlert = async (id: string) => {
    try {
      const updated = await alertsApi.acknowledge(id);
      setAlerts(prev => prev.map(a => a.id === id ? updated : a));
    } catch (err) {
      setLoadError(String(err instanceof Error ? err.message : err));
      throw err;
    }
  };
  const resolveAlert = async (id: string) => {
    try {
      const updated = await alertsApi.resolve(id);
      setAlerts(prev => prev.map(a => a.id === id ? updated : a));
    } catch (err) {
      setLoadError(String(err instanceof Error ? err.message : err));
      throw err;
    }
  };

  const togglePinCamera = (id: string) => {
    setCameras(prev => prev.map(c => c.id === id ? { ...c, isPinned: !c.isPinned } : c));
    const cam = cameras.find(c => c.id === id);
    if (cam) {
      camerasApi.updatePin(id, !cam.isPinned).catch(() => { });
    }
  };

  const restartCamera = (id: string) => {
    camerasApi.reconnect(id).then(() => camerasApi.list()).then(setCameras)
      .catch(err => setLoadError(String(err.message || err)));
  };
  const testCameraSignal = (id: string) => {
    camerasApi.getHealth(id).then(() => camerasApi.list()).then(setCameras)
      .catch(err => setLoadError(String(err.message || err)));
  };

  // Derive active threat count and overall Threat Level from real alert data
  const activeCriticalAlerts = alerts.filter(a => a.status === 'ACTIVE' && (a.severity === 'CRITICAL' || a.severity === 'HIGH'));
  const activeThreatCount = activeCriticalAlerts.length;

  let threatLevel: ThreatLevel = 'LOW';
  if (activeCriticalAlerts.some(a => a.severity === 'CRITICAL')) {
    threatLevel = 'HIGH';
  } else if (activeCriticalAlerts.length > 2) {
    threatLevel = 'ELEVATED';
  } else if (activeCriticalAlerts.length > 0) {
    threatLevel = 'GUARDED';
  }

  return (
    <SurveillanceContext.Provider
      value={{
        isLoading,
        loadError,
        currentPage,
        setCurrentPage,
        cameras,
        setCameras,
        alerts,
        threatLevel,
        activeThreatCount,
        peopleDetectedCount,
        vehiclesDetectedCount,
        borderCrossingsCount,
        infrastructureIssuesCount,
        gridSize,
        setGridSize,
        selectedSector,
        setSelectedSector,
        searchQuery,
        setSearchQuery,
        selectedCamera,
        setSelectedCamera,
        selectedIncidentId,
        setSelectedIncidentId,
        isSearchOpen,
        setIsSearchOpen,
        setSearchOpen: setIsSearchOpen,
        soundEnabled,
        setSoundEnabled,
        notificationsEnabled,
        setNotificationsEnabled,
        threatAlarmEnabled,
        setThreatAlarmEnabled,
        activeCrossingThreat,
        dismissCrossingThreat,
        triggerAlarmSound,
        activityFeed,
        acknowledgeAlert,
        resolveAlert,
        togglePinCamera,
        restartCamera,
        testCameraSignal,
        currentTime,
        currentDate,
        timeUTC,
        dateUTC,
        timeIST,
        dateIST,
        triggerSoundPing,
      }}
    >
      {children}
    </SurveillanceContext.Provider>
  );
};

export const useSurveillance = () => {
  const context = useContext(SurveillanceContext);
  if (!context) throw new Error('useSurveillance must be used within a SurveillanceProvider');
  return context;
};
