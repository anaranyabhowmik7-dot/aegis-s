from pydantic import BaseModel
from sqlalchemy import func
from llm_agent import analyze_soc_query
import io
import json
import pandas as pd
from datetime import datetime, timezone
from fastapi import FastAPI, Depends, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import Base, engine, get_db
from models import Incident, AgentLog
from agents import orchestrator, AGENT_NAMES
from ml_engine import ml_engine

Base.metadata.create_all(bind=engine)

app = FastAPI(title="AegisSOC Multi-Agent Backend", version="6.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

class LiveEvent(BaseModel):
    source_ip: str = "185.220.101.4"
    username: str = "admin"
    action: str = "login"
    failed_attempts: int = 0
    bytes_out: float = 500
    hour: int = 12
    message: str = "Live telemetry event"

class DecisionPayload(BaseModel):
    decision: str

def _seed_agents(db: Session):
    if db.query(AgentLog).count() == 0:
        for name in AGENT_NAMES:
            db.add(AgentLog(agent_name=name, status="ACTIVE", last_message="Standing by for telemetry", events_processed=0))
        db.commit()

def _bump_agents(db: Session, last_msg: str):
    agents = db.query(AgentLog).all()
    for a in agents:
        a.events_processed += 1
        a.last_message = last_msg
        a.updated_at = datetime.now(timezone.utc)
    db.commit()

@app.on_event("startup")
def startup():
    db = next(get_db())
    _seed_agents(db)

@app.get("/api/health")
def health():
    return {"status": "online", "service": "AegisSOC v6.0", "agents": len(AGENT_NAMES)}

@app.get("/api/incidents")
def list_incidents(db: Session = Depends(get_db)):
    rows = db.query(Incident).order_by(Incident.id.desc()).all()
    return [
        {
            "id": r.id,
            "title": r.title,
            "severity": r.severity,
            "risk_score": r.risk_score,
            "status": r.status,
            "source_ip": r.source_ip,
            "username": r.username,
            "mitre_tactic": r.mitre_tactic,
            "playbook_id": r.playbook_id,
            "recommended_action": r.recommended_action,
            "agent_trace": json.loads(r.agent_trace or "[]"),
            "raw_log": r.raw_log,
            "created_at": r.created_at.isoformat() if r.created_at else "",
        }
        for r in rows
    ]

@app.get("/api/agents")
def list_agents(db: Session = Depends(get_db)):
    _seed_agents(db)
    rows = db.query(AgentLog).all()
    return [
        {
            "agent_name": r.agent_name,
            "status": r.status,
            "last_message": r.last_message,
            "events_processed": r.events_processed,
            "updated_at": r.updated_at.isoformat() if r.updated_at else "",
        }
        for r in rows
    ]

@app.post("/api/ingest/live")
def ingest_live(payload: LiveEvent, db: Session = Depends(get_db)):
    result = orchestrator.run_pipeline(payload.model_dump())
    inc = Incident(**result, status="PENDING_APPROVAL")
    db.add(inc)
    db.commit()
    db.refresh(inc)
    _bump_agents(db, f"Processed live event from {payload.source_ip} ({result['severity']})")
    return {"id": inc.id, "severity": inc.severity, "risk_score": inc.risk_score, "title": inc.title}

@app.post("/api/ingest/upload")
async def ingest_upload(file: UploadFile = File(...), db: Session = Depends(get_db)):
    content = await file.read()
    name = (file.filename or "").lower()
    if name.endswith(".json"):
        data = json.loads(content.decode("utf-8"))
        records = data if isinstance(data, list) else [data]
    elif name.endswith(".csv"):
        df = pd.read_csv(io.BytesIO(content))
        records = df.to_dict(orient="records")
    elif name.endswith((".xlsx", ".xls")):
        df = pd.read_excel(io.BytesIO(content))
        records = df.to_dict(orient="records")
    else:
        raise HTTPException(status_code=400, detail="Unsupported file format. Use JSON, CSV, or XLSX.")

    created = 0
    for row in records[:100]:
        result = orchestrator.run_pipeline(row)
        db.add(Incident(**result, status="PENDING_APPROVAL"))
        created += 1
    db.commit()
    _bump_agents(db, f"Bulk ingested {created} event(s) from {file.filename}")
    return {"ingested": created, "filename": file.filename}

@app.post("/api/incidents/{incident_id}/decision")
def update_decision(incident_id: int, payload: DecisionPayload, db: Session = Depends(get_db)):
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    if payload.decision not in ("APPROVED", "REJECTED", "ESCALATED"):
        raise HTTPException(status_code=400, detail="Invalid decision")
    inc.status = payload.decision
    db.commit()
    return {"id": inc.id, "status": inc.status}

@app.post("/api/ml/retrain")
def retrain_ml(db: Session = Depends(get_db)):
    rows = db.query(Incident).all()
    events = []
    for r in rows:
        try:
            events.append(json.loads(r.raw_log))
        except Exception:
            pass
    return ml_engine.retrain(events)

@app.post("/api/reset")
def reset_all(db: Session = Depends(get_db)):
    db.query(Incident).delete()
    for a in db.query(AgentLog).all():
        a.events_processed = 0
        a.last_message = "System reset complete"
    db.commit()
    return {"status": "reset_complete"}
class AIQueryRequest(BaseModel):
    query: str

@app.post("/api/ai/query")
def ai_agent_search(payload: AIQueryRequest, db: Session = Depends(get_db)):
    total_incidents = db.query(func.count(Incident.id)).scalar() or 0
    recent_incidents = (
        db.query(Incident)
        .order_by(Incident.id.desc())
        .limit(40)
        .all()
    )

    severity_counts = {}
    type_counts = {}
    recent_list = []

    for inc in recent_incidents:
        sev = getattr(inc, "severity", "UNKNOWN")
        cat = getattr(inc, "event_type", None) or getattr(inc, "title", "Unknown")
        severity_counts[sev] = severity_counts.get(sev, 0) + 1
        type_counts[cat] = type_counts.get(cat, 0) + 1
        recent_list.append({
            "id": inc.id,
            "severity": sev,
            "event_type": cat,
            "source_ip": getattr(inc, "source_ip", None),
            "username": getattr(inc, "username", None),
            "status": getattr(inc, "status", None),
            "risk_score": getattr(inc, "risk_score", None),
            "description": getattr(inc, "description", None),
        })

    soc_context = {
        "total_incidents_in_db": total_incidents,
        "severity_distribution_recent": severity_counts,
        "event_type_distribution_recent": type_counts,
        "recent_incidents": recent_list,
    }

    return analyze_soc_query(payload.query, soc_context)