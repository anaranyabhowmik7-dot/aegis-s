import React, { useEffect, useState, useCallback } from "react";
import { ShieldAlert, Activity, Upload, Send, CheckCircle, XCircle, AlertTriangle, RefreshCw, Server, Cpu } from "lucide-react";
import AIAgentSearchBar from "./components/AIAgentSearchBar";
interface AgentTrace {
  agent: string;
  status: string;
  time: string;
  detail: string;
}

interface Incident {
  id: number;
  title: string;
  severity: string;
  risk_score: number;
  status: string;
  source_ip: string;
  username: string;
  mitre_tactic: string;
  playbook_id: string;
  recommended_action: string;
  agent_trace: AgentTrace[];
  created_at: string;
}

interface AgentInfo {
  agent_name: string;
  status: string;
  last_message: string;
  events_processed: number;
}

export default function App() {
  const [apiUrl, setApiUrl] = useState(
    localStorage.getItem("aegis_api_url") || import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
  );
  const [connected, setConnected] = useState(false);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [selected, setSelected] = useState<Incident | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const [sourceIp, setSourceIp] = useState("185.220.101.4");
  const [username, setUsername] = useState("admin");
  const [action, setAction] = useState("sudo");
  const [failedAttempts, setFailedAttempts] = useState(14);
  const [bytesOut, setBytesOut] = useState(45000);
  const [message, setMessage] = useState("Repeated brute-force followed by privilege escalation");

  const headers = {
    "Content-Type": "application/json",
    "ngrok-skip-browser-warning": "true",
  };

  const saveUrl = (url: string) => {
    const clean = url.replace(/\/+$/, "");
    setApiUrl(clean);
    localStorage.setItem("aegis_api_url", clean);
  };

  const fetchData = useCallback(async () => {
    try {
      const [hRes, iRes, aRes] = await Promise.all([
        fetch(`${apiUrl}/api/health`, { headers }),
        fetch(`${apiUrl}/api/incidents`, { headers }),
        fetch(`${apiUrl}/api/agents`, { headers }),
      ]);
      if (hRes.ok) {
        setConnected(true);
        setIncidents(await iRes.json());
        setAgents(await aRes.json());
      } else {
        setConnected(false);
      }
    } catch {
      setConnected(false);
    }
  }, [apiUrl]);

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 4000);
    return () => clearInterval(timer);
  }, [fetchData]);

  const sendLiveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("Sending live event through 11-agent pipeline...");
    try {
      const res = await fetch(`${apiUrl}/api/ingest/live`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          source_ip: sourceIp,
          username,
          action,
          failed_attempts: Number(failedAttempts),
          bytes_out: Number(bytesOut),
          hour: new Date().getHours(),
          message,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStatusMsg(`Ingested #${data.id}: ${data.title} (Risk ${data.risk_score})`);
        fetchData();
      } else {
        setStatusMsg("Failed to ingest event. Check backend URL.");
      }
    } catch {
      setStatusMsg("Connection error. Make sure FastAPI & ngrok are running.");
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    setStatusMsg(`Uploading ${file.name}...`);
    try {
      const res = await fetch(`${apiUrl}/api/ingest/upload`, {
        method: "POST",
        headers: { "ngrok-skip-browser-warning": "true" },
        body: form,
      });
      if (res.ok) {
        const data = await res.json();
        setStatusMsg(`Uploaded ${data.ingested} events from ${data.filename}`);
        fetchData();
      } else {
        setStatusMsg("Upload failed.");
      }
    } catch {
      setStatusMsg("Upload failed: cannot reach backend.");
    }
  };

  const decide = async (id: number, decision: "APPROVED" | "REJECTED" | "ESCALATED") => {
    await fetch(`${apiUrl}/api/incidents/${id}/decision`, {
      method: "POST",
      headers,
      body: JSON.stringify({ decision }),
    });
    setStatusMsg(`Incident #${id} marked ${decision}`);
    fetchData();
  };

  const retrainML = async () => {
    const res = await fetch(`${apiUrl}/api/ml/retrain`, { method: "POST", headers });
    if (res.ok) setStatusMsg("IsolationForest ML model retrained.");
  };

  const resetAll = async () => {
    await fetch(`${apiUrl}/api/reset`, { method: "POST", headers });
    setSelected(null);
    setStatusMsg("All incidents and agent counters reset.");
    fetchData();
  };

  const sevColor = (s: string) =>
    s === "CRITICAL" ? "bg-red-500/20 text-red-400 border-red-500/40" :
    s === "HIGH" ? "bg-orange-500/20 text-orange-400 border-orange-500/40" :
    s === "MEDIUM" ? "bg-yellow-500/20 text-yellow-400 border-yellow-500/40" :
    "bg-emerald-500/20 text-emerald-400 border-emerald-500/40";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6 font-sans">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-6">
        <div className="flex items-center gap-3">
          <ShieldAlert className="w-8 h-8 text-cyan-400" />
          <div>
            <h1 className="text-xl font-bold tracking-wide">AegisSOC v6.0 — 11-Agent Command Center</h1>
            <p className="text-xs text-slate-400">Vercel Frontend ↔ Local VS Code FastAPI Backend</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Server className={`w-4 h-4 ${connected ? "text-emerald-400" : "text-red-400"}`} />
          <input
            value={apiUrl}
            onChange={(e) => saveUrl(e.target.value)}
            placeholder="https://xxxx.ngrok-free.app"
            className="bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-xs w-64 focus:outline-none focus:border-cyan-500"
          />
          <button onClick={retrainML} className="bg-indigo-600 hover:bg-indigo-500 text-xs px-3 py-1.5 rounded flex items-center gap-1">
            <Cpu className="w-3.5 h-3.5" /> Retrain ML
          </button>
          <button onClick={resetAll} className="bg-slate-800 hover:bg-slate-700 text-xs px-3 py-1.5 rounded flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </header>

      {statusMsg && (
        <div className="mb-4 px-4 py-2 rounded bg-cyan-950/60 border border-cyan-700/50 text-xs text-cyan-200">
          {statusMsg}
        </div>
      )}
      <AIAgentSearchBar />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <form onSubmit={sendLiveEvent} className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2 text-cyan-400">
            
            <Activity className="w-4 h-4" /> Live Threat / Log Ingestion (for real-time testing)
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <input value={sourceIp} onChange={(e) => setSourceIp(e.target.value)} placeholder="Source IP" className="bg-slate-950 border border-slate-700 rounded px-2.5 py-2" />
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" className="bg-slate-950 border border-slate-700 rounded px-2.5 py-2" />
            <select value={action} onChange={(e) => setAction(e.target.value)} className="bg-slate-950 border border-slate-700 rounded px-2.5 py-2">
              <option value="login">login</option>
              <option value="sudo">sudo</option>
              <option value="admin">admin</option>
              <option value="role_change">role_change</option>
              <option value="exfil">exfil</option>
            </select>
            <input type="number" value={failedAttempts} onChange={(e) => setFailedAttempts(Number(e.target.value))} placeholder="Failed Attempts" className="bg-slate-950 border border-slate-700 rounded px-2.5 py-2" />
            <input type="number" value={bytesOut} onChange={(e) => setBytesOut(Number(e.target.value))} placeholder="Bytes Out" className="bg-slate-950 border border-slate-700 rounded px-2.5 py-2" />
            <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Log Message" className="md:col-span-2 bg-slate-950 border border-slate-700 rounded px-2.5 py-2" />
            <button type="submit" className="bg-cyan-600 hover:bg-cyan-500 font-semibold rounded px-3 py-2 flex items-center justify-center gap-1">
              <Send className="w-3.5 h-3.5" /> Ingest Now
            </button>
          </div>
        </form>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold mb-2 flex items-center gap-2 text-emerald-400">
              <Upload className="w-4 h-4" /> Bulk Log Upload
            </h2>
            <p className="text-xs text-slate-400 mb-3">Upload JSON, CSV, or Excel (.xlsx) log files to run all 11 agents in batch mode.</p>
          </div>
          <label className="border border-dashed border-slate-600 hover:border-cyan-400 rounded-lg p-4 text-center text-xs cursor-pointer transition">
            Click to select .json / .csv / .xlsx
            <input type="file" accept=".json,.csv,.xlsx,.xls" onChange={handleUpload} className="hidden" />
          </label>
        </div>
      </div>

      <section className="mb-6">
        <h2 className="text-sm font-semibold mb-3 text-slate-300">Active Agents ({agents.length})</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
          {agents.map((a) => (
            <div key={a.agent_name} className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold text-cyan-300 truncate">{a.agent_name.replace(" Agent", "")}</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <p className="text-[10px] text-slate-400 truncate">{a.last_message}</p>
              <p className="text-[10px] text-slate-500 mt-1">Events: {a.events_processed}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold mb-3">Human-in-the-Loop (HITL) Incident Queue ({incidents.length})</h2>
          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
            {incidents.length === 0 && (
              <p className="text-xs text-slate-500 py-8 text-center">No incidents yet. Use Live Threat Ingestion or upload a log file.</p>
            )}
            {incidents.map((inc) => (
              <div
                key={inc.id}
                onClick={() => setSelected(inc)}
                className={`p-3 rounded-lg border cursor-pointer transition ${
                  selected?.id === inc.id ? "border-cyan-500 bg-slate-800/80" : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold">{inc.title}</span>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] px-2 py-0.5 rounded border ${sevColor(inc.severity)}`}>{inc.severity} ({inc.risk_score})</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">{inc.status}</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mb-2">User: {inc.username} • IP: {inc.source_ip} • Playbook: {inc.playbook_id}</p>
                <div className="flex items-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); decide(inc.id, "APPROVED"); }} className="bg-emerald-600/90 hover:bg-emerald-500 text-[11px] px-2.5 py-1 rounded flex items-center gap-1">
                    <CheckCircle className="w-3 h-3" /> Approve
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); decide(inc.id, "REJECTED"); }} className="bg-slate-700 hover:bg-slate-600 text-[11px] px-2.5 py-1 rounded flex items-center gap-1">
                    <XCircle className="w-3 h-3" /> Reject
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); decide(inc.id, "ESCALATED"); }} className="bg-amber-600/90 hover:bg-amber-500 text-[11px] px-2.5 py-1 rounded flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Escalate
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold mb-3">11-Agent Orchestration Trace</h2>
          {!selected ? (
            <p className="text-xs text-slate-500">Click an incident on the left to inspect all 11 agent outputs.</p>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {selected.agent_trace.map((t, i) => (
                <div key={i} className="bg-slate-950 border border-slate-800 rounded p-2 text-[11px]">
                  <div className="flex justify-between font-semibold text-cyan-300">
                    <span>{i + 1}. {t.agent}</span>
                    <span className="text-[10px] text-slate-400">{t.status}</span>
                  </div>
                  <p className="text-slate-400 mt-0.5">{t.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
