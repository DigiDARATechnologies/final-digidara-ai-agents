"""Admin statistics on which students applied to which jobs."""
from unittest.mock import MagicMock, patch

from job_agent.app import create_app

ADMIN = {"X-Digidara-User-Id": "admin", "X-Digidara-Is-Admin": "true"}


def invoke(action, payload, headers=ADMIN, summary=None, population=None, rows=None):
    cursor = MagicMock()
    cursor.fetchone.side_effect = [summary or {"applications": 9, "students_applied": 3, "jobs_applied_to": 5,
                                               "apply_clicks": 14, "students_clicked": 4, "clicked_not_marked": 6},
                                   population or {"students": 12, "profiles_completed": 10}]
    cursor.fetchall.return_value = rows if rows is not None else []
    db = MagicMock()
    db.cursor.return_value = cursor
    with patch("job_agent.routes.get_db", return_value=db):
        response = create_app(testing=True).test_client().post(
            "/api/invoke", json={"action": action, "payload": payload}, headers=headers)
    return response, cursor


def test_stats_are_admin_only():
    response, _ = invoke("admin_application_stats", {}, headers={"X-Digidara-User-Id": "student"})
    assert response.status_code == 401


def test_stats_summarise_applications_in_the_window():
    response, cursor = invoke("admin_application_stats", {"days": 7},
                              rows=[{"user_id": "u1", "full_name": "Asha", "applications": 4}])
    body = response.get_json()
    assert response.status_code == 200
    assert body["summary"] == {"applications": 9, "students_applied": 3, "jobs_applied_to": 5, "apply_clicks": 14,
                               "students_clicked": 4, "clicked_not_marked": 6, "students": 12,
                               "profiles_completed": 10, "percent_of_students_applied": 25.0, "days": 7}
    for key in ("by_status", "daily", "top_jobs", "by_company", "by_category", "by_location", "by_source", "students"):
        assert key in body
    assert body["students"][0]["full_name"] == "Asha"
    windowed = [call for call in cursor.execute.call_args_list if "INTERVAL %s DAY" in call.args[0]]
    # Every window placeholder gets the number of days, and no other value.
    assert windowed and all(call.args[0].count("%s") == len(call.args[1]) and set(call.args[1]) == {7}
                            for call in windowed)


def test_the_window_is_clamped_and_defaults_to_30_days():
    _, cursor = invoke("admin_application_stats", {"days": 5000})
    assert set(cursor.execute.call_args_list[0].args[1]) == {365}
    _, cursor = invoke("admin_application_stats", {"days": "soon"})
    assert set(cursor.execute.call_args_list[0].args[1]) == {30}


def test_no_students_yet_is_zero_percent_not_an_error():
    response, _ = invoke("admin_application_stats", {}, summary={"applications": 0, "students_applied": 0,
                                                              "jobs_applied_to": 0}, population={"students": 0})
    assert response.get_json()["summary"]["percent_of_students_applied"] == 0.0


def test_one_students_applications():
    cursor = MagicMock()
    cursor.fetchall.return_value = [{"id": 5, "title": "Data Analyst", "application_status": "applied"}]
    db = MagicMock()
    db.cursor.return_value = cursor
    with patch("job_agent.routes.get_db", return_value=db):
        response = create_app(testing=True).test_client().post(
            "/api/invoke", json={"action": "admin_user_applications", "payload": {"user_id": "u1"}}, headers=ADMIN)
    assert response.get_json() == {"user_id": "u1", "applications": [
        {"id": 5, "title": "Data Analyst", "application_status": "applied"}]}
    assert cursor.execute.call_args.args[1] == ("u1",)


def click(payload, found=({"id": 5},)):
    cursor = MagicMock()
    cursor.fetchone.side_effect = list(found)
    db = MagicMock()
    db.cursor.return_value = cursor
    with patch("job_agent.routes.get_db", return_value=db):
        response = create_app(testing=True).test_client().post(
            "/api/invoke", json={"action": "apply_click", "payload": payload}, headers={"X-Digidara-User-Id": "u1"})
    return response, cursor, db


def test_an_apply_click_is_counted_without_marking_the_job_applied():
    response, cursor, db = click({"job_id": 5})
    assert response.status_code == 200 and response.get_json()["job_id"] == 5
    upsert = cursor.execute.call_args_list[-1].args
    assert "apply_clicks=apply_clicks+1" in upsert[0] and "application_status" not in upsert[0]
    assert upsert[1] == ("u1", 5)
    db.commit.assert_called_once()


def test_a_chat_link_is_matched_to_its_job_by_url():
    response, cursor, _ = click({"apply_url": "https://example.org/apply/5"})
    assert response.status_code == 200
    lookup = cursor.execute.call_args_list[0].args
    assert "WHERE apply_url=%s" in lookup[0] and lookup[1] == ("https://example.org/apply/5",)


def test_a_link_to_no_portal_job_is_not_recorded():
    response, cursor, db = click({"apply_url": "https://elsewhere.example/x"}, found=(None,))
    assert response.status_code == 404
    db.commit.assert_not_called()
    response, _, _ = click({"apply_url": "javascript:alert(1)"}, found=())
    assert response.status_code == 404
