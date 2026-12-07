import base64
import json

from app import db
from app.models import GdSession, GdTurn, User
from app.services import gd_report, groq_gd


def _register_second_user(client):
    res = client.post(
        "/api/auth/register",
        json={"name": "Other User", "email": "other-gd@example.com", "password": "Password123!"},
    )
    assert res.status_code == 201
    payload = res.get_json()
    token = payload.get("access_token") or payload.get("token")
    if not token:
        login = client.post("/api/auth/login", json={"email": "other-gd@example.com", "password": "Password123!"})
        login_payload = login.get_json()
        token = login_payload.get("access_token") or login_payload.get("token")
    return {"Authorization": f"Bearer {token}"}


def _mock_gd_llm(monkeypatch):
    monkeypatch.setattr(
        groq_gd,
        "generate_gd_topics",
        lambda difficulty="medium", count=3, include_predefined=True: groq_gd.get_predefined_gd_topics(difficulty),
    )
    monkeypatch.setattr(
        groq_gd,
        "generate_gd_agent1_turn",
        lambda **kwargs: f"Arjun R{kwargs.get('round_number')}: Strong benefits of {kwargs.get('topic_title')}.",
    )
    monkeypatch.setattr(
        groq_gd,
        "generate_gd_agent2_turn",
        lambda **kwargs: f"Meera R{kwargs.get('round_number')}: Counterpoint on {kwargs.get('topic_title')}.",
    )
    monkeypatch.setattr(
        gd_report,
        "_chat",
        lambda *a, **k: json.dumps({
            "scores": {
                "grammar": 82,
                "vocabulary": 80,
                "fluency": 78,
                "clarity": 84,
                "relevance": 86,
                "logical_thinking": 85,
                "confidence": 81,
                "overall": 82,
            },
            "summary_feedback": "Balanced participation with clear reasoning.",
            "strengths": ["Clear examples"],
            "weaknesses": ["Expand counterarguments"],
            "common_mistakes": [],
            "recommendation": "Practice hard topics next.",
        }),
    )


def test_gd_topics_and_invalid_difficulty(client, auth_headers, monkeypatch):
    _mock_gd_llm(monkeypatch)
    res = client.get("/api/gd/topics?difficulty=medium", headers=auth_headers)
    assert res.status_code == 200
    data = res.get_json()
    assert data["difficulty"] == "medium"
    assert len(data["topics"]) >= 3

    bad = client.get("/api/gd/topics?difficulty=expert", headers=auth_headers)
    assert bad.status_code == 400
    assert bad.get_json()["error_code"] == "INVALID_DIFFICULTY"


def test_gd_start_sequence_and_stale_session_marked_incomplete(client, auth_headers, monkeypatch):
    _mock_gd_llm(monkeypatch)
    r1 = client.post(
        "/api/gd/start",
        json={"difficulty": "medium", "topic_title": "AI Tools in Education", "total_rounds": 3},
        headers=auth_headers,
    )
    assert r1.status_code == 201
    p1 = r1.get_json()
    assert p1["current_round"] == 1
    assert p1["total_rounds"] == 3
    assert [t["speaker"] for t in p1["turns"]] == ["agent_1", "agent_2"]
    assert [t["sequence_order"] for t in p1["turns"]] == [1, 2]

    # Starting a second GD session must preserve the first as incomplete (never delete it)
    r2 = client.post(
        "/api/gd/start",
        json={"difficulty": "easy", "topic_title": "Teamwork vs Individual Work", "total_rounds": 3},
        headers=auth_headers,
    )
    assert r2.status_code == 201
    s1 = db.session.get(GdSession, p1["session_id"])
    assert s1 is not None
    assert s1.status == "incomplete"
    assert len(s1.turns) == 2


