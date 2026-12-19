import os
import json
import time
from typing import Dict, Any
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY")
client = genai.Client(api_key=API_KEY) if API_KEY else None

# Ordered list of models to try if one returns 503 UNAVAILABLE
FALLBACK_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
]

SYSTEM_PROMPT = """
You are AegisSOC AI Agent, a senior Security Operations Center (SOC) analyst.
You analyze system logs, incidents, ML anomalies (IsolationForest), and authentication events.
Given the user's natural language question and the live SOC context data provided:
1. Answer clearly why an error/anomaly occurred.
2. Give a concrete decision when asked about logins/access: ALLOW, BLOCK, or ESCALATE_MFA, with reasoning.
3. Whenever the user asks for charts, trends, distributions, or statistics on large sample logs, return structured chart data.

ALWAYS respond strictly in valid JSON with this schema:
{
  "answer": "Clear, concise executive explanation in plain English.",
  "decision": "ALLOW | BLOCK | ESCALATE_MFA | NONE",
  "severity": "LOW | MEDIUM | HIGH | CRITICAL | INFO",
  "recommended_actions": ["Action 1", "Action 2"],
  "chart": {
    "type": "bar | line | pie | none",
    "title": "Chart title",
    "xKey": "label",
    "dataKeys": ["count"],
    "data": [{"label": "example", "count": 10}]
  }
}
"""

def analyze_soc_query(user_query: str, soc_context: Dict[str, Any]) -> Dict[str, Any]:
    if not client:
        return {
            "answer": "GEMINI_API_KEY is not configured in backend/.env.",
            "decision": "NONE",
            "severity": "INFO",
            "recommended_actions": ["Set GEMINI_API_KEY in backend/.env and restart uvicorn."],
            "chart": {"type": "none", "title": "", "xKey": "label", "dataKeys": [], "data": []},
        }

    prompt = f"""
LIVE SOC CONTEXT (summarized from mini_soc.db / uploaded logs):
{json.dumps(soc_context, default=str)[:18000]}

USER QUERY:
{user_query}
"""

    last_error = ""
    for model_name in FALLBACK_MODELS:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            return json.loads(response.text)
        except Exception as e:
            last_error = str(e)
            if "503" in last_error or "UNAVAILABLE" in last_error:
                time.sleep(0.5)
                continue
            break

    return {
        "answer": f"LLM analysis failed across fallback models: {last_error}",
        "decision": "NONE",
        "severity": "LOW",
        "recommended_actions": ["Wait a moment and retry your query."],
        "chart": {"type": "none", "title": "", "xKey": "label", "dataKeys": [], "data": []},
    }