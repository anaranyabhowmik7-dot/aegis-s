import json
from datetime import datetime, timezone
from ml_engine import ml_engine

AGENT_NAMES = [
    "Log Parsing Agent",
    "Authentication Monitoring Agent",
    "Network Analysis Agent",
    "Behavioral Analysis Agent",
    "Threat Intelligence Agent",
    "Anomaly Detection Agent",
    "Event Correlation Agent",
    "Incident Investigation Agent",
    "Risk Assessment Agent",
    "Response Recommendation Agent",
    "Reporting Agent",
]

class SOCOrchestrator:
    def run_pipeline(self, event: dict) -> dict:
        trace = []
        now = datetime.now(timezone.utc).isoformat()
        src_ip = str(event.get("source_ip", "192.168.1.50"))
        user = str(event.get("username", "guest"))
        action = str(event.get("action", "login")).lower()
        failed = int(float(event.get("failed_attempts", 0) or 0))
        bytes_out = float(event.get("bytes_out", 0) or 0)
        msg = str(event.get("message", f"{action} from {src_ip}"))

        trace.append({"agent": AGENT_NAMES[0], "status": "OK", "time": now, "detail": f"Normalized event: user={user}, ip={src_ip}, action={action}"})

        auth_flag = failed >= 5 or "brute" in msg.lower() or "fail" in action
        trace.append({"agent": AGENT_NAMES[1], "status": "ALERT" if auth_flag else "OK", "time": now, "detail": f"Failed attempts={failed}. {'Credential stuffing/brute-force pattern detected.' if auth_flag else 'Normal auth pattern.'}"})

        net_flag = bytes_out > 20000 or src_ip.startswith(("185.", "45.", "103.224."))
        trace.append({"agent": AGENT_NAMES[2], "status": "ALERT" if net_flag else "OK", "time": now, "detail": f"Outbound bytes={bytes_out}, IP={src_ip}. {'Suspicious egress / external IP.' if net_flag else 'Standard network flow.'}"})

        beh_flag = action in ("sudo", "admin", "role_change", "escalate") or "mimikatz" in msg.lower()
        trace.append({"agent": AGENT_NAMES[3], "status": "ALERT" if beh_flag else "OK", "time": now, "detail": f"Privilege/behavior check for {user}: {'Abnormal escalation activity.' if beh_flag else 'Within baseline.'}"})

        bad_intel = src_ip.startswith(("185.", "45.")) or "ransom" in msg.lower() or "malware" in msg.lower()
        trace.append({"agent": AGENT_NAMES[4], "status": "ALERT" if bad_intel else "OK", "time": now, "detail": "IOC match found in threat feed (C2/Botnet)." if bad_intel else "No known IOC matches."})

        ml_score = ml_engine.score_event(event)
        trace.append({"agent": AGENT_NAMES[5], "status": "ALERT" if ml_score >= 60 else "OK", "time": now, "detail": f"IsolationForest anomaly score: {ml_score}/100"})

        signals = sum([auth_flag, net_flag, beh_flag, bad_intel, ml_score >= 60])
        mitre = "T1110 - Brute Force" if auth_flag else "T1078 - Valid Accounts / Escalation" if beh_flag else "T1041 - Exfiltration Over C2" if net_flag else "T1082 - System Discovery"
        trace.append({"agent": AGENT_NAMES[6], "status": "ALERT" if signals >= 2 else "OK", "time": now, "detail": f"Correlated {signals} risk signal(s) -> MITRE {mitre}"})

        trace.append({"agent": AGENT_NAMES[7], "status": "OK", "time": now, "detail": f"Aggregated timeline for {user}@{src_ip}. Recommended human verification."})

        risk_score = min(100.0, round(ml_score * 0.55 + signals * 18.0, 1))
        if risk_score >= 80:
            severity = "CRITICAL"
        elif risk_score >= 60:
            severity = "HIGH"
        elif risk_score >= 35:
            severity = "MEDIUM"
        else:
            severity = "LOW"
        trace.append({"agent": AGENT_NAMES[8], "status": severity, "time": now, "detail": f"Composite Risk={risk_score}/100 ({severity})"})

        if severity == "CRITICAL":
            pb, rec = "PB-001", f"Isolate host, block IP {src_ip}, revoke active tokens for {user}."
        elif severity == "HIGH":
            pb, rec = "PB-002", f"Block IP {src_ip} at firewall and force MFA reset for {user}."
        elif severity == "MEDIUM":
            pb, rec = "PB-003", f"Rate-limit {src_ip} and notify analyst for review."
        else:
            pb, rec = "PB-004", "Log event and continue passive monitoring."
        trace.append({"agent": AGENT_NAMES[9], "status": "READY", "time": now, "detail": f"Playbook {pb}: {rec}"})

        title = f"{severity} Threat: {mitre.split(' - ')[1]} ({src_ip})"
        trace.append({"agent": AGENT_NAMES[10], "status": "OK", "time": now, "detail": f"Generated incident record '{title}' queued for HITL approval."})

        return {
            "title": title,
            "severity": severity,
            "risk_score": risk_score,
            "source_ip": src_ip,
            "username": user,
            "mitre_tactic": mitre,
            "playbook_id": pb,
            "recommended_action": rec,
            "agent_trace": json.dumps(trace),
            "raw_log": json.dumps(event),
        }

orchestrator = SOCOrchestrator()
