import type {
  DatasetDetail,
  DatasetSummary,
  ImprovementTip,
  MetricName,
  RagConfig,
  RunSampleResult,
  RunSummary,
  TestConnectionResponse,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      } else if (Array.isArray(data?.detail)) {
        detail = data.detail.map((d: { msg?: string }) => d.msg || JSON.stringify(d)).join('; ');
      }
    } catch {
      const text = await res.text();
      if (text) detail = text;
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getConfig: () => request<RagConfig>('/api/config'),

  updateConfig: (config: RagConfig) =>
    request<RagConfig>('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    }),

  uploadConfigPdf: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<RagConfig>('/api/config/upload-pdf', {
      method: 'POST',
      body: form,
    });
  },

  testConnection: (question: string, config?: RagConfig) =>
    request<TestConnectionResponse>('/api/config/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, config }),
    }),

  listDatasets: () => request<DatasetSummary[]>('/api/datasets'),

  createDataset: (name: string, description = '') =>
    request<DatasetDetail>('/api/datasets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    }),

  uploadDataset: (file: File, name: string, description = '') => {
    const form = new FormData();
    form.append('file', file);
    form.append('name', name);
    form.append('description', description);
    return request<DatasetDetail>('/api/datasets/upload', {
      method: 'POST',
      body: form,
    });
  },

  getDataset: (id: number) => request<DatasetDetail>(`/api/datasets/${id}`),

  deleteDataset: (id: number) =>
    request<{ status: string }>(`/api/datasets/${id}`, { method: 'DELETE' }),

  addSample: (datasetId: number, question: string, reference: string | null) =>
    request(`/api/datasets/${datasetId}/samples`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, reference }),
    }),

  updateSample: (datasetId: number, sampleId: number, question: string, reference: string | null) =>
    request(`/api/datasets/${datasetId}/samples/${sampleId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, reference }),
    }),

  deleteSample: (datasetId: number, sampleId: number) =>
    request<{ status: string }>(`/api/datasets/${datasetId}/samples/${sampleId}`, {
      method: 'DELETE',
    }),

  listRuns: () => request<RunSummary[]>('/api/runs'),

  createRun: (datasetId: number, metrics: MetricName[]) =>
    request<RunSummary>('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset_id: datasetId, metrics }),
    }),

  getRun: (runId: number) => request<RunSummary>(`/api/runs/${runId}`),

  getRunResults: (runId: number) => request<RunSampleResult[]>(`/api/runs/${runId}/results`),

  getRunTips: (runId: number) => request<ImprovementTip[]>(`/api/runs/${runId}/tips`),
};
