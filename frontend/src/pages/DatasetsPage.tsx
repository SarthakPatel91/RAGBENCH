import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  Edit2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { DatasetDetail, DatasetSummary } from '../types';

export function DatasetsPage() {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [selected, setSelected] = useState<DatasetDetail | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create / Upload state
  const [newName, setNewName] = useState('');
  const [uploadName, setUploadName] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add sample state
  const [newQuestion, setNewQuestion] = useState('');
  const [newReference, setNewReference] = useState('');

  // Edit sample state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editQuestion, setEditQuestion] = useState('');
  const [editReference, setEditReference] = useState('');

  const loadDatasets = async (selectId?: number) => {
    setLoadingList(true);
    try {
      const list = await api.listDatasets();
      setDatasets(list);
      const targetId = selectId ?? selected?.id ?? list[0]?.id;
      if (targetId) {
        await loadDetail(targetId);
      } else {
        setSelected(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load datasets.');
    } finally {
      setLoadingList(false);
    }
  };

  const loadDetail = async (id: number) => {
    setLoadingDetail(true);
    setError(null);
    try {
      const detail = await api.getDataset(id);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dataset.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    loadDatasets();
  }, []);

  const handleCreateEmpty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createDataset(newName.trim());
      setNewName('');
      await loadDatasets(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create dataset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setError('Please select a CSV or JSON file to upload.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.uploadDataset(uploadFile, uploadName.trim());
      setUploadFile(null);
      setUploadName('');
      const fileInput = document.getElementById('dataset-file-input') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';
      await loadDatasets(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDataset = async (id: number) => {
    setError(null);
    try {
      await api.deleteDataset(id);
      if (selected?.id === id) setSelected(null);
      await loadDatasets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete dataset.');
    }
  };

  const handleAddSample = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!newQuestion.trim()) {
      setError('Question cannot be empty.');
      return;
    }
    setError(null);
    try {
      await api.addSample(selected.id, newQuestion.trim(), newReference.trim() || null);
      setNewQuestion('');
      setNewReference('');
      await loadDatasets(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add question.');
    }
  };

  const handleSaveEdit = async (sampleId: number) => {
    if (!selected) return;
    if (!editQuestion.trim()) {
      setError('Question cannot be empty.');
      return;
    }
    setError(null);
    try {
      await api.updateSample(selected.id, sampleId, editQuestion.trim(), editReference.trim() || null);
      setEditingId(null);
      await loadDatasets(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update question.');
    }
  };

  const handleDeleteSample = async (sampleId: number) => {
    if (!selected) return;
    setError(null);
    try {
      await api.deleteSample(selected.id, sampleId);
      await loadDatasets(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete question.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 space-y-5">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Upload CSV or JSON</h2>
          <form onSubmit={handleUpload} className="space-y-3">
            <input
              type="text"
              value={uploadName}
              onChange={(e) => setUploadName(e.target.value)}
              placeholder="Dataset name (optional)"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <input
              id="dataset-file-input"
              type="file"
              accept=".csv,.json"
              onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-xs file:font-medium file:text-slate-200 hover:file:bg-slate-700 cursor-pointer"
            />
            <p className="text-xs text-slate-500">
              Columns: <code className="text-slate-300">question</code> (required),{' '}
              <code className="text-slate-300">reference</code> (optional).
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-4 py-2 text-sm font-medium text-slate-950 transition-colors cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>Upload Dataset</span>
            </button>
          </form>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-100">Saved Datasets</h2>
          <form onSubmit={handleCreateEmpty} className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New empty dataset..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || !newName.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 px-3 py-1.5 text-sm text-slate-200 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          {loadingList ? (
            <div className="py-6 flex justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : datasets.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No datasets saved yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-80 overflow-y-auto">
              {datasets.map((ds) => {
                const active = selected?.id === ds.id;
                return (
                  <div
                    key={ds.id}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm transition-colors ${
                      active
                        ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                        : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadDetail(ds.id)}
                      className="flex-1 text-left flex items-center gap-2 cursor-pointer min-w-0"
                    >
                      <Database className="w-4 h-4 shrink-0 text-slate-400" />
                      <div className="truncate">
                        <div className="font-medium truncate">{ds.name}</div>
                        <div className="text-xs text-slate-400">{ds.sample_count} questions</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDataset(ds.id)}
                      className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                      title="Delete dataset"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        {loadingDetail ? (
          <div className="py-16 flex justify-center text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : !selected ? (
          <div className="py-16 text-center text-slate-500">
            Select, create, or upload a dataset to view and edit questions.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-lg font-semibold text-slate-100">{selected.name}</h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selected.samples.length} questions · Reference answers are optional
                </p>
              </div>
            </div>

            <form onSubmit={handleAddSample} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="Add a question (required)..."
                className="sm:col-span-5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <input
                type="text"
                value={newReference}
                onChange={(e) => setNewReference(e.target.value)}
                placeholder="Reference answer (optional)..."
                className="sm:col-span-5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 px-3 py-2 text-sm font-medium text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add
              </button>
            </form>

            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-900/90 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3 w-12">#</th>
                    <th className="px-4 py-3">Question</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3 w-24 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {selected.samples.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                        No questions in this dataset yet.
                      </td>
                    </tr>
                  ) : (
                    selected.samples.map((s, idx) => {
                      const isEditing = editingId === s.id;
                      return (
                        <tr key={s.id} className="hover:bg-slate-900/40">
                          <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                          <td className="px-4 py-3 text-slate-200">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editQuestion}
                                onChange={(e) => setEditQuestion(e.target.value)}
                                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
                              />
                            ) : (
                              s.question
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-400">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editReference}
                                onChange={(e) => setEditReference(e.target.value)}
                                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
                              />
                            ) : (
                              s.reference || <span className="text-slate-600 italic">None</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleSaveEdit(s.id)}
                                  className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(s.id);
                                    setEditQuestion(s.question);
                                    setEditReference(s.reference || '');
                                  }}
                                  className="p-1 text-slate-400 hover:text-sky-400 cursor-pointer"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSample(s.id)}
                                  className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
