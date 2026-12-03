"""Bounded Qt workers: never perform requests/SQLite waits in a GUI callback."""
from PyQt6.QtCore import QObject, QRunnable, QThreadPool, pyqtSignal, pyqtSlot


class _Signals(QObject):
    done = pyqtSignal(object)


class _Job(QRunnable):
    def __init__(self, fn):
        super().__init__()
        self.signals = _Signals()
        self.fn = fn
        self.cancelled = False

    def cancel(self):
        self.cancelled = True
        self.fn = None

    @pyqtSlot()
    def run(self):
        value, error = None, None
        fn, self.fn = self.fn, None
        try:
            if fn is not None and not self.cancelled:
                value = fn()
        except Exception as exc:
            error = exc
        finally:
            fn = None  # release closures holding authentication input promptly
            self.signals.done.emit((self, value, error))


class AsyncJobs(QObject):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.jobs = {}
        self.pool = QThreadPool.globalInstance()

    def submit(self, fn, callback):
        job = _Job(fn)
        self.jobs[id(job)] = (job, callback)
        job.signals.done.connect(self._done)
        self.pool.start(job)
        return job

    @pyqtSlot(object)
    def _done(self, completed):
        job, value, error = completed
        record = self.jobs.pop(id(job), None)
        job.signals.done.disconnect(self._done)
        if record is not None and not job.cancelled:
            record[1](value, error)

    def cancel_all(self):
        for job, _callback in list(self.jobs.values()):
            job.cancel()
