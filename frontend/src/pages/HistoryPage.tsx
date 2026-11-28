import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import type { RunSummary } from '../types';

interface HistoryPageProps {
  onOpenResults: (runId: number) => void;
}

export function HistoryPage({ onOpenResults }: HistoryPageProps) {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listRuns()
      .then(setRuns)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const trendData = useMemo(() => {
    return [...runs]
      .filter((r) => r.status === 'completed')
      .reverse()
      .map((r) => ({
        label: `#${r.id}`,
        faithfulness: r.avg_faithfulness,
        answer_relevancy: r.avg_answer_relevancy,
        context_precision: r.avg_context_precision,
        context_recall: r.avg_context_recall,
      }));
  }, [runs]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Loading run history...</span>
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

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
        <h2 className="text-sm font-semibold text-slate-200 mb-4">Metric Trends Across Runs</h2>
        {trendData.length === 0 ? (
          <p className="text-sm text-slate-500 py-10 text-center">
            Complete at least one evaluation run to see metric trends.
          </p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 10, right: 20, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                <YAxis domain={[0, 1]} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    color: '#f1f5f9',
                  }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="faithfulness"
                  name="Faithfulness"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="answer_relevancy"
                  name="Answer Relevancy"
                  stroke="#34d399"
                  strokeWidth={2}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="context_precision"
                  name="Context Precision"
                  stroke="#a78bfa"
                  strokeWidth={2}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="context_recall"
                  name="Context Recall"
                  stroke="#fbbf24"
                  strokeWidth={2}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
        <h2 className="text-sm font-semibold text-slate-200 mb-4">Past Evaluation Runs</h2>
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400 uppercase">
              <tr>
                <th className="px-3 py-3">Run</th>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Dataset</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Faithfulness</th>
                <th className="px-3 py-3">Relevancy</th>
                <th className="px-3 py-3">Precision</th>
                <th className="px-3 py-3">Recall</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    No runs recorded yet.
                  </td>
                </tr>
              ) : (
                runs.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-900/40">
                    <td className="px-3 py-3 font-medium text-slate-200">#{r.id}</td>
                    <td className="px-3 py-3 text-slate-400">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-3 text-slate-200">{r.dataset_name}</td>
                    <td className="px-3 py-3 uppercase text-slate-300">{r.status}</td>
                    <td className="px-3 py-3">
                      {r.avg_faithfulness !== null && r.avg_faithfulness !== undefined
                        ? r.avg_faithfulness.toFixed(2)
                        : '—'}
                    </td>
                    <td className="px-3 py-3">
                      {r.avg_answer_relevancy !== null && r.avg_answer_relevancy !== undefined
                        ? r.avg_answer_relevancy.toFixed(2)
                        : '—'}
                    </td>
                    <td className="px-3 py-3">
                      {r.avg_context_precision !== null && r.avg_context_precision !== undefined
                        ? r.avg_context_precision.toFixed(2)
                        : '—'}
                    </td>
                    <td className="px-3 py-3">
                      {r.avg_context_recall !== null && r.avg_context_recall !== undefined
                        ? r.avg_context_recall.toFixed(2)
                        : '—'}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenResults(r.id)}
                        className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        <span>View</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
