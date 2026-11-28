from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator


class RagConfigBase(BaseModel):
    endpoint_url: str = Field(..., min_length=1)
    http_method: Literal["POST", "GET"] = "POST"
    headers: dict[str, str] = Field(default_factory=dict)
    auth_type: Literal["none", "bearer", "api_key"] = "none"
    auth_token: str = ""
    api_key_header: str = "X-API-Key"
    body_template: str = '{"question": "{{question}}"}'
    answer_path: str = "answer"
    contexts_path: str = "contexts"
    timeout_seconds: float = Field(default=30.0, ge=1.0, le=300.0)
    request_mode: Literal["json", "multipart"] = "json"
    pdf_field_name: str = "pdf"
    question_field_name: str = "question"
    pdf_file_path: str = ""
    pdf_filename: str = ""
    response_type: Literal["json", "text"] = "json"

    @field_validator("endpoint_url")
    @classmethod
    def validate_url(cls, v: str) -> str:
        stripped = v.strip()
        if not (stripped.startswith("http://") or stripped.startswith("https://")):
            raise ValueError("Endpoint URL must start with http:// or https://")
        return stripped


class RagConfigResponse(RagConfigBase):
    updated_at: str


class TestConnectionRequest(BaseModel):
    question: str = Field(default="What is RAGAS?", min_length=1)
    config: RagConfigBase | None = None


class TestConnectionResponse(BaseModel):
    success: bool
    status_code: int | None = None
    latency_ms: float
    raw_response: Any = None
    extracted_answer: str | None = None
    extracted_contexts: list[str] | None = None
    error: str | None = None


class DatasetCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str = ""

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Dataset name cannot be empty.")
        return s


class DatasetSummary(BaseModel):
    id: int
    name: str
    description: str
    sample_count: int
    created_at: str
    updated_at: str


class DatasetSampleCreate(BaseModel):
    question: str = Field(..., min_length=1)
    reference: str | None = None

    @field_validator("question")
    @classmethod
    def strip_question(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Question cannot be empty.")
        return s

    @field_validator("reference")
    @classmethod
    def normalize_reference(cls, v: str | None) -> str | None:
        if v is None:
            return None
        s = v.strip()
        return s if s else None


class DatasetSampleResponse(BaseModel):
    id: int
    dataset_id: int
    question: str
    reference: str | None = None
    created_at: str


class DatasetDetail(DatasetSummary):
    samples: list[DatasetSampleResponse]


MetricName = Literal[
    "faithfulness",
    "answer_relevancy",
    "context_precision",
    "context_recall",
]


class RunCreateRequest(BaseModel):
    dataset_id: int
    metrics: list[MetricName] = Field(
        default_factory=lambda: [
            "faithfulness",
            "answer_relevancy",
            "context_precision",
            "context_recall",
        ],
        min_length=1,
    )


class RunSummary(BaseModel):
    id: int
    dataset_id: int
    dataset_name: str
    status: Literal["pending", "running", "completed", "failed"]
    metrics: list[str]
    total_samples: int
    completed_samples: int
    avg_faithfulness: float | None = None
    avg_answer_relevancy: float | None = None
    avg_context_precision: float | None = None
    avg_context_recall: float | None = None
    avg_latency_ms: float | None = None
    error_count: int = 0
    error_message: str | None = None
    created_at: str
    completed_at: str | None = None


class RunSampleResult(BaseModel):
    id: int
    run_id: int
    sample_id: int | None = None
    question: str
    reference: str | None = None
    answer: str | None = None
    contexts: list[str] = Field(default_factory=list)
    faithfulness: float | None = None
    faithfulness_note: str | None = None
    answer_relevancy: float | None = None
    answer_relevancy_note: str | None = None
    context_precision: float | None = None
    context_precision_note: str | None = None
    context_recall: float | None = None
    context_recall_note: str | None = None
    latency_ms: float | None = None
    error: str | None = None


