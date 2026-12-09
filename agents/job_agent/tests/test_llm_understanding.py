"""The LLM reads what the learner asks; the portal supplies every job.

The model is faked here: these tests pin what the server does with its
answers (filters, validation, fallbacks), not the model's wording.
"""
import json
from unittest.mock import MagicMock, patch

import pytest
from flask import Flask, jsonify, request

from job_agent.chat_service import chat_with_job_agent

READINESS = {"overall": 58.5, "band": "Developing", "areas": [
    {"area": "Coding", "status": "assessed", "score": 72, "strengths": ["SQL"], "gaps": ["DSA"]},
    {"area": "Interview", "status": "assessed", "score": 45, "strengths": [], "gaps": ["system design"]},
    {"area": "Projects", "status": "not_started", "score": None},
]}


def profile(completed=True, titles=("Python Full Stack Developer",)):
    return {"full_name": "Arun", "skills": ["Python", "Django", "SQL"], "preferred_titles": list(titles),
            "preferred_locations": ["Chennai"], "preferred_work_mode": "office", "experience_years": 0,
            "experience_provided": True, "profile_completed": int(completed),
            "onboarding_step": "completed" if completed else "skills"}


def job(job_id, title, city="Chennai"):
    return {"id": job_id, "title": title, "company": f"Co{job_id}", "location": city, "work_mode": "onsite",
            "skills": '["Python", "SQL"]', "description": f"{title} role.", "experience_min": 0,
            "experience_max": 2, "external_id": f"x:{job_id}", "source_type": "adzuna",
            "apply_url": f"https://example.org/apply/{job_id}"}


ROWS = [job(1, "Python Full Stack Developer"), job(2, "Data Scientist"), job(3, "Junior Data Science Associate", "Coimbatore"),
        job(4, "Data Analytics Intern"), job(5, "Data Analyst", "Bengaluru"), job(6, "Java Developer")]


def model_reply(payload, status=200):
    response = MagicMock(ok=status == 200, status_code=status)
    response.json.return_value = {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(payload)}}]}
    return response


def intent(kind="job_search", roles=(), label="", locations=(), mode=None):
    return {"intent": kind, "roles": list(roles), "role_label": label, "locations": list(locations), "work_mode": mode}


def chat(message, saved, replies, history=None, readiness=READINESS, key="test-key", monkeypatch=None):
    """Run one chat turn with the model answering `replies` in order."""
    db, cursor = MagicMock(), MagicMock()
    db.cursor.return_value = cursor
    cursor.fetchall.return_value = [dict(row) for row in ROWS]
    cursor.fetchone.return_value = None
    headers = {"X-Digidara-Learner-Target-Role": "python full stack developer"}
    if readiness:
        headers["X-Digidara-Learner-Readiness"] = json.dumps(readiness)
    sent = []

    def fake_post(url, headers=None, json=None, timeout=None):
        sent.append(json)
        return replies.pop(0) if replies else model_reply(intent("other"))

    with (Flask(__name__).test_request_context(headers=headers),
          patch.dict("os.environ", {"OPENAI_API_KEY": key}),
          patch("job_agent.chat_service.get_db", return_value=db),
          patch("job_agent.chat_service._get_user_profile_and_missing", return_value=(saved, [])),
          patch("job_agent.chat_service._apply_profile_updates", side_effect=lambda d, c, u, p, upd: (p, [])) as update,
          patch("job_agent.live_search.fetch_live", return_value={"provider": None}),
          patch("requests.post", side_effect=fake_post)):
        result = chat_with_job_agent("user-a", message, history)
    executed = " ".join(str(call.args[0]) for call in cursor.execute.call_args_list)
    result["_writes"] = [call.args[4] for call in update.call_args_list]
    result["_sent"] = sent
    result["_saved_role_sql"] = "preferred_titles=%s" in executed
    return result


def ids(result):
    return [item["id"] for item in result["matched_jobs"]]


def test_other_fields_than_the_saved_role_show_only_those_jobs():
    # Saved role Python Full Stack; asked for data analytics and data science.
    result = chat("I need data analytics and data science jobs", profile(), [model_reply(intent(
        roles=["Data Analytics", "Data Analyst", "Data Science", "Data Scientist"], label="Data Analytics, Data Science"))])
    assert set(ids(result)) == {2, 3, 4, 5}
    assert result["search_context"]["titles"] == ["Data Analytics", "Data Analyst", "Data Science", "Data Scientist"]
    assert result["_writes"] == [] and not result["_saved_role_sql"]
    # The saved role is sent to the model as data only, never as an instruction to search it.
    assert "Python Full Stack Developer" in result["_sent"][0]["messages"][0]["content"]


def test_a_place_the_model_read_is_spelled_the_portal_way_and_followups_keep_the_role():
    first = chat("data science velai Bangalore la iruka?", profile(), [model_reply(intent(
        roles=["Data Science", "Data Scientist"], label="Data Science", locations=["Bangalore"]))])
    assert first["search_context"]["locations"] == ["Bengaluru"]
    history = [{"role": "assistant", "content": first["reply"], "search_context": first["search_context"]}]
    second = chat("what about Coimbatore?", profile(), [model_reply(intent(
        roles=["Data Science", "Data Scientist"], label="Data Science", locations=["Coimbatore"]))], history)
    assert ids(second) == [3]
    sent_context = second["_sent"][0]["messages"][0]["content"]
    assert '"previous_search"' in sent_context and "Bengaluru" in sent_context


