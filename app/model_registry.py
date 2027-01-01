"""One detector per weights file; independent tracking state per camera."""
import logging
from pathlib import Path
import threading
from types import SimpleNamespace
from .config import settings

logger = logging.getLogger(__name__)
_models = {}
_lock = threading.RLock()


class SharedDetector:
    def __init__(self, path):
        from ultralytics import YOLO
        import torch
        key = str(Path(path).resolve())
        with _lock:
            if key not in _models:
                device = "cuda:0" if settings.use_gpu and torch.cuda.is_available() else "cpu"
                model = YOLO(key)
                model.to(device)
                _models[key] = model
                logger.info("Loaded detector once: %s on %s", Path(key).name, device)
            self.model = _models[key]
            self._half = str(self.model.device).startswith("cuda")
        self.predictor = SimpleNamespace(trackers=[])
        self._tracker_name = None

    @property
    def names(self):
        return self.model.names

    def to(self, device):
        # Device is selected once from USE_GPU at registry initialization.
        return self

    def __call__(self, frame, **kwargs):
        with _lock:
            return self.model.predict(frame, **kwargs)

    def track(self, frame, tracker="bytetrack.yaml", persist=True, **kwargs):
        import torch
        from ultralytics.trackers.track import TRACKER_MAP
        from ultralytics.utils import YAML, IterableSimpleNamespace
        from ultralytics.utils.checks import check_yaml
        with _lock:
            if not self.predictor.trackers or self._tracker_name != tracker:
                cfg = IterableSimpleNamespace(**YAML.load(check_yaml(tracker)))
                cfg.device = self.model.device
                self.predictor.trackers = [TRACKER_MAP[cfg.tracker_type](args=cfg)]
                self._tracker_name = tracker
            trk = self.predictor.trackers[0]
            if not persist:
                trk.reset()
            results = self.model.predict(frame, **kwargs)
            for i, result in enumerate(results):
                tracks = trk.update(result.boxes.cpu().numpy(), result.orig_img)
                if len(tracks):
                    results[i] = result[tracks[:, -1].astype(int)]
                    results[i].update(boxes=torch.as_tensor(tracks[:, :-1], device=result.boxes.data.device))
            return results
