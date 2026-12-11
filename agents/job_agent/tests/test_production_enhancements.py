import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from job_agent.app import create_app
from job_agent.skills import (
    extract_skills_from_text,
    extract_text_from_resume_file,
    parse_resume_for_profile,
)
from job_agent.chat_service import chat_with_job_agent


class ProductionEnhancementsTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(testing=True)
        self.client = self.app.test_client()
        self.headers = {
            "X-Digidara-User-Id": "test_learner_123",
            "X-Digidara-Is-Admin": "false",
        }

    def test_location_filtering_in_feed(self):
        with patch("job_agent.routes.get_db") as mock_db:
            db = MagicMock()
            cursor = MagicMock()
            db.cursor.return_value = cursor

            # Mock user profile
            cursor.fetchone.return_value = {
                "user_id": "test_learner_123",
                "full_name": "Test Learner",
                "skills": '["Python", "FastAPI"]',
                "preferred_titles": '["Software Engineer"]',
                "preferred_locations": '["Coimbatore"]',
                "preferred_work_mode": "remote",
                "experience_years": 0.0,
                "plan_tier": "free",
            }

            # Mock matching jobs in Coimbatore
            cursor.fetchall.return_value = [
                {
                    "id": 1,
                    # Keep the role aligned so this test isolates the location
                    # filter; unrelated roles are now intentionally excluded.
                    "title": "Junior Software Engineer",
                    "company": "Tech Solutions",
                    "location": "Coimbatore, Tamil Nadu",
                    "location_district": "Coimbatore",
                    "location_region": "Kongu",
                    "work_mode": "onsite",
                    "employment_type": "Full Time",
                    "skills": '["Python", "SQL"]',
                    "apply_url": "https://example.com/apply",
                    "status": "active",
                    "published_at": "2026-09-24 10:00:00",
                }
            ]
            mock_db.return_value = db

            # Query with location=Coimbatore
            resp = self.client.get(
                "/api/jobs/me/feed?location=Coimbatore",
                headers=self.headers,
            )
            self.assertEqual(resp.status_code, 200)
            data = resp.get_json()
            self.assertIn("jobs", data)
            self.assertEqual(len(data["jobs"]), 1)
            self.assertEqual(data["jobs"][0]["location_district"], "Coimbatore")

            # Location aliases are enforced by the shared post-query matcher.
            executed_jobs_query = cursor.execute.call_args_list[1][0][0]
            self.assertNotIn("j.location like", executed_jobs_query.lower())
            self.assertEqual(data["offset"], 0)
            self.assertFalse(data["has_more"])

    def test_saved_role_and_city_do_not_hide_feed_jobs(self):
        with patch("job_agent.routes.get_db") as mock_db:
            db = MagicMock()
            cursor = MagicMock()
            db.cursor.return_value = cursor
            cursor.fetchone.return_value = {
                "user_id": "test_learner_123", "skills": '["SQL"]',
                "preferred_titles": '["Data Analyst"]', "preferred_locations": '["Coimbatore"]',
                "preferred_work_mode": "office", "experience_years": 0.0, "plan_tier": "free",
            }
            cursor.fetchall.return_value = [
                {"id": 1, "title": "Python Developer", "company": "A", "location": "Chennai",
                 "work_mode": "", "skills": '["Python"]', "apply_url": "https://example.com/1",
                 "status": "active", "published_at": "2026-09-24 10:00:00"},
                {"id": 2, "title": "Data Analyst", "company": "B", "location": "Coimbatore",
                 "work_mode": "onsite", "skills": '["SQL"]', "apply_url": "https://example.com/2",
                 "status": "active", "published_at": "2026-09-24 10:00:00"},
            ]
            mock_db.return_value = db
            everything = self.client.get("/api/jobs/me/feed", headers=self.headers).get_json()
            asked_city = self.client.get("/api/jobs/me/feed?location=Chennai", headers=self.headers).get_json()
        # Nothing asked: every job, the saved role ranked first.
        self.assertEqual([job["id"] for job in everything["jobs"]], [2, 1])
        # A city the learner asks for still filters.
        self.assertEqual([job["id"] for job in asked_city["jobs"]], [1])

    def _feed_with_many_jobs(self, plan_tier, job_count, query_string):
        with patch("job_agent.routes.get_db") as mock_db:
            db = MagicMock()
            cursor = MagicMock()
            db.cursor.return_value = cursor
            cursor.fetchone.return_value = {
                "user_id": "test_learner_123",
                "skills": '["Python"]',
                "preferred_titles": '[]',
                "preferred_locations": '[]',
                "experience_years": 0.0,
                "plan_tier": plan_tier,
            }
            cursor.fetchall.return_value = [
                {
                    "id": job_id,
                    "title": f"Python Developer {job_id}",
                    "company": "Tech Solutions",
                    "location": "Chennai, Tamil Nadu",
                    "work_mode": "onsite",
                    "skills": '["Python"]',
                    "apply_url": "https://example.com/apply",
                    "status": "active",
                    "published_at": "2026-09-24 10:00:00",
                }
                for job_id in range(1, job_count + 1)
            ]
            mock_db.return_value = db
            with patch("job_agent.usage.check_and_record_feed_usage") as mock_usage:
                resp = self.client.get(f"/api/jobs/me/feed?{query_string}", headers=self.headers)
                mock_usage.assert_not_called()
            return resp

    def test_free_plan_feed_shows_every_job_without_daily_limit_or_tokens(self):
        # Well past the old free daily limit of 20 jobs: no 402, no top-up
        # prompt, no tokens charged, every page served.
        first = self._feed_with_many_jobs("free", 60, "limit=50&offset=0")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.headers.get("X-Tokens-Used"), "0")
        data = first.get_json()
        self.assertEqual(data["total"], 60)
        self.assertEqual(data["returned"], 50)
        self.assertTrue(data["has_more"])
        self.assertNotIn("daily_usage", data)
        self.assertNotIn("error", data)

        second = self._feed_with_many_jobs("free", 60, "limit=50&offset=50")
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.get_json()["returned"], 10)
        self.assertFalse(second.get_json()["has_more"])

    def test_free_and_pro_feed_return_the_same_jobs(self):
        free = self._feed_with_many_jobs("free", 30, "limit=50").get_json()
        pro = self._feed_with_many_jobs("pro", 30, "limit=50").get_json()
        self.assertEqual([job["id"] for job in free["jobs"]], [job["id"] for job in pro["jobs"]])
        self.assertEqual(free["total"], pro["total"])
        self.assertEqual(free["plan_tier"], "free")

    def test_application_status_update_lifecycle(self):
        with patch("job_agent.routes.get_db") as mock_db:
            db = MagicMock()
            cursor = MagicMock()
            db.cursor.return_value = cursor
            cursor.fetchone.return_value = {"id": 42, "status": "active"}
            mock_db.return_value = db

            # 1. Update status to 'screening'
            resp = self.client.put(
                "/api/jobs/me/applications/42/status",
                headers=self.headers,
                json={"status": "screening"},
            )
            self.assertEqual(resp.status_code, 200)
            data = resp.get_json()
            self.assertEqual(data["application_status"], "screening")

            # 2. Update status to 'interview'
            resp = self.client.put(
                "/api/jobs/me/applications/42/status",
                headers=self.headers,
                json={"status": "interview"},
            )
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.get_json()["application_status"], "interview")

            # 3. Reject invalid status
            resp = self.client.put(
                "/api/jobs/me/applications/42/status",
                headers=self.headers,
                json={"status": "invalid_status_xyz"},
            )
            self.assertEqual(resp.status_code, 400)
            self.assertIn("Invalid application status", resp.get_json()["error"])

    def test_invoke_gateway_update_application_status(self):
        with patch("job_agent.routes.get_db") as mock_db:
            db = MagicMock()
            cursor = MagicMock()
            db.cursor.return_value = cursor
            cursor.fetchone.return_value = {"id": 101, "status": "active"}
            mock_db.return_value = db

            resp = self.client.post(
                "/api/invoke",
                headers=self.headers,
                json={
                    "action": "update_application_status",
                    "payload": {"job_id": 101, "status": "offer"},
                },
            )
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.get_json()["application_status"], "offer")

    def test_resume_text_and_skills_parsing(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            sample_txt = Path(temp_dir) / "sample_resume.txt"
            sample_txt.write_text(
                "John Doe\nSummary: Software Engineer with 2 years of experience in Python, React, Docker, and PostgreSQL.",
                encoding="utf-8",
            )

            parsed = parse_resume_for_profile(sample_txt)
            self.assertIn("Python", parsed["skills"])
            self.assertIn("React", parsed["skills"])
            self.assertIn("Docker", parsed["skills"])
            self.assertIn("PostgreSQL", parsed["skills"])
            self.assertEqual(parsed["experience_years"], 2.0)

    def test_openai_api_chat_call_and_fallback(self):
        with patch("job_agent.chat_service.get_db") as mock_db, \
             patch("requests.post") as mock_post, \
             patch("job_agent.chat_service.OPENAI_API_KEY", "fake-openai-key"):
            db = MagicMock()
            cursor = MagicMock()
            db.cursor.return_value = cursor
            cursor.fetchone.return_value = {
                "user_id": "test_learner_123",
                "full_name": "Test Learner",
                "skills": '["Python"]',
                "preferred_titles": '["Developer"]',
                "preferred_locations": '["Chennai"]',
                "preferred_work_mode": "remote",
                "experience_years": 0.0,
                "resume_original_name": "",
                "profile_completed": 1,
                "plan_tier": "starter",
            }
            cursor.fetchall.return_value = []
            mock_db.return_value = db

            mock_post.return_value.status_code = 200
            mock_post.return_value.json.return_value = {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps({
                                "reply": "Here are entry-level Python roles in Chennai.",
                                "show_jobs": True,
                                "profile_updates": {"skills_to_add": ["FastAPI"]},
                                "suggested_actions": [],
                            })
                        }
                    }
                ]
            }

            res = chat_with_job_agent(
                user_id="test_learner_123",
                # A job search with zero retrieved rows now intentionally
                # bypasses the LLM so it cannot invent vacancies. Use a
                # non-retrieval career question to retain OpenAI-path coverage.
                message="How can I improve my resume?",
            )
            self.assertIsNotNone(res)
            self.assertIn("Python roles", res["reply"])
            mock_post.assert_called_once()
            args, kwargs = mock_post.call_args
            self.assertEqual(args[0], "https://api.openai.com/v1/chat/completions")
            self.assertIn("Bearer fake-openai-key", kwargs["headers"]["Authorization"])


if __name__ == "__main__":
    unittest.main()
