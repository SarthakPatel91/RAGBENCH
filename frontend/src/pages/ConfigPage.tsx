import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Loader2,
  Play,
  Plus,
  Save,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthType,
  HttpMethod,
  RagConfig,
  RequestMode,
  ResponseType,
  TestConnectionResponse,
} from '../types';

interface HeaderRow {
  key: string;
  value: string;
}

export function ConfigPage() {
  const [config, setConfig] = useState<RagConfig | null>(null);
  const [headerRows, setHeaderRows] = useState<HeaderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testQuestion, setTestQuestion] = useState('What is RAGAS?');
  const [testResult, setTestResult] = useState<TestConnectionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        setConfig(cfg);
        const rows = Object.entries(cfg.headers || {}).map(([key, value]) => ({ key, value }));
        setHeaderRows(rows);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const buildPayload = (): RagConfig | null => {
    if (!config) return null;
    const headers: Record<string, string> = {};
    for (const row of headerRows) {
      const k = row.key.trim();
      if (k) headers[k] = row.value;
    }
    return { ...config, headers };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildPayload();
    if (!payload) return;
    setSaving(true);
    setError(null);
    setSaveMessage(null);
    try {
      const updated = await api.updateConfig(payload);
      setConfig(updated);
      setSaveMessage('Configuration saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const payload = buildPayload();
    if (!payload) return;
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await api.testConnection(testQuestion.trim() || 'What is RAGAS?', payload);
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPdf(true);
    setError(null);
    setSaveMessage(null);
    try {
      const updated = await api.uploadConfigPdf(file);
      setConfig((prev) =>
        prev
          ? {
              ...prev,
              pdf_file_path: updated.pdf_file_path,
              pdf_filename: updated.pdf_filename,
            }
          : updated,
      );
      setSaveMessage(`Uploaded PDF: ${updated.pdf_filename}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload PDF.');
    } finally {
      setUploadingPdf(false);
      e.target.value = '';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>Loading configuration...</span>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-300">
        {error || 'Failed to load configuration.'}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-5"
      >
        <div>
          <h1 className="text-lg font-semibold text-slate-100">RAG Connection Configuration</h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure your HTTP RAG endpoint and JSON paths for extracting the answer and contexts.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}
        {saveMessage && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            {saveMessage}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-1">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Method</label>
            <select
              value={config.http_method}
              onChange={(e) => setConfig({ ...config, http_method: e.target.value as HttpMethod })}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="POST">POST</option>
              <option value="GET">GET</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Endpoint URL</label>
            <input
              type="url"
              required
              value={config.endpoint_url}
              onChange={(e) => setConfig({ ...config, endpoint_url: e.target.value })}
              placeholder="http://localhost:8080/query"
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Auth Type</label>
            <select
              value={config.auth_type}
              onChange={(e) => setConfig({ ...config, auth_type: e.target.value as AuthType })}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="none">None</option>
              <option value="bearer">Bearer Token</option>
              <option value="api_key">API Key Header</option>
            </select>
          </div>
          {config.auth_type === 'api_key' && (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                API Key Header
              </label>
              <input
                type="text"
                value={config.api_key_header}
                onChange={(e) => setConfig({ ...config, api_key_header: e.target.value })}
                placeholder="X-API-Key"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}
          {config.auth_type !== 'none' && (
            <div className={config.auth_type === 'bearer' ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                {config.auth_type === 'bearer' ? 'Bearer Token' : 'API Key'}
              </label>
              <input
                type="password"
                value={config.auth_token}
                onChange={(e) => setConfig({ ...config, auth_token: e.target.value })}
                placeholder="Enter token or key"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-400">Optional Headers</label>
            <button
              type="button"
              onClick={() => setHeaderRows([...headerRows, { key: '', value: '' }])}
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Header
            </button>
          </div>
          {headerRows.length === 0 ? (
            <p className="text-xs text-slate-500">No custom headers configured.</p>
          ) : (
            <div className="space-y-2">
              {headerRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={row.key}
                    onChange={(e) => {
                      const next = [...headerRows];
                      next[idx] = { ...next[idx], key: e.target.value };
                      setHeaderRows(next);
                    }}
                    placeholder="Header Name"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={row.value}
                    onChange={(e) => {
                      const next = [...headerRows];
                      next[idx] = { ...next[idx], value: e.target.value };
                      setHeaderRows(next);
                    }}
                    placeholder="Value"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setHeaderRows(headerRows.filter((_, i) => i !== idx))}
                    className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {config.http_method === 'POST' && (
          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Request Format
                </label>
                <select
                  value={config.request_mode}
                  onChange={(e) =>
                    setConfig({ ...config, request_mode: e.target.value as RequestMode })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="json">JSON Body</option>
                  <option value="multipart">Multipart Form + PDF Upload</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Response Format
                </label>
                <select
                  value={config.response_type}
                  onChange={(e) =>
                    setConfig({ ...config, response_type: e.target.value as ResponseType })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  <option value="json">JSON (extract via paths)</option>
                  <option value="text">Plain Text (entire body is answer)</option>
                </select>
              </div>
            </div>

            {config.request_mode === 'json' ? (
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Request Body Template (use <code className="text-sky-300">{'{{question}}'}</code>)
                </label>
                <textarea
                  rows={4}
                  value={config.body_template}
                  onChange={(e) => setConfig({ ...config, body_template: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    PDF File (sent with every question)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-100 cursor-pointer">
                      {uploadingPdf ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{config.pdf_filename ? 'Replace PDF' : 'Upload PDF'}</span>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        onChange={handlePdfUpload}
                        className="hidden"
                      />
                    </label>
                    {config.pdf_filename ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                        <FileText className="w-3.5 h-3.5" />
                        {config.pdf_filename}
                      </span>
                    ) : (
                      <span className="text-xs text-amber-300">No PDF uploaded yet</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">
                      PDF Form Field Name
                    </label>
                    <input
                      type="text"
                      value={config.pdf_field_name}
                      onChange={(e) => setConfig({ ...config, pdf_field_name: e.target.value })}
                      placeholder="pdf"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">
                      Question Form Field Name
                    </label>
                    <input
                      type="text"
                      value={config.question_field_name}
                      onChange={(e) =>
                        setConfig({ ...config, question_field_name: e.target.value })
                      }
                      placeholder="question"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {config.response_type === 'json' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Answer JSON Path
                </label>
                <input
                  type="text"
                  required
                  value={config.answer_path}
                  onChange={(e) => setConfig({ ...config, answer_path: e.target.value })}
                  placeholder="answer or data.response"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Contexts JSON Path
                </label>
                <input
                  type="text"
                  required
                  value={config.contexts_path}
                  onChange={(e) => setConfig({ ...config, contexts_path: e.target.value })}
                  placeholder="contexts or sources[*].text"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Timeout (seconds)
            </label>
            <input
              type="number"
              min={1}
              max={300}
              step={1}
              value={config.timeout_seconds}
              onChange={(e) =>
                setConfig({ ...config, timeout_seconds: Number(e.target.value) || 30 })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-4 py-2 text-sm font-medium text-slate-950 transition-colors cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save Configuration</span>
          </button>
        </div>
      </form>

      <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Test Connection</h2>
          <p className="text-sm text-slate-400 mt-1">
            Send a sample question to verify your endpoint, JSON paths, and response parsing.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Sample Question</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={testQuestion}
              onChange={(e) => setTestQuestion(e.target.value)}
              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition-colors cursor-pointer"
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              <span>Test</span>
            </button>
          </div>
        </div>

        {testResult && (
          <div className="space-y-4 pt-2">
            <div
              className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm ${
                testResult.success
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {testResult.success ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <XCircle className="w-4 h-4" />
                )}
                <span>{testResult.success ? 'Connection Succeeded' : 'Connection Failed'}</span>
              </div>
              <span className="text-xs opacity-80">
                {testResult.status_code ? `HTTP ${testResult.status_code} · ` : ''}
                {testResult.latency_ms} ms
              </span>
            </div>

            {testResult.error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">
                {testResult.error}
              </div>
            )}

            {testResult.extracted_answer !== null && (
              <div>
                <h3 className="text-xs font-medium text-slate-400 mb-1">Extracted Answer</h3>
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-sm text-slate-200">
                  {testResult.extracted_answer}
                </div>
              </div>
            )}

            {testResult.extracted_contexts && (
              <div>
                <h3 className="text-xs font-medium text-slate-400 mb-1">
                  Extracted Contexts ({testResult.extracted_contexts.length})
                </h3>
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {testResult.extracted_contexts.map((ctx, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-xs text-slate-300"
                    >
                      <span className="text-slate-500 mr-1.5">[{i + 1}]</span>
                      {ctx}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {testResult.raw_response !== null && testResult.raw_response !== undefined && (
              <div>
                <h3 className="text-xs font-medium text-slate-400 mb-1">Raw Response</h3>
                <pre className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300 overflow-x-auto max-h-56">
                  {typeof testResult.raw_response === 'string'
                    ? testResult.raw_response
                    : JSON.stringify(testResult.raw_response, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
