import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  Lightbulb,
  Loader2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import type { ImprovementTip, RunSampleResult, RunSummary } from '../types';

interface ResultsPageProps {
  selectedRunId: number | null;
  onSelectRun: (runId: number) => void;
}

type SampleFilter = 'all' | 'low' | 'failed';

function formatScore(score: number | null, note: string | null) {
  if (score !== null && score !== undefined) {
    return score.toFixed(2);
  }
  if (note) return note;
  return '—';
}

function scoreColorClass(score: number | null) {
  if (score === null || score === undefined) return 'text-slate-400';
  if (score < 0.5) return 'text-rose-400 font-semibold bg-rose-500/10 px-1.5 py-0.5 rounded';
  if (score < 0.7) return 'text-amber-300 font-medium';
  return 'text-emerald-400 font-medium';
}

export function ResultsPage({ selectedRunId, onSelectRun }: ResultsPageProps) {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [run, setRun] = useState<RunSummary | null>(null);
  const [samples, setSamples] = useState<RunSampleResult[]>([]);
  const [tips, setTips] = useState<ImprovementTip[]>([]);
  const [filter, setFilter] = useState<SampleFilter>('all');
  const [expandedContexts, setExpandedContexts] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listRuns()
      .then((list) => {
        setRuns(list);
        if (!selectedRunId && list.length > 0) {
          onSelectRun(list[0].id);
        } else if (list.length === 0) {
          setLoading(false);
        }
      })
      .catch((err: Error) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!selectedRunId) return;
    setLoading(true);
    setError(null);
    Promise.all([
      api.getRun(selectedRunId),
      api.getRunResults(selectedRunId),
      api.getRunTips(selectedRunId),
    ])
      .then(([runData, resultsData, tipsData]) => {
        setRun(runData);
        setSamples(resultsData);
        setTips(tipsData);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [selectedRunId]);

  const chartData = useMemo(() => {
    if (!run) return [];
    return [
      { name: 'Faithfulness', score: run.avg_faithfulness ?? 0, raw: run.avg_faithfulness },
      { name: 'Answer Relevancy', score: run.avg_answer_relevancy ?? 0, raw: run.avg_answer_relevancy },
      { name: 'Context Precision', score: run.avg_context_precision ?? 0, raw: run.avg_context_precision },
      { name: 'Context Recall', score: run.avg_context_recall ?? 0, raw: run.avg_context_recall },
    ].filter((d) => d.raw !== null && d.raw !== undefined);
  }, [run]);

  const filteredSamples = useMemo(() => {
    return samples.filter((s) => {
      if (filter === 'failed') return Boolean(s.error);
      if (filter === 'low') {
        const scores = [
          s.faithfulness,
          s.answer_relevancy,
          s.context_precision,
          s.context_recall,
        ].filter((v): v is number => v !== null && v !== undefined);
        return scores.some((v) => v < 0.5);
      }
      return true;
    });
  }, [samples, filter]);

  const toggleContexts = (id: number) => {
    setExpandedContexts((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Loading results...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-300">
        {error}
      </div>
    );
  }

  if (!run) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-12 text-center text-slate-400">
        No evaluation runs found. Start a run in the Evaluate tab first.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-slate-100">Evaluation Results</h1>
          <select
            value={run.id}
            onChange={(e) => onSelectRun(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                Run #{r.id} · {r.dataset_name} ({r.status})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`/api/runs/${run.id}/export?format=csv`}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </a>
          <a
            href={`/api/runs/${run.id}/export?format=json`}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON
          </a>
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Faithfulness', value: run.avg_faithfulness },
          { label: 'Answer Relevancy', value: run.avg_answer_relevancy },
          { label: 'Context Precision', value: run.avg_context_precision },
          { label: 'Context Recall', value: run.avg_context_recall },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-800 bg-[#111827] p-4"
          >
            <div className="text-xs text-slate-400">{card.label}</div>
            <div
              className={`text-2xl font-semibold mt-1 ${
                card.value === null || card.value === undefined
                  ? 'text-slate-500'
                  : card.value < 0.5
                    ? 'text-rose-400'
                    : card.value < 0.7
                      ? 'text-amber-300'
                      : 'text-emerald-400'
              }`}
            >
              {card.value !== null && card.value !== undefined ? card.value.toFixed(2) : 'N/A'}
            </div>
          </div>
        ))}

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Avg Latency</div>
          <div className="text-2xl font-semibold mt-1 text-sky-300">
            {run.avg_latency_ms !== null && run.avg_latency_ms !== undefined
              ? `${Math.round(run.avg_latency_ms)} ms`
              : '—'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-slate-400">Errors</div>
          <div
            className={`text-2xl font-semibold mt-1 ${
              run.error_count > 0 ? 'text-rose-400' : 'text-slate-200'
            }`}
          >
            {run.error_count}
          </div>
        </div>
      </div>

      {/* Bar Chart + Improvement Tips */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h2 className="text-sm font-semibold text-slate-200 mb-4">Metric Averages</h2>
          {chartData.length === 0 ? (
            <p className="text-sm text-slate-500 py-12 text-center">
              No numeric metric averages available for this run.
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                  <YAxis domain={[0, 1]} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '0.5rem',
                      color: '#f1f5f9',
                    }}
                  />
                  <Bar dataKey="score" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-200">
              Improvement Hypotheses (Rule-Based)
            </h2>
          </div>

          {tips.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              All scored metrics are 0.70 or above — no immediate bottlenecks flagged.
            </p>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {tips.map((tip) => (
                <div
                  key={tip.metric}
                  className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                    tip.severity === 'high'
                      ? 'border-rose-500/30 bg-rose-500/5'
                      : 'border-amber-500/30 bg-amber-500/5'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-100">{tip.metric_label}</span>
                    <span
                      className={
                        tip.severity === 'high' ? 'text-rose-300 font-medium' : 'text-amber-300'
                      }
                    >
                      avg {tip.average_score.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-slate-300">{tip.hypothesis}</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-400">
                    {tip.suggestions.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Per-Question Results Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-200">
            Per-Question Results ({filteredSamples.length})
          </h2>
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'low', label: 'Low-scoring (< 0.5)' },
                { id: 'failed', label: 'Failed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 uppercase">
              <tr>
                <th className="px-3 py-3 min-w-[200px]">Question</th>
                <th className="px-3 py-3 min-w-[220px]">Generated Answer</th>
                <th className="px-3 py-3 min-w-[180px]">Contexts</th>
                <th className="px-3 py-3 min-w-[160px]">Reference</th>
                <th className="px-3 py-3">Faithfulness</th>
                <th className="px-3 py-3">Relevancy</th>
                <th className="px-3 py-3">Precision</th>
                <th className="px-3 py-3">Recall</th>
                <th className="px-3 py-3">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredSamples.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    No samples match this filter.
                  </td>
                </tr>
              ) : (
                filteredSamples.map((s) => {
                  const isExpanded = Boolean(expandedContexts[s.id]);
                  return (
                    <tr key={s.id} className="align-top hover:bg-slate-900/40">
                      <td className="px-3 py-3 text-slate-200 font-medium">
                        {s.question}
                        {s.error && (
                          <div className="mt-1.5 flex items-start gap-1 text-rose-400 font-normal">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{s.error}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-300">
                        {s.answer || <span className="text-slate-600 italic">—</span>}
                      </td>
                      <td className="px-3 py-3 text-slate-400">
                        {s.contexts.length === 0 ? (
                          <span className="text-slate-600 italic">None</span>
                        ) : (
                          <div>
                            <button
                              type="button"
                              onClick={() => toggleContexts(s.id)}
                              className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              <span>{s.contexts.length} chunks</span>
                            </button>
                            {isExpanded && (
                              <div className="mt-2 space-y-1.5 max-w-xs">
                                {s.contexts.map((c, idx) => (
                                  <div
                                    key={idx}
                                    className="rounded border border-slate-800 bg-slate-950 p-2 text-[11px] text-slate-300"
                                  >
                                    [{idx + 1}] {c}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-400">
                        {s.reference || <span className="text-slate-600 italic">None</span>}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={scoreColorClass(s.faithfulness)}>
                          {formatScore(s.faithfulness, s.faithfulness_note)}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={scoreColorClass(s.answer_relevancy)}>
                          {formatScore(s.answer_relevancy, s.answer_relevancy_note)}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={scoreColorClass(s.context_precision)}>
                          {formatScore(s.context_precision, s.context_precision_note)}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={scoreColorClass(s.context_recall)}>
                          {formatScore(s.context_recall, s.context_recall_note)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-400 whitespace-nowrap">
                        {s.latency_ms !== null && s.latency_ms !== undefined
                          ? `${Math.round(s.latency_ms)} ms`
                          : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
