"""Professional assessments: only for Professional learners, Expert content
only inside the learner's own running attempt, scores recorded, no tutor."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_standalone_workflow import PROBLEM, FakeJudge, FakeRepository  # noqa: E402
from lms_api.app import create_app  # noqa: E402
from lms_api.evaluation import EvaluationService  # noqa: E402

EXPERT = {**PROBLEM, "id": 9, "difficulty": "Hard", "track": "professional"}
HTML_EXPERT = {**PROBLEM, "id": 11, "difficulty": "Hard", "track": "professional", "question_type": "mcq"}
HARD_PRACTICE = {**PROBLEM, "id": 3, "difficulty": "Hard", "track": "practice"}
MEDIUM_PRACTICE = {**PROBLEM, "id": 4, "difficulty": "Medium", "track": "practice"}
CODE = "a, b = map(int, input().split())\nprint(a + b)"


class AssessmentRepository(FakeRepository):
    def __init__(self):
        super().__init__()
        self.running = None
        self.recorded = []
        self.terminated = []

    def problem_for_evaluation(self, student_id, problem_id):
        del student_id
        return {1: {**PROBLEM, "track": "practice"}, 3: HARD_PRACTICE, 4: MEDIUM_PRACTICE,
                9: EXPERT, 11: HTML_EXPERT}.get(problem_id)

    def start_assessment(self, student_id, technology_slug, minutes):
        self.running = {"id": 5, "status": "in_progress", "minutes": minutes, "technology": technology_slug,
                        "items": [{"position": 2, "problem_id": 9, "kind": "expert"}]}
        return self.running

    def assessment_item_for(self, student_id, problem_id):
        del student_id
        if self.running and problem_id in (9, 11):
            return {"assessment_id": 5, "position": 2 if problem_id == 9 else 3}
        return None

    def submit_mcq_answer(self, student_id, problem_id, selected_key):
        correct = selected_key == "C"
        return {"status": "Accepted" if correct else "Wrong Answer", "score": 100 if correct else 0,
                "isCorrect": correct, "correctKey": "C"}

    def record_mcq_assessment_answer(self, assessment_id, position, score):
        if any(p == position for _, p, _ in self.recorded):
            return False
        self.recorded.append((assessment_id, position, score))
        return True

    def terminate_assessment(self, student_id, assessment_id):
        del student_id
        self.terminated.append(assessment_id)
        return True

    def student_id_by_email(self, email):
        return 7 if email == "student@example.com" else None

    def record_assessment_score(self, assessment_id, position, score):
        self.recorded.append((assessment_id, position, score))

    def get_submission(self, student_id, problem_id, submission_id):
        return {"id": submission_id, "status": "Wrong Answer", "source_code": "", "result_json": []}


class ProfessionalAssessmentTests(unittest.TestCase):
    def setUp(self):
        self.repo = AssessmentRepository()
        self.app = create_app({"TESTING": True, "LMS_API_SHARED_SECRET": "s", "CODING_PRACTICE_ENABLED": True}, self.repo)
        self.app.extensions["evaluation"] = EvaluationService(self.repo, FakeJudge())
        self.client = self.app.test_client()

    # What the gateway adds for a learner whose camera-proctored session is
    # watching assessment 5 (the fake repository's running attempt).
    WATCHED = {"status": "active", "ref": "assessment:5", "warnings": 0, "max_warnings": 2}

    def invoke(self, action, payload, level="professional", difficulty="hard", proctoring=WATCHED):
        body = {"action": action, "payload": {"sessionToken": "valid-session", **payload},
                "learner": {"level": level, "difficulty": difficulty}}
        if proctoring is not None:
            body["proctoring"] = proctoring
        return self.client.post("/api/invoke", json=body, headers={"X-DigiDARA-User-Id": "u1"})

    def test_only_a_professional_learner_can_start(self):
        refused = self.invoke("start_assessment", {"technology_slug": "python"}, level="hard")
        self.assertEqual(refused.status_code, 403)
        started = self.invoke("start_assessment", {"technology_slug": "python"})
        self.assertEqual(started.status_code, 201)
        self.assertEqual(started.json["assessment"]["minutes"], 75)

    def test_every_practice_problem_of_a_language_solved_opens_its_assessment(self):
        self.repo.technology_progress = {d: {"total": 2, "solved": 2} for d in ("Easy", "Medium", "Hard")}
        self.assertEqual(self.invoke("start_assessment", {"technology_slug": "numpy"}, level="medium", difficulty="medium").status_code, 201)
        self.repo.technology_progress = {**self.repo.technology_progress, "Hard": {"total": 2, "solved": 1}}
        self.assertEqual(self.invoke("start_assessment", {"technology_slug": "numpy"}, level="medium", difficulty="medium").status_code, 403)

    def test_expert_content_runs_only_inside_the_attempt_and_its_score_is_kept(self):
        outside = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE})
        self.assertEqual(outside.status_code, 403)
        self.assertEqual(outside.json["error"]["code"], "assessment_only")
        self.invoke("start_assessment", {"technology_slug": "python"})
        inside = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE})
        self.assertEqual(inside.status_code, 201)
        self.assertEqual(self.repo.recorded, [(5, 2, 100)])
        # Running code is not a submission: nothing more is recorded.
        self.invoke("run_problem", {"problem_id": 9, "sourceCode": CODE})
        self.assertEqual(len(self.repo.recorded), 1)

    def test_the_tutor_is_off_during_an_attempt(self):
        self.invoke("start_assessment", {"technology_slug": "python"})
        submitted = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": "print(0)"})
        tutor = self.invoke("tutor", {"problem_id": 9, "submissionId": submitted.json["submissionId"], "hintLevel": 2})
        self.assertEqual(tutor.status_code, 403)
        self.assertEqual(tutor.json["error"]["code"], "assessment_no_tutor")

    def test_an_assessment_question_counts_only_its_first_answer(self):
        self.invoke("start_assessment", {"technology_slug": "html"})
        first = self.invoke("submit_mcq_answer", {"problem_id": 11, "selectedKey": "A"})
        self.assertEqual(first.status_code, 201)
        again = self.invoke("submit_mcq_answer", {"problem_id": 11, "selectedKey": "C"})
        self.assertEqual(again.status_code, 409)
        self.assertEqual(self.repo.recorded, [(5, 3, 0)])



class ProctoringTests(ProfessionalAssessmentTests):
    """Hard/Professional practice and every assessment run only while a
    camera-proctored session watches them (the gateway's signed field)."""

    def test_an_assessment_runs_only_under_its_own_proctored_session(self):
        self.invoke("start_assessment", {"technology_slug": "python"})
        unwatched = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE}, proctoring=None)
        other = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE},
                            proctoring={**self.WATCHED, "ref": "assessment:4"})
        practice = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE},
                               proctoring={**self.WATCHED, "ref": "practice:chat:1"})
        self.assertEqual({r.json["error"]["code"] for r in (unwatched, other, practice)}, {"proctoring_required"})
        self.assertEqual(self.repo.recorded, [])

    def test_opening_an_assessment_problem_needs_the_camera_too(self):
        self.invoke("start_assessment", {"technology_slug": "python"})
        response = self.invoke("assessment_problem", {"assessment_id": 5, "position": 1}, proctoring=None)
        self.assertEqual((response.status_code, response.json["error"]["code"]), (403, "proctoring_required"))

    def test_too_many_warnings_end_the_attempt_as_not_passed(self):
        self.invoke("start_assessment", {"technology_slug": "python"})
        ended = {**self.WATCHED, "status": "terminated", "warnings": 3}
        response = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE}, proctoring=ended)
        self.assertEqual((response.status_code, response.json["error"]["code"]), (403, "proctoring_terminated"))
        self.assertEqual(self.repo.terminated, [5])
        self.assertEqual(self.repo.recorded, [])

    def test_the_orchestrator_can_end_the_attempt_without_the_browser(self):
        ended = {**self.WATCHED, "status": "terminated"}
        response = self.client.post("/api/invoke", headers={"X-DigiDARA-User-Id": "u1"}, json={
            "action": "proctoring_check", "payload": {"email": "student@example.com"}, "proctoring": ended})
        self.assertEqual((response.status_code, response.json), (200, {"checked": True}))
        self.assertEqual(self.repo.terminated, [5])
        unverified = self.client.post("/api/invoke", json={
            "action": "proctoring_check", "payload": {"email": "student@example.com"}, "proctoring": ended})
        self.assertEqual(unverified.status_code, 401)

    def test_hard_and_professional_practice_need_a_proctored_sitting(self):
        for level in ("hard", "professional"):
            blocked = self.invoke("run_problem", {"problem_id": 3, "sourceCode": CODE}, level=level, difficulty="hard",
                                  proctoring=None)
            self.assertEqual(blocked.json["error"]["code"], "proctoring_required", level)
            watched = self.invoke("run_problem", {"problem_id": 3, "sourceCode": CODE}, level=level, difficulty="hard",
                                  proctoring={**self.WATCHED, "ref": "practice:chat-1:1"})
            self.assertEqual(watched.status_code, 201, level)

    def test_hard_and_professional_back_on_easy_or_medium_practice_need_no_camera(self):
        for level in ("hard", "professional"):
            for problem_id in (1, 4):  # Easy, Medium
                response = self.invoke("run_problem", {"problem_id": problem_id, "sourceCode": CODE}, level=level,
                                       difficulty="hard", proctoring=None)
                self.assertEqual(response.status_code, 201, (level, problem_id))
                mcq = self.invoke("submit_mcq_answer", {"problem_id": problem_id, "selectedKey": "C"}, level=level,
                                  difficulty="hard", proctoring=None)
                self.assertNotEqual(mcq.json.get("error", {}).get("code"), "proctoring_required", (level, problem_id))

    def test_an_assessment_still_needs_the_camera_whatever_was_practised(self):
        self.invoke("start_assessment", {"technology_slug": "python"})
        response = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE}, proctoring=None)
        self.assertEqual(response.json["error"]["code"], "proctoring_required")

    def test_beginner_and_medium_practice_need_no_camera(self):
        for level in ("beginner", "medium"):
            response = self.invoke("run_problem", {"problem_id": 1, "sourceCode": CODE}, level=level, difficulty="easy",
                                   proctoring=None)
            self.assertEqual(response.status_code, 201, level)

    def test_proctoring_can_be_switched_off(self):
        self.app.config["CODING_PROCTORING_ENABLED"] = False
        self.invoke("start_assessment", {"technology_slug": "python"})
        response = self.invoke("submit_problem", {"problem_id": 9, "sourceCode": CODE}, proctoring=None)
        self.assertEqual(response.status_code, 201)


if __name__ == "__main__":
    unittest.main()