def test_gd_round_progression_duplicate_replay_and_final_evaluation(client, auth_headers, monkeypatch):
    _mock_gd_llm(monkeypatch)
    start = client.post(
        "/api/gd/start",
        json={"difficulty": "medium", "topic_title": "Skills vs Degrees", "total_rounds": 3},
        headers=auth_headers,
    ).get_json()
    sid = start["session_id"]

    # Submission ID > 64 chars rejected
    too_long = client.post(
        "/api/gd/respond",
        json={"session_id": sid, "answer": "Skills matter.", "submission_id": "x" * 65},
        headers=auth_headers,
    )
    assert too_long.status_code == 400
    assert too_long.get_json()["error_code"] == "INVALID_SUBMISSION_ID"

    # Round 1 human submission -> advances to Round 2 with Arjun + Meera
    res1 = client.post(
        "/api/gd/respond",
        json={"session_id": sid, "answer": "Practical skills show real ability.", "submission_id": "sub-r1"},
        headers=auth_headers,
    )
    assert res1.status_code == 200
    d1 = res1.get_json()
    assert d1["done"] is False
    assert d1["current_round"] == 2
    assert [t["speaker"] for t in d1["new_turns"]] == ["human", "agent_1", "agent_2"]

    # Duplicate submission replay returns identical payload without creating duplicate turns
    dup = client.post(
        "/api/gd/respond",
        json={"session_id": sid, "answer": "Practical skills show real ability.", "submission_id": "sub-r1"},
        headers=auth_headers,
    )
    assert dup.status_code == 200
    assert dup.get_json() == d1
    assert GdTurn.query.filter_by(session_id=sid, speaker="human").count() == 1

    # Round 2 -> advances to Round 3
    res2 = client.post(
        "/api/gd/respond",
        json={"session_id": sid, "answer": "Degrees still provide foundational theory.", "submission_id": "sub-r2"},
        headers=auth_headers,
    )
    assert res2.status_code == 200
    assert res2.get_json()["current_round"] == 3

    # Round 3 -> finalizes and evaluates
    res3 = client.post(
        "/api/gd/respond",
        json={"session_id": sid, "answer": "A balanced combination works best.", "submission_id": "sub-r3"},
        headers=auth_headers,
    )
    assert res3.status_code == 200
    d3 = res3.get_json()
    assert d3["done"] is True
    assert d3["status"] == "completed"
    assert d3["summary"]["human_turns_count"] == 3
    assert d3["summary"]["scores_100"]["overall"] == 82


def test_gd_user_ownership_isolation(client, auth_headers, monkeypatch):
    _mock_gd_llm(monkeypatch)
    sid = client.post("/api/gd/start", json={"difficulty": "easy"}, headers=auth_headers).get_json()["session_id"]
    other_headers = _register_second_user(client)

    assert client.get(f"/api/gd/session/{sid}", headers=other_headers).status_code == 404
    assert client.post("/api/gd/respond", json={"session_id": sid, "answer": "Hi"}, headers=other_headers).status_code == 404
    assert client.post("/api/gd/end", json={"session_id": sid}, headers=other_headers).status_code == 404
    assert client.get(f"/api/gd/report/{sid}/pdf", headers=other_headers).status_code == 404


def test_gd_early_termination_and_zero_human_turn_incomplete(client, auth_headers, monkeypatch):
    _mock_gd_llm(monkeypatch)
    # Case 1: 0 human turns -> incomplete, no scores
    s_empty = client.post("/api/gd/start", json={"difficulty": "easy"}, headers=auth_headers).get_json()["session_id"]
    end_empty = client.post("/api/gd/end", json={"session_id": s_empty}, headers=auth_headers).get_json()
    assert end_empty["status"] == "incomplete"
    assert end_empty["summary"]["human_turns_count"] == 0
    assert end_empty["summary"]["overall_score"] is None
    assert end_empty["summary"]["scores_100"] is None

    # Case 2: 1 human turn -> early_ended with evaluation
    s_partial = client.post("/api/gd/start", json={"difficulty": "medium"}, headers=auth_headers).get_json()["session_id"]
    client.post("/api/gd/respond", json={"session_id": s_partial, "answer": "I agree with Arjun."}, headers=auth_headers)
    end_partial = client.post("/api/gd/end", json={"session_id": s_partial}, headers=auth_headers).get_json()
    assert end_partial["status"] == "early_ended"
    assert end_partial["summary"]["human_turns_count"] == 1
    assert end_partial["summary"]["scores_100"]["overall"] == 82


