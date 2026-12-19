from sqlalchemy import Column, Integer, String, Float, Text, DateTime
from datetime import datetime, timezone
from database import Base

class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    severity = Column(String, nullable=False)
    risk_score = Column(Float, default=0.0)
    status = Column(String, default="PENDING_APPROVAL")
    source_ip = Column(String, default="0.0.0.0")
    username = Column(String, default="unknown")
    mitre_tactic = Column(String, default="Unknown")
    playbook_id = Column(String, default="PB-001")
    recommended_action = Column(Text, default="")
    agent_trace = Column(Text, default="[]")
    raw_log = Column(Text, default="")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

class AgentLog(Base):
    __tablename__ = "agent_logs"

    id = Column(Integer, primary_key=True, index=True)
    agent_name = Column(String, nullable=False)
    status = Column(String, default="ACTIVE")
    last_message = Column(Text, default="")
    events_processed = Column(Integer, default=0)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
