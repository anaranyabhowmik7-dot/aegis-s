import React, { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

const COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6"];

interface ChartData {
  type: "bar" | "line" | "pie" | "none";
  title: string;
  xKey: string;
  dataKeys: string[];
  data: Record<string, any>[];
}

interface AIResponse {
  answer: string;
  decision: "ALLOW" | "BLOCK" | "ESCALATE_MFA" | "NONE";
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "INFO";
  recommended_actions: string[];
  chart: ChartData;
}

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export default function AIAgentSearchBar() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AIResponse | null>(null);
  const [error, setError] = useState("");

  const handleAsk = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const finalQuery = preset || query.trim();
    if (!finalQuery) return;
    if (preset) setQuery(preset);

    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/ai/query`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({ query: finalQuery }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: AIResponse = await res.json();
      setResult(data);
    } catch (err: any) {
      setError(`Could not reach AI Agent backend (${err.message}).`);
    } finally {
      setLoading(false);
    }
  };

  const decisionBadge = (d: AIResponse["decision"]) => {
    if (d === "BLOCK") return "bg-red-600/20 text-red-400 border-red-500/40";
    if (d === "ESCALATE_MFA") return "bg-amber-600/20 text-amber-400 border-amber-500/40";
    if (d === "ALLOW") return "bg-emerald-600/20 text-emerald-400 border-emerald-500/40";
    return "hidden";
  };

  return (
    <div className="w-full mb-6 bg-slate-900 border border-slate-700/80 rounded-xl p-4 shadow-lg">
      <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask AegisSOC AI: e.g. 'Why did this error happen?', 'Should I block login from last IP?', or 'Show a chart of incident severities'..."
          className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-medium text-sm px-5 py-2.5 rounded-lg transition"
        >
          {loading ? "Analyzing..." : "Ask AI Agent"}
        </button>
      </form>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2 mt-2.5">
        {[
          "Why did the latest critical error happen?",
          "Should we block the most recent suspicious login?",
          "Give me a bar chart of incident severities",
        ].map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => handleAsk(undefined, prompt)}
            className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1 rounded-full border border-slate-700"
          >
            {prompt}
          </button>
        ))}
      </div>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      {result && (
        <div className="mt-4 border-t border-slate-800 pt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-800 text-cyan-300 border border-cyan-500/30">
              Severity: {result.severity}
            </span>
            {result.decision !== "NONE" && (
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded border ${decisionBadge(
                  result.decision
                )}`}
              >
                Access Decision: {result.decision}
              </span>
            )}
          </div>

          <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
            {result.answer}
          </p>

          {result.recommended_actions?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Recommended Actions
              </h4>
              <ul className="list-disc list-inside text-sm text-slate-300 space-y-1">
                {result.recommended_actions.map((act, idx) => (
                  <li key={idx}>{act}</li>
                ))}
              </ul>
            </div>
          )}

          {result.chart && result.chart.type !== "none" && result.chart.data?.length > 0 && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-4">
              <h4 className="text-sm font-medium text-slate-200 mb-3">
                {result.chart.title}
              </h4>
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  {result.chart.type === "bar" ? (
                    <BarChart data={result.chart.data}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey={result.chart.xKey || "label"} stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} />
                      <Tooltip />
                      {(result.chart.dataKeys?.length ? result.chart.dataKeys : ["count"]).map(
                        (k, i) => (
                          <Bar key={k} dataKey={k} fill={COLORS[i % COLORS.length]} radius={[4, 4, 0, 0]} />
                        )
                      )}
                    </BarChart>
                  ) : result.chart.type === "line" ? (
                    <LineChart data={result.chart.data}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey={result.chart.xKey || "label"} stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} />
                      <Tooltip />
                      {(result.chart.dataKeys?.length ? result.chart.dataKeys : ["count"]).map(
                        (k, i) => (
                          <Line key={k} type="monotone" dataKey={k} stroke={COLORS[i % COLORS.length]} strokeWidth={2} />
                        )
                      )}
                    </LineChart>
                  ) : (
                    <PieChart>
                      <Pie
                        data={result.chart.data}
                        dataKey={result.chart.dataKeys?.[0] || "count"}
                        nameKey={result.chart.xKey || "label"}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        label
                      >
                        {result.chart.data.map((_, idx) => (
                          <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}