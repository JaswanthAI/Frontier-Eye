"""Bounded background jobs shared by camera workers."""
import logging
import queue
import threading

logger = logging.getLogger(__name__)


class BackgroundJobs:
    def __init__(self, name, capacity=16):
        self.name = name
        self.queue = queue.Queue(maxsize=capacity)
        self.thread = None
        self.lock = threading.Lock()
        self.dropped = 0

    def submit(self, callback):
        with self.lock:
            if self.thread is None or not self.thread.is_alive():
                self.thread = threading.Thread(target=self._run, name=self.name, daemon=True)
                self.thread.start()
        try:
            self.queue.put_nowait(callback)
            return True
        except queue.Full:
            self.dropped += 1
            if self.dropped % 100 == 1:
                logger.warning("%s queue full; skipped jobs=%d", self.name, self.dropped)
            return False

    def _run(self):
        while True:
            callback = self.queue.get()
            try:
                if callback is None:
                    return
                callback()
            except Exception:
                logger.exception("%s job failed", self.name)
            finally:
                self.queue.task_done()

    def stop(self):
        if self.thread and self.thread.is_alive():
            self.queue.put(None, timeout=5)
            self.thread.join(timeout=10)


ocr_jobs = BackgroundJobs("ocr-jobs", 8)
face_jobs = BackgroundJobs("face-jobs", 4)
