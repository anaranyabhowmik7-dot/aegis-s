import numpy as np
from sklearn.ensemble import IsolationForest

class AnomalyEngine:
    def __init__(self):
        self.model = IsolationForest(contamination=0.15, random_state=42)
        self.is_trained = False
        self._bootstrap_train()

    def _extract_features(self, event: dict):
        failed = float(event.get("failed_attempts", 0))
        hour = float(event.get("hour", 12))
        bytes_out = float(event.get("bytes_out", 500))
        priv = 1.0 if str(event.get("action", "")).lower() in ("sudo", "admin", "chmod", "role_change", "escalate") else 0.0
        return [failed, hour, bytes_out, priv]

    def _bootstrap_train(self):
        baseline = np.array([
            [0, 10, 400, 0],
            [1, 11, 800, 0],
            [0, 14, 1200, 0],
            [0, 16, 600, 0],
            [1, 9, 300, 0],
            [0, 15, 950, 0],
            [12, 3, 50000, 1],
            [25, 2, 120000, 1],
        ])
        self.model.fit(baseline)
        self.is_trained = True

    def score_event(self, event: dict) -> float:
        feats = np.array([self._extract_features(event)])
        raw_score = self.model.decision_function(feats)[0]
        risk = max(0.0, min(100.0, (0.25 - raw_score) * 140.0))
        return round(risk, 2)

    def retrain(self, events: list):
        if len(events) < 5:
            self._bootstrap_train()
            return {"status": "retrained_with_baseline", "samples": len(events)}
        matrix = np.array([self._extract_features(e) for e in events])
        self.model.fit(matrix)
        self.is_trained = True
        return {"status": "retrained", "samples": len(events)}

ml_engine = AnomalyEngine()
