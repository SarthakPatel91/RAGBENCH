import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, Play, XCircle } from 'lucide-react';
import { api } from '../api';
import type { DatasetSummary, MetricName, RunSummary } from '../types';

const ALL_METRICS: { id: MetricName; label: string; note: string }[] = [
  { id: 'faithfulness', label: 'Faithfulness', note: 'Answer grounded in retrieved contexts' },
  { id: 'answer_relevancy', label: 'Answer Relevancy', note: 'Answer addresses the question' },
  {
    id: 'context_precision',
    label: 'Context Precision',
    note: 'Relevant chunks ranked high (needs reference)',
  },
  {
    id: 'context_recall',
    label: 'Context Recall',
    note: 'Reference info covered in contexts (needs reference)',
  },
];

interface RunPageProps {
  activeRun: RunSummary | null;
  onRunStarted: (run: RunSummary) => void;
  onOpenResults: (runId: number) => void;
}

export function RunPage({ activeRun, onRunStarted, onOpenResults }: RunPageProps) {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | ''>('');
  const [selectedMetrics, setSelectedMetrics] = useState<MetricName[]>([
    'faithfulness',
    'answer_relevancy',
    'context_precision',
    'context_recall',
  ]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listDatasets()
      .then((list) => {
        setDatasets(list);
        if (list.length > 0) setSelectedDatasetId(list[0].id);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const toggleMetric = (m: MetricName) => {
    setSelectedMetrics((prev) =>
      prev.includes(m) ? prev.filter((item) => item !== m) : [...prev, m],
    );
  };

  const handleStartRun = async () => {
    if (!selectedDatasetId || selectedMetrics.length === 0) return;
    setStarting(true);
    setError(null);
    try {
      const run = await api.createRun(Number(selectedDatasetId), selectedMetrics);
      onRunStarted(run);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start evaluation run.');
    } finally {
      setStarting(false);
    }
  };

  const progressPct =
    activeRun && activeRun.total_samples > 0
      ? Math.round((activeRun.completed_samples / activeRun.total_samples) * 100)
      : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Run Evaluation</h1>
          <p className="text-sm text-slate-400 mt-1">
            Select a dataset and RAGAS metrics. Each question is sent to your configured RAG API
            and scored with Gemini.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Dataset</label>
          {loading ? (
            <div className="text-sm text-slate-400 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading datasets...
            </div>
          ) : datasets.length === 0 ? (
            <p className="text-sm text-amber-300">
              No datasets available. Go to Datasets to upload or create one first.
            </p>
          ) : (
            <select
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} ({ds.sample_count} questions)
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400 mb-2">Metrics</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ALL_METRICS.map((m) => {
              const checked = selectedMetrics.includes(m.id);
              return (
                <label
                  key={m.id}
                  className={`flex items-start gap-3 rounded-lg border p-3.5 cursor-pointer transition-colors ${
                    checked
                      ? 'border-sky-500/40 bg-sky-500/10'
                      : 'border-slate-800 bg-slate-900/50 hover:bg-slate-800/40'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMetric(m.id)}
                    className="mt-1 accent-sky-500"
                  />
                  <div>
                    <div className="text-sm font-medium text-slate-100">{m.label}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{m.note}</div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={
              starting ||
              !selectedDatasetId ||
              selectedMetrics.length === 0 ||
              activeRun?.status === 'running' ||
              activeRun?.status === 'pending'
            }
            onClick={handleStartRun}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-5 py-2.5 text-sm font-medium text-slate-950 transition-colors cursor-pointer"
          >
            {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>Run Evaluation</span>
          </button>
        </div>
      </div>

      {activeRun && (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Run #{activeRun.id} · {activeRun.dataset_name}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {activeRun.completed_samples} / {activeRun.total_samples} samples processed
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium uppercase ${
                activeRun.status === 'completed'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : activeRun.status === 'failed'
                    ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
              }`}
            >
              {(activeRun.status === 'pending' || activeRun.status === 'running') && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              {activeRun.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
              {activeRun.status === 'failed' && <XCircle className="w-3.5 h-3.5" />}
              <span>{activeRun.status}</span>
            </span>
          </div>

          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                activeRun.status === 'failed' ? 'bg-rose-500' : 'bg-sky-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {activeRun.error_message && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {activeRun.error_message}
            </div>
          )}

          {activeRun.status === 'completed' && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => onOpenResults(activeRun.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 px-4 py-2 text-sm font-medium text-white cursor-pointer"
              >
                <span>View Results</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
