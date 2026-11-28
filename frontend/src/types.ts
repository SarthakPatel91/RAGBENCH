export type HttpMethod = 'POST' | 'GET';
export type AuthType = 'none' | 'bearer' | 'api_key';
export type RequestMode = 'json' | 'multipart';
export type ResponseType = 'json' | 'text';
export type MetricName =
  | 'faithfulness'
  | 'answer_relevancy'
  | 'context_precision'
  | 'context_recall';

export interface RagConfig {
  endpoint_url: string;
  http_method: HttpMethod;
  headers: Record<string, string>;
  auth_type: AuthType;
  auth_token: string;
  api_key_header: string;
  body_template: string;
  answer_path: string;
  contexts_path: string;
  timeout_seconds: number;
  request_mode: RequestMode;
  pdf_field_name: string;
  question_field_name: string;
  pdf_file_path?: string;
  pdf_filename?: string;
  response_type: ResponseType;
  updated_at?: string;
}

export interface TestConnectionResponse {
  success: boolean;
  status_code: number | null;
  latency_ms: number;
  raw_response: unknown;
  extracted_answer: string | null;
  extracted_contexts: string[] | null;
  error: string | null;
}

export interface DatasetSummary {
  id: number;
  name: string;
  description: string;
  sample_count: number;
  created_at: string;
  updated_at: string;
}

export interface DatasetSample {
  id: number;
  dataset_id: number;
  question: string;
  reference: string | null;
  created_at: string;
}

export interface DatasetDetail extends DatasetSummary {
  samples: DatasetSample[];
}

export type RunStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface RunSummary {
  id: number;
  dataset_id: number;
  dataset_name: string;
  status: RunStatus;
  metrics: MetricName[];
  total_samples: number;
  completed_samples: number;
  avg_faithfulness: number | null;
  avg_answer_relevancy: number | null;
  avg_context_precision: number | null;
  avg_context_recall: number | null;
  avg_latency_ms: number | null;
  error_count: number;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface RunSampleResult {
  id: number;
  run_id: number;
  sample_id: number | null;
  question: string;
  reference: string | null;
  answer: string | null;
  contexts: string[];
  faithfulness: number | null;
  faithfulness_note: string | null;
  answer_relevancy: number | null;
  answer_relevancy_note: string | null;
  context_precision: number | null;
  context_precision_note: string | null;
  context_recall: number | null;
  context_recall_note: string | null;
  latency_ms: number | null;
  error: string | null;
}

export interface ImprovementTip {
  metric: string;
  metric_label: string;
  average_score: number;
  severity: 'high' | 'medium';
  hypothesis: string;
  suggestions: string[];
}
