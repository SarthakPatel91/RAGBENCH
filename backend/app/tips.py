from pydantic import BaseModel


class ImprovementTip(BaseModel):
    metric: str
    metric_label: str
    average_score: float
    severity: str  # "high" (< 0.5) or "medium" (< 0.7)
    hypothesis: str
    suggestions: list[str]


_METRIC_RULES: dict[str, dict] = {
    "context_precision": {
        "label": "Context Precision",
        "hypothesis": (
            "Low Context Precision suggests the retriever may be returning irrelevant or noisy chunks "
            "or ranking less relevant chunks ahead of useful ones."
        ),
        "suggestions": [
            "Lower top-K (for example, from 10 to 3-5) so fewer noisy chunks are included.",
            "Add a reranking step (such as a cross-encoder reranker) to push the most relevant chunks to the top.",
            "Apply metadata filtering or a minimum similarity threshold before generation.",
        ],
    },
    "context_recall": {
        "label": "Context Recall",
        "hypothesis": (
            "Low Context Recall suggests the retriever may be missing key information present in the "
            "reference answer."
        ),
        "suggestions": [
            "Increase top-K so more potentially relevant chunks are retrieved.",
            "Adjust chunk size and overlap so key facts are not split across chunk boundaries.",
            "Try query rewriting or hybrid search (keyword + vector) to catch exact terms and entities.",
        ],
    },
    "faithfulness": {
        "label": "Faithfulness",
        "hypothesis": (
            "Low Faithfulness suggests the generator may be introducing claims that are not grounded "
            "in the retrieved contexts."
        ),
        "suggestions": [
            "Use a stricter grounding prompt instructing the model to rely only on the provided context.",
            "Lower the generation temperature (e.g., to 0.0-0.2) to reduce unsupported extrapolation.",
            "Require inline citations or refusal when the context does not contain the answer.",
        ],
    },
    "answer_relevancy": {
        "label": "Answer Relevancy",
        "hypothesis": (
            "Low Answer Relevancy suggests the generated answer may be off-topic, incomplete, or "
            "overly tangential to the question."
        ),
        "suggestions": [
            "Refine the answer-generation prompt to focus directly on the user's question.",
            "Add query rewriting or decomposition for multi-part or ambiguous questions.",
            "Verify that retrieved chunks actually match the user's intent rather than tangential keywords.",
        ],
    },
}


def generate_tips(averages: dict[str, float | None], threshold: float = 0.7) -> list[ImprovementTip]:
    """Generate rule-based improvement hypotheses for metrics below threshold."""
    tips: list[ImprovementTip] = []
    for metric_key, rule in _METRIC_RULES.items():
        score = averages.get(metric_key)
        if score is None or score >= threshold:
            continue
        severity = "high" if score < 0.5 else "medium"
        tips.append(
            ImprovementTip(
                metric=metric_key,
                metric_label=rule["label"],
                average_score=round(score, 4),
                severity=severity,
                hypothesis=rule["hypothesis"],
                suggestions=rule["suggestions"],
            )
        )
    return tips
