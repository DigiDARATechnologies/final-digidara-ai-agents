"""Jobs added by hand on the admin page are saved like fetched ones and labelled as SkillDARA's."""
from __future__ import annotations

import unittest
from unittest.mock import MagicMock, patch

from flask import Flask

from job_agent.trust import evaluate_job_trust

ADMIN = {"X-Digidara-User-Id": "admin", "X-Digidara-Is-Admin": "true"}


class ManualJobTests(unittest.TestCase):
    def _post(self, body, mock_get_db):
        from job_agent.routes import admin_jobs

        cursor = MagicMock()
        cursor.lastrowid = 7
        mock_get_db.return_value.cursor.return_value = cursor
        # The apply link's host is looked up for real in production; not here.
        with patch("job_agent.routes._validate_public_url"),                 Flask(__name__).test_request_context("/api/jobs/admin/jobs", method="POST", json=body, headers=ADMIN):
            response = admin_jobs()
        return response, cursor

    @patch("job_agent.routes.get_db")
    def test_a_manual_job_is_saved_active_with_the_details_a_fetched_job_has(self, mock_get_db):
        response, cursor = self._post({
            "title": "Junior Data Analyst", "company": "Acme Analytics", "apply_url": "https://acme.example.com/careers/42",
            "location": "Chennai, Tamil Nadu", "work_mode": "Hybrid", "employment_type": "Full-time",
            "description": "SQL and Excel reporting.", "skills": "sql, excel",
            "salary_text": "₹3-4 LPA", "experience_min": "0", "experience_max": "1", "expires_at": "2099-12-31",
        }, mock_get_db)
        self.assertEqual(response[1], 201)
        sql, values = cursor.execute.call_args[0]
        self.assertIn("location_district", sql)
        self.assertIn("'active'", sql)
        self.assertTrue(values[0].startswith("manual-"))
        self.assertEqual(values[1:3], ("Junior Data Analyst", "Acme Analytics"))
        self.assertEqual(values[4], "hybrid")
        self.assertEqual(values[11:14], (0.0, 1.0, "₹3-4 LPA"))
        self.assertEqual(str(values[19])[:10], "2099-12-31")
        self.assertTrue(mock_get_db.return_value.commit.called)

    @patch("job_agent.routes.get_db")
    def test_bad_manual_jobs_are_refused(self, mock_get_db):
        base = {"title": "Analyst", "company": "Acme", "apply_url": "https://acme.example.com/jobs/1"}
        for extra in ({"apply_url": ""}, {"experience_min": "abc"}, {"experience_min": "5", "experience_max": "2"},
                      {"expires_at": "2001-01-01"}, {"expires_at": "next week"}):
            response, cursor = self._post({**base, **extra}, mock_get_db)
            self.assertEqual(response[1], 400, extra)
            cursor.execute.assert_not_called()

    def test_a_manual_job_is_labelled_as_added_by_skilldara(self):
        trust = evaluate_job_trust({"external_id": "manual-20261202", "title": "Analyst", "company": "Acme",
                                    "apply_url": "https://acme.example.com/jobs/1", "description": "Role"})
        self.assertEqual(trust["source_label"], "Added by SkillDARA")


if __name__ == "__main__":
    unittest.main()
