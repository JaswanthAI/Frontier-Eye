import { useEffect } from 'react';
import { API_BASE_URL } from '../../api/apiClient';

const CAMERA_ID = 'CAM-001';
const CAMERA_FPS = 15;
const MAX_UPLOAD_WIDTH = 640;
const MAX_UPLOAD_HEIGHT = 480;
const UPLOAD_TIMEOUT_MS = 2_500;
const LEASE_KEY = 'frontier-eye:cam-001-bridge-lease';
const LEASE_TTL_MS = 8_000;

type CameraLease = { ownerId: string; updatedAt: number };

function createId(prefix: string) {
  if (typeof crypto.randomUUID === 'function') return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getTabOwnerId() {
  const key = 'frontier-eye:cam-001-bridge-owner';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const created = createId('bridge');
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return createId('bridge');
  }
}

function readLease(): CameraLease | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEASE_KEY) ?? 'null') as CameraLease | null;
    return parsed && typeof parsed.ownerId === 'string' && typeof parsed.updatedAt === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

/** Owns the single CAM-001 browser MediaStream for this browser profile. */
export function BrowserCameraBridge() {
  useEffect(() => {
    const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
    if (!navigator.mediaDevices?.getUserMedia || (!window.isSecureContext && !isLocalHost)) return;

    let stopped = false;
    let stream: MediaStream | null = null;
    let sessionId: string | null = null;
    let frameSequence = -1; // Backend requires the first frame in every session to be sequence 0.
    let uploadTimer: number | null = null;
    let healthTimer: number | null = null;
    let retryTimer: number | null = null;
    let uploadInFlight = false;
    let acquiring = false;
    let retryDelayMs = 500;
    // Keep ownership through a document reload in this tab. The camera session
    // itself remains unique per acquisition, so stale frame protection is not
    // weakened when the bridge remounts.
    const ownerId = getTabOwnerId();
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('frontier-eye-cam-001') : null;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;

    const ownsLease = () => {
      const lease = readLease();
      return lease?.ownerId === ownerId && Date.now() - lease.updatedAt < LEASE_TTL_MS;
    };
    const claimLease = () => {
      const lease = readLease();
      if (lease && lease.ownerId !== ownerId && Date.now() - lease.updatedAt < LEASE_TTL_MS) return false;
      try {
        localStorage.setItem(LEASE_KEY, JSON.stringify({ ownerId, updatedAt: Date.now() }));
        channel?.postMessage({ type: 'lease', ownerId });
        return true;
      } catch {
        // Session validation still protects the backend if storage is unavailable.
        return true;
      }
    };
    const renewLease = () => {
      if (!ownsLease()) return claimLease();
      try { localStorage.setItem(LEASE_KEY, JSON.stringify({ ownerId, updatedAt: Date.now() })); } catch { /* no-op */ }
      return true;
    };
    const releaseLease = () => {
      try {
        if (readLease()?.ownerId === ownerId) localStorage.removeItem(LEASE_KEY);
      } catch { /* no-op */ }
      channel?.postMessage({ type: 'release', ownerId });
    };
    const clearUploadTimer = () => {
      if (uploadTimer !== null) window.clearInterval(uploadTimer);
      uploadTimer = null;
    };
    const stopServerSession = async (id: string | null) => {
      if (!id) return;
      try {
        await fetch(`${API_BASE_URL}/camera/browser-session/stop`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: id, camera_id: CAMERA_ID }),
          keepalive: true,
        });
      } catch { /* backend watchdog expires abandoned sessions */ }
    };
    const releaseStream = () => {
      clearUploadTimer();
      stream?.getTracks().forEach(track => track.stop());
      stream = null;
      video.srcObject = null;
    };
    const scheduleRecovery = (delay = retryDelayMs) => {
      if (stopped || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void acquireStream();
      }, delay);
      retryDelayMs = Math.min(retryDelayMs * 2, 10_000);
    };
    const invalidateCurrentSession = async (releaseOwnership = false) => {
      const oldSessionId = sessionId;
      sessionId = null;
      frameSequence = -1;
      releaseStream();
      await stopServerSession(oldSessionId);
      if (releaseOwnership) releaseLease();
    };

    const sendLatestFrame = () => {
      const currentSessionId = sessionId;
      if (
        uploadInFlight || stopped || !currentSessionId || !ownsLease() ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
      ) return;
      if (video.videoWidth && video.videoHeight) {
        const scale = Math.min(1, MAX_UPLOAD_WIDTH / video.videoWidth, MAX_UPLOAD_HEIGHT / video.videoHeight);
        const targetW = Math.max(160, Math.round(video.videoWidth * scale));
        const targetH = Math.max(120, Math.round(video.videoHeight * scale));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
      }
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) return;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const sequence = ++frameSequence;
      const capturedAt = Date.now() / 1000;
      uploadInFlight = true;
      canvas.toBlob(blob => {
        if (!blob) { uploadInFlight = false; return; }
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
        fetch(`${API_BASE_URL}/camera/browser-frame`, {
          method: 'POST',
          headers: {
            'Content-Type': 'image/jpeg',
            'X-Camera-Id': CAMERA_ID,
            'X-Camera-Session-Id': currentSessionId,
            'X-Camera-Frame-Sequence': String(sequence),
            'X-Camera-Captured-At': String(capturedAt),
          },
          body: blob,
          signal: controller.signal,
        }).then(async response => {
          if (!response.ok) {
            const text = await response.text();
            const err = new Error(`${response.status}: ${text}`);
            (err as Error & { status?: number }).status = response.status;
            throw err;
          }
          retryDelayMs = 500;
          renewLease();
        }).catch(error => {
          if (error instanceof DOMException && error.name === 'AbortError') {
            // Timed out waiting for backend; drop this frame and let the next interval send a fresh one.
            return;
          }
          const status = (error as { status?: number })?.status;
          // Only tear down and reacquire on actual 409 session ownership conflict.
          if (sessionId === currentSessionId && status === 409) {
            console.warn(`[Camera] frame rejected camera=${CAMERA_ID} session=${currentSessionId.slice(0, 8)} sequence=${sequence}: ${String(error)}`);
            void invalidateCurrentSession(true).finally(() => scheduleRecovery());
          }
        }).finally(() => {
          window.clearTimeout(timeoutId);
          uploadInFlight = false;
        });
      }, 'image/jpeg', 0.72);
    };
    const startUploads = () => {
      clearUploadTimer();
      sendLatestFrame();
      uploadTimer = window.setInterval(sendLatestFrame, 1_000 / CAMERA_FPS);
    };
    const acquireStream = async () => {
      if (stopped || acquiring) return;
      if (!claimLease()) {
        scheduleRecovery(LEASE_TTL_MS);
        return;
      }
      const liveTrack = stream?.getVideoTracks().find(track => track.readyState === 'live');
      if (liveTrack && sessionId && video.srcObject === stream) {
        renewLease();
        startUploads();
        return;
      }
      acquiring = true;
      await invalidateCurrentSession(false);
      if (!claimLease()) { acquiring = false; scheduleRecovery(LEASE_TTL_MS); return; }
      const nextSessionId = createId('session');
      try {
        const started = await fetch(`${API_BASE_URL}/camera/browser-session/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: nextSessionId, camera_id: CAMERA_ID }),
        });
        if (!started.ok) throw new Error(`session start failed (${started.status})`);
        if (stopped || !ownsLease()) { await stopServerSession(nextSessionId); return; }
        sessionId = nextSessionId;
        frameSequence = -1;
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280, min: 640 }, height: { ideal: 720, min: 480 }, frameRate: { ideal: 15, max: 30 } },
          audio: false,
        });
        if (stopped || !ownsLease() || sessionId !== nextSessionId) {
          mediaStream.getTracks().forEach(track => track.stop());
          return;
        }
        stream = mediaStream;
        for (const track of mediaStream.getVideoTracks()) {
          track.addEventListener('ended', () => {
            if (sessionId === nextSessionId) void invalidateCurrentSession(true).finally(() => scheduleRecovery());
          }, { once: true });
        }
        video.srcObject = mediaStream;
        await video.play();
        retryDelayMs = 500;
        startUploads();
      } catch (error) {
        console.info('[Camera] browser bridge unavailable:', error instanceof Error ? error.message : error);
        if (sessionId === nextSessionId) await invalidateCurrentSession(true);
        scheduleRecovery();
      } finally {
        acquiring = false;
      }
    };

    channel?.addEventListener('message', event => {
      if (event.data?.type === 'lease' && event.data.ownerId !== ownerId && sessionId) {
        void invalidateCurrentSession(false).finally(() => scheduleRecovery(LEASE_TTL_MS));
      }
    });
    const onVisibilityChange = () => { if (!document.hidden) void acquireStream(); };
    const checkCameraHealth = async () => {
      if (stopped) return;
      const liveTrack = stream?.getVideoTracks().some(track => track.readyState === 'live');
      if (!liveTrack || !sessionId || !ownsLease()) void acquireStream();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    healthTimer = window.setInterval(() => { void checkCameraHealth(); }, 2_000);
    void acquireStream();

    return () => {
      stopped = true;
      if (healthTimer !== null) window.clearInterval(healthTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      // Release while the channel is still open; React Fast Refresh runs this
      // cleanup before mounting the replacement bridge.
      void invalidateCurrentSession(true).finally(() => channel?.close());
    };
  }, []);
  return null;
}
