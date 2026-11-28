import pytest
from app.json_path import JsonPathError, extract_answer, extract_contexts, extract_json_path


def test_simple_keys_and_nested_paths():
    payload = {
        "answer": "Paris is the capital of France.",
        "data": {"response": "Nested answer", "meta": {"score": 0.9}},
    }
    assert extract_answer(payload, "answer") == "Paris is the capital of France."
    assert extract_answer(payload, "data.response") == "Nested answer"
    assert extract_json_path(payload, "$.data.meta.score") == 0.9


def test_array_index_and_wildcard_contexts():
    payload = {
        "choices": [{"message": {"content": "Hello world"}}],
        "sources": [
            {"text": "Chunk one", "score": 0.8},
            {"text": "Chunk two", "score": 0.7},
        ],
    }
    assert extract_answer(payload, "choices[0].message.content") == "Hello world"
    assert extract_contexts(payload, "sources[*].text") == ["Chunk one", "Chunk two"]


def test_direct_list_contexts_and_single_string():
    assert extract_contexts({"contexts": ["A", "B"]}, "contexts") == ["A", "B"]
    assert extract_contexts({"context": "Single chunk"}, "context") == ["Single chunk"]


def test_missing_path_raises_clear_error():
    with pytest.raises(JsonPathError):
        extract_answer({"answer": "ok"}, "data.missing")
    with pytest.raises(JsonPathError):
        extract_contexts({"contexts": []}, "other[*].text")