def test_remote_from_the_model_is_a_work_mode_not_a_city():
    rows_before = list(ROWS)
    ROWS.append(job(7, "React Developer", "Remote"))
    ROWS[-1]["work_mode"] = "remote"
    try:
        result = chat("remote react openings", profile(), [model_reply(intent(roles=["React Developer"], locations=["remote"]))])
    finally:
        ROWS[:] = rows_before
    assert ids(result) == [7]
    assert result["search_context"]["work_mode"] == "remote"
    assert result["search_context"]["locations"] == ["Remote"]


def test_roles_from_the_model_are_cleaned():
    from job_agent.understanding import clean_roles

    assert clean_roles(["Developer", " Data  Analyst ", "data analyst", "https://x.io", "SQL <b>", "Python"]) == [
        "Data Analyst", "Python"]
    assert clean_roles("Data Analyst") == []
    assert len(clean_roles([f"Role {i}" for i in range(20)])) == 8


def test_when_the_model_fails_the_rule_based_search_still_answers():
    result = chat("data analyst jobs in chennai", profile(), [model_reply({}, status=500)])
    assert ids(result) == [4] or all("Analy" in item["title"] for item in result["matched_jobs"])
    assert result["search_context"]["locations"] == ["Chennai"]


def test_without_a_model_key_no_model_is_called():
    result = chat("data analyst jobs in chennai", profile(), [], key="")
    assert result["_sent"] == []
    assert result["search_context"]["titles"] == ["Data Analyst"]


def test_role_suggestion_uses_readiness_drops_invented_roles_and_shows_apply_links():
    suggestion = {"roles": [
        {"role": "Data Analyst", "reason": "Coding 72 with SQL fits analyst work."},
        {"role": "Astronaut", "reason": "Not a portal role."},
        {"role": "Python Full Stack Developer", "reason": "Your saved role; Interview 45 needs work."}],
        "best_role": "Data Analyst", "best_reason": "Your data skills are strongest; practise interviews next."}
    result = chat("which job is suit for my role or performance", profile(),
                  [model_reply(intent("role_suggestion")), model_reply(suggestion)])
    reply = result["reply"]
    assert "58.5/100" in reply and "Coding 72" in reply and "not tried yet: Projects" in reply
    assert "Astronaut" not in reply
    assert "My pick for you: Data Analyst" in reply
    assert ids(result) == [5] and "https://example.org/apply/5" in reply
    assert result["search_context"]["titles"] == ["Data Analyst"]
    assert result["_writes"] == [] and not result["_saved_role_sql"]
    # The model saw the readiness score and only real portal titles.
    sent = result["_sent"][1]["messages"][0]["content"]
    assert '"overall": 58.5' in sent and "Junior Data Science Associate" in sent


def test_a_suggested_pick_without_jobs_falls_to_the_next_suggested_role():
    suggestion = {"roles": [{"role": "Data Analyst", "reason": "a"}, {"role": "Java Developer", "reason": "b"}],
                  "best_role": "Data Analyst", "best_reason": "c"}
    with patch("job_agent.chat_service.keep_degree_eligible",
               side_effect=lambda jobs, degree: [j for j in jobs if j["title"] != "Data Analyst"]):
        result = chat("which role suits me best?", profile(), [model_reply(intent("role_suggestion")), model_reply(suggestion)])
    assert "My pick for you: Java Developer" in result["reply"]
    assert ids(result) == [6]


def test_role_suggestion_without_a_model_or_a_readiness_score_still_answers():
    result = chat("which job is suit for my role", profile(), [], readiness=None, key="")
    assert "readiness score isn't available yet" in result["reply"]
    assert "My pick for you:" in result["reply"]
    assert result["matched_jobs"]


@pytest.mark.parametrize("message", [
    "change my target role to data scientist",
    "update my role to java developer",
    "my target role is data scientist",
])
def test_a_saved_role_is_never_changed_from_chat(message):
    result = chat(message, profile(), [])
    assert "Your target role stays **Python Full Stack Developer**" in result["reply"]
    assert result["updated_profile"]["preferred_titles"] == ["Python Full Stack Developer"]
    assert not result["_saved_role_sql"]


def test_roles_can_still_be_given_while_the_profile_is_being_set_up():
    from job_agent.chat_service import _role_locked

    assert _role_locked(profile())
    assert not _role_locked(profile(completed=False))
    assert not _role_locked(profile(titles=()))


def test_the_invoke_bridge_forwards_target_role_and_readiness():
    from job_agent import invoke as invoke_module
    from job_agent.app import create_app

    app = create_app(testing=True)
    app.add_url_rule("/test/echo-headers", "echo_headers", methods=["POST"], view_func=lambda: jsonify({
        "role": request.headers.get("X-Digidara-Learner-Target-Role"),
        "readiness": request.headers.get("X-Digidara-Learner-Readiness"),
    }))
    with patch.dict(invoke_module.ACTION_ROUTE_MAP, {"echo": ("POST", "/test/echo-headers")}):
        response = app.test_client().post("/api/invoke", headers={"X-Digidara-User-Id": "learner"}, json={
            "action": "echo", "payload": {},
            "learner": {"target_role": "python full stack developer", "readiness": READINESS},
        })
    body = response.get_json()
    assert body["role"] == "python full stack developer"
    assert json.loads(body["readiness"])["overall"] == 58.5
