import asyncio
import math
from dataclasses import dataclass, field
from typing import Any

from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
from ragas import EvaluationDataset, RunConfig, SingleTurnSample, evaluate
from ragas.embeddings import LangchainEmbeddingsWrapper
from ragas.llms import LangchainLLMWrapper
from ragas.metrics import (
    AnswerRelevancy,
    Faithfulness,
    LLMContextPrecisionWithReference,
    LLMContextRecall,
)

from app.config import get_settings

REFERENCE_MISSING_NOTE = "N/A – reference missing"
CONTEXTS_MISSING_NOTE = "N/A – contexts missing"


@dataclass
class SampleEvalOutput:
    scores: dict[str, float | None] = field(default_factory=dict)
    notes: dict[str, str | None] = field(default_factory=dict)


def build_ragas_models() -> tuple[LangchainLLMWrapper, LangchainEmbeddingsWrapper]:
    settings = get_settings()
    if not settings.gemini_api_key or settings.gemini_api_key == "your-gemini-api-key-here":
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Add your key to rag-tester/.env and restart."
        )

    llm = ChatGoogleGenerativeAI(
        model=settings.gemini_llm_model,
        google_api_key=settings.gemini_api_key,
        temperature=0.0,
    )
    embeddings = GoogleGenerativeAIEmbeddings(
        model=settings.gemini_embedding_model,
        google_api_key=settings.gemini_api_key,
    )
    return LangchainLLMWrapper(llm), LangchainEmbeddingsWrapper(embeddings)


def _clean_score(val: Any) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(max(0.0, min(1.0, f)), 4)


def _run_ragas_sync(
    sample: SingleTurnSample,
    active_metrics: list[Any],
) -> dict[str, float | None]:
    dataset = EvaluationDataset(samples=[sample])
    run_cfg = RunConfig(timeout=120, max_retries=4, max_wait=30, max_workers=4)
    result = evaluate(
        dataset=dataset,
        metrics=active_metrics,
        run_config=run_cfg,
        show_progress=False,
    )
    df = result.to_pandas()
    row = df.iloc[0].to_dict()
    return {k: _clean_score(v) for k, v in row.items()}


async def evaluate_sample(
    question: str,
    answer: str,
    contexts: list[str],
    reference: str | None,
    selected_metrics: list[str],
    ragas_llm: LangchainLLMWrapper,
    ragas_embeddings: LangchainEmbeddingsWrapper,
    eval_runner=_run_ragas_sync,
) -> SampleEvalOutput:
    scores: dict[str, float | None] = {}
    notes: dict[str, str | None] = {}
    has_reference = bool(reference and reference.strip())
    has_contexts = bool(contexts)

    active_metrics: list[Any] = []
    metric_col_map: list[tuple[str, list[str]]] = []

    if "faithfulness" in selected_metrics:
        if has_contexts:
            active_metrics.append(Faithfulness(llm=ragas_llm))
            metric_col_map.append(("faithfulness", ["faithfulness"]))
        else:
            scores["faithfulness"] = None
            notes["faithfulness"] = CONTEXTS_MISSING_NOTE

    if "answer_relevancy" in selected_metrics:
        active_metrics.append(
            AnswerRelevancy(llm=ragas_llm, embeddings=ragas_embeddings, strictness=1)
        )
        metric_col_map.append(("answer_relevancy", ["answer_relevancy", "response_relevancy"]))

    if "context_precision" in selected_metrics:
        if not has_reference:
            scores["context_precision"] = None
            notes["context_precision"] = REFERENCE_MISSING_NOTE
        elif not has_contexts:
            scores["context_precision"] = None
            notes["context_precision"] = CONTEXTS_MISSING_NOTE
        else:
            active_metrics.append(LLMContextPrecisionWithReference(llm=ragas_llm))
            metric_col_map.append(
                ("context_precision", ["llm_context_precision_with_reference", "context_precision"])
            )

    if "context_recall" in selected_metrics:
        if not has_reference:
            scores["context_recall"] = None
            notes["context_recall"] = REFERENCE_MISSING_NOTE
        elif not has_contexts:
            scores["context_recall"] = None
            notes["context_recall"] = CONTEXTS_MISSING_NOTE
        else:
            active_metrics.append(LLMContextRecall(llm=ragas_llm))
            metric_col_map.append(("context_recall", ["context_recall"]))

    if not active_metrics:
        return SampleEvalOutput(scores=scores, notes=notes)

    sample = SingleTurnSample(
        user_input=question,
        response=answer,
        retrieved_contexts=contexts,
        reference=reference.strip() if has_reference and reference else None,
    )

    raw_row = await asyncio.to_thread(eval_runner, sample, active_metrics)
    for metric_key, candidate_cols in metric_col_map:
        val = None
        for col in candidate_cols:
            if col in raw_row:
                val = raw_row[col]
                break
        scores[metric_key] = val
        if val is None:
            notes[metric_key] = "Evaluation returned NaN"

    return SampleEvalOutput(scores=scores, notes=notes)
