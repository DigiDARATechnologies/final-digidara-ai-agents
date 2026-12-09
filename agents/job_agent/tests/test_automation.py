import unittest
import os
import tempfile
import time
from datetime import datetime
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo

from job_agent import automation, worker
from job_agent.app import create_app


class AutomationScheduleTests(unittest.TestCase):
    @patch("job_agent.automation._record_outcome")
    @patch("job_agent.automation.queue_greenhouse_collection")
    @patch("job_agent.automation.queue_prlabs_collection")
    @patch("job_agent.automation.queue_jsearch_collection")
    @patch("job_agent.automation.queue_adzuna_collection")
    @patch("job_agent.automation.prune_expired_jobs")
    @patch("job_agent.automation._claim_today", return_value=True)
    def test_due_schedule_queues_providers_once(
        self, claim, mock_prune, mock_adzuna, mock_jsearch, mock_prlabs, mock_greenhouse, record
    ):
        mock_prune.return_value = {"success": True, "expired_count": 0, "deleted_count": 0}
        mock_adzuna.return_value = {"ready": True, "queued_count": 2}
        mock_jsearch.return_value = {"ready": True, "queued_count": 3}
        mock_prlabs.return_value = {"ready": True, "queued_count": 4}
        mock_greenhouse.return_value = {"ready": True, "queued_count": 17}
        result = automation.queue_due_automation(datetime(2026, 9, 9, 9, 0, tzinfo=ZoneInfo("Asia/Kolkata")))
        self.assertTrue(result["due"])
        mock_adzuna.assert_called_once_with(admin_id=None)
        mock_jsearch.assert_called_once_with(admin_id=None)
        mock_prlabs.assert_called_once_with(admin_id=None)
        mock_greenhouse.assert_called_once_with(admin_id=None)
        record.assert_called_once_with(queued_count=26)
        self.assertEqual(result["greenhouse"]["queued_count"], 17)

    @patch("job_agent.automation._record_outcome")
    @patch("job_agent.automation.queue_greenhouse_collection", side_effect=RuntimeError("db hiccup"))
    @patch("job_agent.automation.queue_prlabs_collection", return_value={"ready": True, "queued_count": 4})
    @patch("job_agent.automation.queue_jsearch_collection", return_value={"ready": True, "queued_count": 3})
    @patch("job_agent.automation.queue_adzuna_collection", return_value={"ready": True, "queued_count": 2})
    @patch("job_agent.automation.prune_expired_jobs", return_value={"success": True})
    @patch("job_agent.automation._claim_today", return_value=True)
    def test_greenhouse_failure_does_not_cancel_other_providers(self, *_mocks):
        record = _mocks[-1]
        result = automation.queue_due_automation(datetime(2026, 9, 9, 9, 0, tzinfo=ZoneInfo("Asia/Kolkata")))
        self.assertTrue(result["due"])
        self.assertFalse(result["greenhouse"]["ready"])
        self.assertIn("db hiccup", result["greenhouse"]["reason"])
        # The other three providers' runs are still counted, and no error is recorded.
        record.assert_called_once_with(queued_count=9)

    @patch("job_agent.automation._record_outcome")
    @patch("job_agent.automation.queue_greenhouse_collection")
    @patch("job_agent.automation.queue_prlabs_collection")
    @patch("job_agent.automation.queue_jsearch_collection")
    @patch("job_agent.automation.queue_adzuna_collection")
    @patch("job_agent.automation.prune_expired_jobs")
    @patch("job_agent.automation._claim_today", return_value=False)
    def test_already_run_today_queues_nothing(self, claim, prune, adzuna, jsearch, prlabs, greenhouse, record):
        result = automation.queue_due_automation(datetime(2026, 9, 9, 10, 0, tzinfo=ZoneInfo("Asia/Kolkata")))
        self.assertFalse(result["due"])
        for mock in (prune, adzuna, jsearch, prlabs, greenhouse, record):
            mock.assert_not_called()

    @patch("job_agent.automation._claim_today")
    def test_before_schedule_does_not_claim_or_queue(self, claim):
        result = automation.queue_due_automation(datetime(2026, 9, 9, 8, 59, tzinfo=ZoneInfo("Asia/Kolkata")))
        self.assertFalse(result["due"])
        self.assertEqual(result["reason"], "not_due")
        claim.assert_not_called()


class AutomationRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = create_app(testing=True).test_client()
        self.headers = {"X-Digidara-User-Id": "admin", "X-Digidara-Is-Admin": "true"}

    @patch("job_agent.routes.get_automation_settings")
    def test_get_automation_is_admin_only(self, get_settings):
        get_settings.return_value = {"enabled": False, "schedule_time": "09:00", "timezone": "Asia/Kolkata"}
        response = self.client.post("/api/invoke", json={"action": "admin_get_automation", "payload": {}}, headers=self.headers)
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.get_json()["automation"]["enabled"])

    @patch("job_agent.routes.set_automation_enabled")
    def test_toggle_automation(self, set_enabled):
        set_enabled.return_value = {"enabled": True, "schedule_time": "09:00", "timezone": "Asia/Kolkata"}
        response = self.client.post("/api/invoke", json={"action": "admin_update_automation", "payload": {"enabled": True}}, headers=self.headers)
        self.assertEqual(response.status_code, 200)
        set_enabled.assert_called_once_with(True)

    @patch("job_agent.routes.get_db")
    def test_saved_jobs_are_available_outside_the_current_feed(self, get_db):
        db = MagicMock()
        cursor = MagicMock()
        db.cursor.return_value = cursor
        cursor.fetchall.return_value = [{
            "id": 7,
            "title": "Junior Developer",
            "company": "Example Co",
            "apply_url": "https://example.test/job/7",
            "status": "active",
        }]
        get_db.return_value = db

        response = self.client.post(
            "/api/invoke",
            json={"action": "get_saved_jobs", "payload": {}},
            headers={"X-Digidara-User-Id": "learner"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["jobs"][0]["id"], 7)


class WorkerHealthTests(unittest.TestCase):
    def test_worker_heartbeat_reports_fresh_then_stale(self):
        with tempfile.TemporaryDirectory() as directory:
            heartbeat = os.path.join(directory, "worker-heartbeat")
            with patch.object(worker, "WORKER_HEARTBEAT_FILE", heartbeat), patch.object(
                worker, "WORKER_HEARTBEAT_STALE_SECONDS", 120
            ):
                worker._touch_heartbeat()
                self.assertTrue(worker._heartbeat_is_fresh())
                stale_time = time.time() - 121
                os.utime(heartbeat, (stale_time, stale_time))
                self.assertFalse(worker._heartbeat_is_fresh())


if __name__ == "__main__":
    unittest.main()
