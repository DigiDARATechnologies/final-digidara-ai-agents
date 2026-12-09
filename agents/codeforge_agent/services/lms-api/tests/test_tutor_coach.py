"""The AI tutor helps a stuck learner by their level: Beginner is spoon-fed,
Medium guided, Hard and Professional only assisted -- enforced on the server,
whatever the model writes."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_standalone_workflow import PROBLEM, FakeJudge, FakeRepository  # noqa: E402
from lms_api import tutor_policy  # noqa: E402
from lms_api.app import create_app  # noqa: E402
from lms_api.evaluation import EvaluationService  # noqa: E402
from lms_api.tutor import TutorService  # noqa: E402

BUGGY = "def min_max(values):\n    for v in values:\n        low = min(values)\n        return low\nprint(min_max([1]))"
# A model reply that tries to give everything away.
GREEDY_AI = {
    "message": "Line 4 returns one value.\n```python\ndef min_max(values):\n    return min(values), max(values)\n```",
    "steps": ["1. Find the minimum", "2. Find the maximum", "3. Return both"],
    "checkQuestion": "How many values does `return low` give back to the caller of min_max here?",
    "focusLine": 4,
    "code": "return min(values), max(values)",
}


class TutorRepository(FakeRepository):
    def __init__(self):
        super().__init__()
        self.messages = []
        self.problem = {**PROBLEM, "question_type": "code", "track": "practice", "technology_id": 2,
                        "examples_json": [{"input": "4\n3 9 2 8", "output": "2 9"}]}

    def problem_for_evaluation(self, student_id, problem_id):
        del student_id
        return self.problem if problem_id == 1 else None

    def latest_submission(self, student_id, problem_id):
        del student_id, problem_id
        if not self.saved:
            return None
        saved = self.saved[-1]
        return {"id": len(self.saved), "status": saved[4]["status"], "source_code": saved[2], "mode": saved[3],
                "result_json": saved[4]["tests"]}

    def tutor_state(self, student_id, problem_id):
        del student_id, problem_id
        replies = [m for m in self.messages if m["role"] == "tutor"]
        hints = [m for m in replies if m["kind"] == "hint"]
        return {"max_hint": max((m["hint_level"] for m in replies), default=0), "replies_today": len(replies),
                "has_hint": bool(hints), "last_hint_submission_id": hints[-1]["seen"] if hints else None}

    def save_tutor_exchange(self, student_id, problem_id, learner_level, kind, hint_level, student_text, reply, seen):
        del student_id, problem_id
        self.messages.append({"role": "student", "kind": kind, "hint_level": None, "content": {"text": student_text},
                              "level": learner_level, "seen": seen})
        self.messages.append({"role": "tutor", "kind": kind, "hint_level": hint_level, "content": reply,
                              "level": learner_level, "seen": seen})

    def tutor_history(self, student_id, problem_id, limit=60):
        del student_id, problem_id
        return [{"role": m["role"], "kind": m["kind"], "hintLevel": m["hint_level"], "content": m["content"],
                 "createdAt": None} for m in self.messages[-limit:]]


class GreedyTutor(TutorService):
    """The model always tries to hand over the whole answer."""

    def __init__(self, reply=None):
        self.reply = reply or GREEDY_AI
        self.calls = []

    def _chat_json(self, messages, request_type, max_tokens):
        self.calls.append((messages, request_type))
        return dict(self.reply)


class TutorCoachTests(unittest.TestCase):
    def setUp(self):
        self.repo = TutorRepository()
        self.app = create_app({"TESTING": True, "LMS_API_SHARED_SECRET": "s", "CODING_PRACTICE_ENABLED": True,
                               "OPENAI_API_KEY": ""}, self.repo)
        self.app.extensions["evaluation"] = EvaluationService(self.repo, FakeJudge())
        self.tutor = GreedyTutor()
        self.app.extensions["tutor"] = self.tutor
        self.client = self.app.test_client()

    # The practice a learner at each level does as their own (Professional
    # has no practice problems of its own, so its practice is Hard).
    OWN_DIFFICULTY = {"beginner": "Easy", "medium": "Medium", "hard": "Hard", "professional": "Hard"}

    def invoke(self, action, payload, level="beginner", problem_difficulty=None):
        """A call from a learner at `level` on problem 1, which is a problem of
        their own practice unless `problem_difficulty` names a lower one."""
        body = {"action": action, "payload": {"sessionToken": "valid-session", "problem_id": 1, **payload}}
        own = self.OWN_DIFFICULTY.get(level, "Easy")
        self.repo.problem["difficulty"] = problem_difficulty or own
        if level:
            body["learner"] = {"level": level, "difficulty": own.lower()}
        if tutor_policy.practice_level(level or "", self.repo.problem["difficulty"]) in ("hard", "professional"):
            # The gateway's verified proctored practice sitting.
            body["proctoring"] = {"status": "active", "ref": "practice:chat-1:1"}
        return self.client.post("/api/invoke", json=body)

    def run_code(self, level="beginner"):
        return self.invoke("run_problem", {"sourceCode": BUGGY}, level)

    def hint(self, level="beginner", **extra):
        return self.invoke("tutor_chat", {"kind": "hint", "sourceCode": BUGGY, **extra}, level)

    def climb(self, level, rungs):
        """Ask for `rungs` hints, running the code before every one."""
        response = None
        for _ in range(rungs):
            self.run_code(level)
            response = self.hint(level)
        return response

    # --- The ladder -----------------------------------------------------------

    def test_hints_climb_one_rung_at_a_time(self):
        first = self.hint()
        second = self.hint()
        self.assertEqual((first.status_code, second.status_code), (200, 200))
        self.assertEqual((first.json["reply"]["hintLevel"], first.json["reply"]["hintName"]), (1, "Understand"))
        self.assertEqual(second.json["reply"]["hintLevel"], 2)

    def test_steps_and_pinpoint_wait_for_a_run_of_the_code(self):
        self.hint(); self.hint()
        blocked = self.hint()
        self.assertEqual((blocked.status_code, blocked.json["error"]["code"]), (409, "run_needed"))
        self.run_code()
        self.assertEqual(self.hint().json["reply"]["hintLevel"], 3)
        self.assertEqual(self.hint().status_code, 409)  # Pinpoint needs another run
        self.run_code()
        self.assertEqual(self.hint().json["reply"]["hintLevel"], 4)

    def test_a_question_is_answered_on_the_reached_rung_and_never_climbs(self):
        self.hint()
        answer = self.invoke("tutor_chat", {"kind": "question", "question": "why is return in the loop wrong?"})
        self.assertEqual(answer.json["reply"]["hintLevel"], 1)
        self.assertEqual(self.hint().json["reply"]["hintLevel"], 2)

    def test_a_question_before_any_hint_is_answered_as_understand(self):
        answer = self.invoke("tutor_chat", {"kind": "question", "question": "what does unpack mean?"})
        self.assertEqual((answer.status_code, answer.json["reply"]["hintLevel"]), (200, 1))

    # --- What each level may see ---------------------------------------------

    def test_beginner_pinpoint_gets_the_exact_line_and_a_small_fix(self):
        reply = self.climb("beginner", 4).json["reply"]
        self.assertEqual(reply["hintLevel"], 4)
        self.assertEqual(reply["focusLine"], 4)
        self.assertEqual(reply["code"], "return min(values), max(values)")
        self.assertEqual(len(reply["steps"]), 3)
        self.assertNotIn("```", reply["message"])  # code only ever travels in `code`

    def test_beginner_never_gets_more_than_a_three_line_fix(self):
        self.tutor.reply = {**GREEDY_AI, "code": "def min_max(values):\n    low = min(values)\n    high = max(values)\n    return low, high"}
        self.assertIsNone(self.climb("beginner", 4).json["reply"]["code"])

    def test_medium_gets_the_exact_line_but_no_code(self):
        reply = self.climb("medium", 4).json["reply"]
        self.assertEqual((reply["hintLevel"], reply["focusLine"], reply["code"]), (4, 4, None))
        self.assertTrue(reply["steps"])
        self.assertEqual(reply["message"], "Line 4 returns one value.")  # the fenced solution is gone
        self.assertIn("`return low`", reply["checkQuestion"])  # short inline names stay

    def test_hard_is_assisted_not_spoon_fed(self):
        replies = [self.climb("hard", 1).json for _ in range(4)]
        # Hard skips Steps: Understand, Approach, then straight to Pinpoint.
        self.assertEqual([r["reply"]["hintLevel"] for r in replies], [1, 2, 4, 4])
        self.assertEqual([r["atLimit"] for r in replies], [False, False, True, True])
        for response in replies:
            reply = response["reply"]
            self.assertEqual((reply["steps"], reply["code"]), ([], None))
            self.assertNotIn("min(values), max(values)", reply["message"])
        self.assertEqual([r["reply"]["focusLine"] for r in replies], [None, None, 4, 4])
        self.assertEqual(replies[-1]["policy"]["nextHint"], {"available": False, "needsRun": False, "level": None})

    def test_hard_pinpoint_waits_for_a_run_like_every_level(self):
        self.hint("hard"); self.hint("hard")
        self.assertEqual(self.hint("hard").json["error"]["code"], "run_needed")
        self.run_code("hard")
        self.assertEqual(self.hint("hard").json["reply"]["hintLevel"], 4)

    def test_professional_only_helps_understand_the_task(self):
        replies = [self.climb("professional", 1).json["reply"] for _ in range(3)]
        self.assertEqual({r["hintLevel"] for r in replies}, {1})
        self.assertTrue(all(r["code"] is None and r["steps"] == [] and r["focusLine"] is None for r in replies))

    # --- Going back to an easier level -----------------------------------------

    def test_professional_learner_back_on_easy_problems_gets_beginner_help(self):
        response = None
        for _ in range(4):
            self.invoke("run_problem", {"sourceCode": BUGGY}, "professional", problem_difficulty="Easy")
            response = self.invoke("tutor_chat", {"kind": "hint", "sourceCode": BUGGY}, "professional",
                                   problem_difficulty="Easy")
        reply = response.json
        self.assertEqual(reply["policy"]["level"], "beginner")
        self.assertEqual(reply["policy"]["ladder"], [1, 2, 3, 4])
        self.assertEqual((reply["reply"]["hintLevel"], reply["reply"]["focusLine"]), (4, 4))
        self.assertEqual(reply["reply"]["code"], "return min(values), max(values)")
        self.assertEqual(len(reply["reply"]["steps"]), 3)

    def test_learners_back_on_medium_problems_get_medium_help(self):
        for level in ("hard", "professional"):
            policy = self.invoke("tutor_history", {}, level, problem_difficulty="Medium").json["policy"]
            self.assertEqual((policy["level"], policy["codeAllowed"], policy["stepsAllowed"]), ("medium", False, True), level)

    def test_professional_learner_on_hard_practice_keeps_professional_rules(self):
        policy = self.invoke("tutor_history", {}, "professional").json["policy"]
        self.assertEqual((policy["level"], policy["ladder"]), ("professional", [1]))

    def test_practice_level_never_raises_help_above_the_learner(self):
        self.assertEqual(tutor_policy.practice_level("beginner", "Hard"), "beginner")
        self.assertEqual(tutor_policy.practice_level("medium", "Hard"), "medium")
        self.assertEqual(tutor_policy.practice_level("professional", "Hard"), "professional")
        self.assertEqual(tutor_policy.practice_level("professional", "Easy"), "beginner")
        self.assertEqual(tutor_policy.practice_level("hard", "medium"), "medium")
        self.assertEqual(tutor_policy.practice_level("hard", None), "hard")
        self.assertEqual(tutor_policy.practice_level("", "Easy"), "")

    def test_without_a_signed_level_an_easy_problem_stays_strict(self):
        reply = self.climb(None, 1).json
        self.assertEqual(reply["policy"]["level"], "hard")

    def test_without_a_signed_level_the_tutor_is_strict(self):
        reply = self.climb(None, 3).json
        self.assertEqual(reply["policy"]["level"], "hard")
        self.assertEqual((reply["reply"]["hintLevel"], reply["reply"]["focusLine"]), (4, 4))
        self.assertIsNone(reply["reply"]["code"])

    def test_a_learner_moved_up_loses_the_rungs_their_new_level_does_not_allow(self):
        self.climb("beginner", 4)
        self.run_code("hard")
        reply = self.hint("hard").json
        self.assertEqual((reply["reply"]["hintLevel"], reply["atLimit"]), (4, True))
        self.assertIsNone(reply["reply"]["code"])
        self.assertEqual(reply["reply"]["steps"], [])

    def test_the_level_tells_the_frontend_when_to_offer_a_hint(self):
        policies = {level: self.invoke("tutor_history", {}, level).json["policy"] for level in tutor_policy.LEVELS}
        self.assertEqual({k: v["offerHintAfterFailures"] for k, v in policies.items()},
                         {"beginner": 2, "medium": 3, "hard": None, "professional": None})
        self.assertEqual({k: v["maxHint"] for k, v in policies.items()},
                         {"beginner": 4, "medium": 4, "hard": 4, "professional": 1})
        self.assertEqual(policies["hard"]["ladder"], [1, 2, 4])
        self.assertEqual(policies["hard"]["hintNames"], {"1": "Understand", "2": "Approach", "4": "Pinpoint"})

    # --- Limits and refusals -------------------------------------------------

    def test_daily_reply_limit(self):
        for _ in range(tutor_policy.DAILY_REPLY_LIMIT):
            self.assertEqual(self.invoke("tutor_chat", {"kind": "question", "question": "help?"}).status_code, 200)
        capped = self.invoke("tutor_chat", {"kind": "question", "question": "help?"})
        self.assertEqual((capped.status_code, capped.json["error"]["code"]), (429, "tutor_daily_limit"))

    def test_no_tutor_in_a_professional_assessment(self):
        self.repo.problem = {**self.repo.problem, "track": "professional"}
        response = self.hint()
        self.assertEqual((response.status_code, response.json["error"]["code"]), (403, "assessment_no_tutor"))

    def test_no_tutor_for_multiple_choice(self):
        self.repo.problem = {**self.repo.problem, "question_type": "mcq"}
        self.assertEqual(self.hint().json["error"]["code"], "tutor_unavailable")

    def test_invalid_requests(self):
        self.assertEqual(self.invoke("tutor_chat", {"kind": "solve"}).status_code, 400)
        self.assertEqual(self.invoke("tutor_chat", {"kind": "question", "question": " "}).status_code, 400)
        self.assertEqual(self.invoke("tutor_chat", {"kind": "question", "question": "x" * 1001}).status_code, 400)

    def test_history_returns_the_conversation(self):
        self.hint()
        self.invoke("tutor_chat", {"kind": "question", "question": "why?"})
        messages = self.invoke("tutor_history", {}).json["messages"]
        self.assertEqual([m["role"] for m in messages], ["student", "tutor", "student", "tutor"])
        self.assertEqual(messages[2]["content"]["text"], "why?")

    # --- What the model is shown ---------------------------------------------

    def test_the_model_never_sees_hidden_test_details(self):
        self.invoke("submit_problem", {"sourceCode": "import sys\nsys.stderr.write(sys.stdin.read())"})
        self.hint()
        prompt = self.tutor.calls[-1][0][1]["content"]
        self.assertNotIn("-2 5", prompt)  # the hidden test's input
        self.assertIn('"hiddenTests": {"passed"', prompt)

    def test_the_prompt_carries_the_level_style(self):
        self.hint(level="hard")
        self.assertIn("do NOT spoon-feed", self.tutor.calls[-1][0][0]["content"])

    def test_the_older_explain_action_keeps_to_the_level(self):
        self.app.extensions["tutor"] = GreedyTutor({
            "errorCategory": "Wrong Answer", "nextAction": "Run it again",
            "explanation": "Fix it like this:\n```python\nreturn a + b\n```\n1. open line 4",
            "workflow": ["Change line 4 to return a + b", "Run the tests"],
        })
        for level, workflow_kept in (("beginner", True), ("hard", False), ("professional", False)):
            submission = self.run_code(level).json["submissionId"]
            guidance = self.invoke("tutor", {"submissionId": submission, "hintLevel": 2}, level).json["guidance"]
            self.assertNotIn("return a + b", guidance["explanation"], level)
            self.assertEqual(bool(guidance["workflow"]), workflow_kept, level)


class FallbackTests(unittest.TestCase):
    """Without an OpenAI key the tutor still answers, from the problem itself."""

    def setUp(self):
        self.repo = TutorRepository()
        self.app = create_app({"TESTING": True, "LMS_API_SHARED_SECRET": "s", "CODING_PRACTICE_ENABLED": True,
                               "OPENAI_API_KEY": ""}, self.repo)
        self.app.extensions["evaluation"] = EvaluationService(self.repo, FakeJudge())
        self.client = self.app.test_client()

    def test_guided_hints_without_the_ai(self):
        body = {"action": "tutor_chat", "learner": {"level": "beginner"},
                "payload": {"sessionToken": "valid-session", "problem_id": 1, "kind": "hint"}}
        first = self.client.post("/api/invoke", json=body).json["reply"]
        self.assertEqual((first["source"], first["hintLevel"]), ("guided", 1))
        self.assertIn("2 9", first["message"])  # the worked example


class EvaluationHidesHiddenDiagnosticsTests(unittest.TestCase):
    def test_hidden_tests_show_status_only(self):
        repo = TutorRepository()
        app = create_app({"TESTING": True, "LMS_API_SHARED_SECRET": "s", "CODING_PRACTICE_ENABLED": True}, repo)

        class LeakyJudge(FakeJudge):
            def execute(self, source_code, language_id, stdin_text, expected_output):
                return {"passed": False, "status": "Runtime Error (NZEC)", "stdout": "", "stderr": f"leaked {stdin_text}",
                        "compileOutput": "", "message": "Exited with error status 65", "time": "0.01", "memory": 1}

        with app.app_context():
            outcome = EvaluationService(repo, LeakyJudge()).evaluate(7, 1, "x", "submit")
        public, hidden = outcome["tests"]
        self.assertEqual(public["stderr"], "leaked 4 7\n")
        self.assertEqual((hidden["stderr"], hidden["message"], hidden["status"]), (None, None, "Runtime Error (NZEC)"))


class PolicyFilterTests(unittest.TestCase):
    def test_hard_strips_lists_and_long_inline_code_from_prose(self):
        policy = tutor_policy.policy_for("hard")
        reply = tutor_policy.enforce(policy, 2, {
            "message": "1. Look at your loop\n2. `for v in values: return min(values), max(values)` is the bug",
            "steps": ["a"], "checkQuestion": "What does `return` do?", "focusLine": 2, "code": "x = 1"}, 5)
        self.assertNotIn("1.", reply["message"])
        self.assertIn("(code removed)", reply["message"])
        self.assertEqual(reply["checkQuestion"], "What does `return` do?")
        self.assertEqual((reply["steps"], reply["focusLine"], reply["code"]), ([], None, None))

    def test_focus_line_must_be_a_line_of_the_code(self):
        policy = tutor_policy.policy_for("beginner")
        self.assertIsNone(tutor_policy.enforce(policy, 4, {"message": "m", "focusLine": 9}, 5)["focusLine"])
        self.assertIsNone(tutor_policy.enforce(policy, 4, {"message": "m", "focusLine": True}, 5)["focusLine"])

    def test_learner_level_reads_the_signed_field_only(self):
        self.assertEqual(tutor_policy.learner_level({"learner": {"level": "Beginner"}}), "beginner")
        self.assertEqual(tutor_policy.learner_level({"payload": {"level": "beginner"}}), "hard")
        self.assertEqual(tutor_policy.learner_level({"learner": {"level": "guru"}}), "hard")


if __name__ == "__main__":
    unittest.main()