def test_gd_pdf_history_and_gateway_dispatch(client, auth_headers, monkeypatch):
    _mock_gd_llm(monkeypatch)
    # Bridge identity via Strategy F gateway
    bridge = client.post(
        "/api/invoke",
        headers={"X-DigiDARA-User-Id": "gd-user-1"},
        json={"action": "bridge_identity", "payload": {"name": "GD Tester", "email": "gd-gateway@example.com"}},
    )
    assert bridge.status_code == 200
    token = bridge.get_json()["authToken"]

    start = client.post(
        "/api/invoke",
        json={"action": "gd_start", "payload": {"authToken": token, "difficulty": "medium", "total_rounds": 2}},
    )
    assert start.status_code == 201
    sid = start.get_json()["session_id"]

    client.post(
        "/api/invoke",
        json={"action": "gd_respond", "payload": {"authToken": token, "session_id": sid, "answer": "Round 1 view.", "submission_id": "gw-1"}},
    )
    client.post(
        "/api/invoke",
        json={"action": "gd_respond", "payload": {"authToken": token, "session_id": sid, "answer": "Round 2 view.", "submission_id": "gw-2"}},
    )

    # Binary PDF via direct route
    pdf_bin = client.get(f"/api/gd/report/{sid}/pdf", headers={"Authorization": f"Bearer {token}"})
    assert pdf_bin.status_code == 200
    assert pdf_bin.data.startswith(b"%PDF")

    # Base64 PDF via Strategy F gateway
    pdf_gw = client.post(
        "/api/invoke",
        json={"action": "gd_report_pdf", "payload": {"authToken": token, "session_id": sid, "format": "json"}},
    )
    assert pdf_gw.status_code == 200
    decoded = base64.b64decode(pdf_gw.get_json()["pdf_base64"])
    assert decoded.startswith(b"%PDF")

    # History integration (type=gd, type=all, and history_gd_detail)
    hist_gd = client.post(
        "/api/invoke",
        json={"action": "history_list", "payload": {"authToken": token, "type": "gd"}},
    )
    assert hist_gd.status_code == 200
    items = hist_gd.get_json()["items"]
    assert len(items) == 1
    assert items[0]["type"] == "gd"
    assert items[0]["id"] == sid

    hist_detail = client.post(
        "/api/invoke",
        json={"action": "history_gd_detail", "payload": {"authToken": token, "session_id": sid}},
    )
    assert hist_detail.status_code == 200
    assert hist_detail.get_json()["data"]["session"]["id"] == sid


def test_gd_llm_error_fallback_still_completes_safely(client, auth_headers, monkeypatch):
    monkeypatch.setattr(groq_gd, "_chat", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("LLM down")))
    monkeypatch.setattr(gd_report, "_chat", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("LLM down")))

    start = client.post("/api/gd/start", json={"difficulty": "medium", "total_rounds": 2}, headers=auth_headers)
    assert start.status_code == 201
    sid = start.get_json()["session_id"]

    client.post("/api/gd/respond", json={"session_id": sid, "answer": "My first point."}, headers=auth_headers)
    fin = client.post("/api/gd/respond", json={"session_id": sid, "answer": "My final point."}, headers=auth_headers)
    assert fin.status_code == 200
    data = fin.get_json()
    assert data["done"] is True
    assert data["summary"]["evaluation_available"] is False
    assert data["summary"]["scores_100"] is None

    pdf = client.get(f"/api/gd/report/{sid}/pdf", headers=auth_headers)
    assert pdf.status_code == 200
    assert pdf.data.startswith(b"%PDF")
