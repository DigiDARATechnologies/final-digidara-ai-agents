"""The planned question count cannot grow while answers are submitted."""

import json
import unittest
from contextlib import nullcontext
from unittest.mock import patch

from app import create_app
from scoring import build_scorecard


class PlannedQuestionFlowTests(unittest.TestCase):
    def test_ten_answers_produce_ten_verdicts_and_scorecard_entries(self):
        client = create_app().test_client()
        interview = {
            "id": 91, "student_id": 1, "round_type": "technical",
            "subject": "Python", "difficulty": "beginner",
            "num_questions": 10, "status": "in_progress", "interview_mode": "course",
        }
        rows = [{
            "id": order, "interview_id": 91, "question_order": order,
            "question": f"What is concept {order}?", "question_source": "ai_generated",
            "topic_area": "fundamentals", "subject_tag": "Python",
            "is_followup": False, "answer": None, "verdict": None,
            "verdict_reason": None, "ideal_answer": None,
            "timed_out": False, "time_taken_sec": None,
            "answer_audio_path": None, "processing_status": "question_ready",
        } for order in range(1, 11)]

        def query(sql, params=None, fetch=False, fetchone=False):
            compact = " ".join(sql.split())
            if compact.startswith("SELECT * FROM interview_details") and "question_order = %s" in compact:
                return next((row.copy() for row in rows if row["question_order"] == params[1]), None), 0
            if compact.startswith("SELECT * FROM interviews"):
                return interview.copy(), 0
            if "question_order > %s" in compact:
                return next((row.copy() for row in rows if row["question_order"] > params[1] and not row["is_followup"]), None), 0
            if compact.startswith("SELECT * FROM interview_details"):
                return [row.copy() for row in rows], 0
            if compact.startswith("SELECT question_order, id, question") or compact.startswith("SELECT id, question_order, question"):
                return [row.copy() for row in rows], 0
            if compact.startswith("UPDATE interview_details SET verdict="):
                verdict, reason, ideal, row_id = params
                rows[row_id - 1].update(verdict=verdict, verdict_reason=reason, ideal_answer=ideal)
            if compact.startswith("UPDATE interviews SET"):
                interview["status"] = "completed"
            if compact.startswith("SELECT request_type"):
                return [], 0
            return None, 0

        def save_answer(row_id, _student_id, _day, answer, time_taken, *_args, **_kwargs):
            rows[row_id - 1].update(answer=answer, time_taken_sec=time_taken)
            return {"saved": True, "limit_reached": False, "answered_count": row_id}

        evaluations = [{
            "question_id": order,
            "verdict": "wrong" if order % 2 else "correct",
            "reason": "Evaluated.", "ideal_answer": "A useful explanation.",
        } for order in range(1, 11)]
        summary = {
            "overall_score": 5, "technical_accuracy": 5,
            "communication_clarity": 5, "confidence": 5,
            "strengths": json.dumps(["Relevant", "Clear"]),
            "weaknesses": json.dumps(["Accuracy", "Detail"]),
            "feedback": "Keep practising.",
        }
        with (
            patch("routes.answers.db.query", side_effect=query),
            patch("routes.answers.db.save_answer_with_optional_daily_usage", side_effect=save_answer),
            patch("routes.answers.daily_answered_count", return_value=0),
            patch("routes.answers.groq_client.evaluate_answer") as immediate_evaluation,
            patch("routes.answers.groq_client.generate_question") as next_question_generation,
            patch("routes.interviews._batch_evaluations_or_error", return_value=(evaluations, None)) as batch,
            patch("routes.interviews.groq_client.evaluate_interview", return_value=summary),
            patch("routes.interviews.finalize_open_focus_events", return_value={}),
            patch("routes.interviews.track_ai_usage", side_effect=lambda **_kwargs: nullcontext()),
        ):
            for order in range(1, 11):
                response = client.post("/api/submit_answer", json={
                    "interview_id": 91, "question_order": order,
                    "answer": "Correct concept." if order % 2 == 0 else "I do not know.",
                    "time_taken_sec": 4,
                })
                self.assertEqual(response.status_code, 200, response.get_json())
                self.assertEqual(response.get_json()["done"], order == 10)
                if order < 10:
                    self.assertEqual(response.get_json()["question_order"], order + 1)
                    self.assertFalse(response.get_json()["is_followup"])
            result = client.post("/api/end_interview", json={"interview_id": 91})

        self.assertEqual(result.status_code, 200, result.get_json())
        self.assertEqual(len(rows), 10)
        self.assertTrue(all(not row["is_followup"] and row["verdict"] for row in rows))
        self.assertEqual(len(result.get_json()["scorecard"]), 10)
        self.assertEqual(batch.call_count, 1)
        immediate_evaluation.assert_not_called()
        next_question_generation.assert_not_called()

    def test_historical_followup_still_renders_below_parent(self):
        rows = [
            {"question": "Original?", "answer": "First answer", "is_followup": False,
             "verdict": "partial", "verdict_reason": "Incomplete", "ideal_answer": "Original ideal"},
            {"question": "Old follow-up?", "answer": "Clarified answer", "is_followup": True,
             "verdict": "correct", "verdict_reason": "Clarified", "ideal_answer": "Follow-up ideal"},
        ]
        scorecard, marks, maximum = build_scorecard(rows)
        self.assertEqual((len(scorecard), marks, maximum), (1, 1, 1))
        self.assertEqual(scorecard[0]["followup"]["question"], "Old follow-up?")
        self.assertEqual(scorecard[0]["verdict"], "correct")

    def test_timed_out_question_is_zero_marked_without_a_verdict(self):
        rows = [{
            "question": "What is a list?", "answer": None,
            "is_followup": False, "verdict": None,
            "verdict_reason": "No answer was submitted before the time limit.",
            "ideal_answer": None, "timed_out": True,
        }]
        scorecard, marks, maximum = build_scorecard(rows)
        self.assertEqual((marks, maximum), (0, 1))
        self.assertEqual(scorecard[0]["status"], "timed_out")
        self.assertIsNone(scorecard[0]["verdict"])
        self.assertEqual(scorecard[0]["answer"], "Not answered (time expired)")

    def test_unanswered_questions_cannot_inflate_final_quality_scores(self):
        from routes.interviews import _apply_unanswered_score_adjustment

        result = {
            "overall_score": 10,
            "technical_accuracy": 10,
            "communication_clarity": 10,
            "confidence": 10,
        }
        rows = [
            {"is_followup": False, "answer": "A", "timed_out": False, "processing_status": "evaluated"},
            {"is_followup": False, "answer": None, "timed_out": True, "processing_status": "timed_out"},
            {"is_followup": False, "answer": None, "timed_out": True, "processing_status": "timed_out"},
            {"is_followup": False, "answer": None, "timed_out": True, "processing_status": "timed_out"},
            {"is_followup": False, "answer": None, "timed_out": True, "processing_status": "timed_out"},
        ]
        _apply_unanswered_score_adjustment(result, rows)
        self.assertEqual(result["overall_score"], 2.0)
        self.assertEqual(result["technical_accuracy"], 2.0)
        self.assertEqual(result["communication_clarity"], 2.0)
        self.assertEqual(result["confidence"], 2.0)

    def test_batch_payload_includes_unanswered_items_once(self):
        from routes.interviews import _batch_evaluations_or_error

        rows = [
            {
                "id": index, "question": f"Question {index}", "answer": None,
                "timed_out": index <= 2, "processing_status": "timed_out" if index <= 2 else "answer_received",
            }
            for index in range(1, 6)
        ]
        rows[2]["answer"] = "Answer 3"
        rows[3]["answer"] = "Answer 4"
        rows[4]["answer"] = "Answer 5"
        evaluations = [
            {"question_id": 1, "verdict": "wrong", "reason": "Ignore", "ideal_answer": "Ideal 1"},
            {"question_id": 2, "verdict": "correct", "reason": "Ignore", "ideal_answer": "Ideal 2"},
            {"question_id": 3, "verdict": "correct", "reason": "Good", "ideal_answer": "Ideal 3"},
            {"question_id": 4, "verdict": "wrong", "reason": "Review", "ideal_answer": "Ideal 4"},
            {"question_id": 5, "verdict": "partial", "reason": "Partial", "ideal_answer": "Ideal 5"},
        ]
        with (
            patch("routes.interviews.groq_client.evaluate_answers_batch", return_value=evaluations) as batch,
            patch("routes.interviews.track_ai_usage", side_effect=lambda **_kwargs: nullcontext()),
        ):
            result, error = _batch_evaluations_or_error({
                "student_id": 1, "round_type": "technical",
                "subject": "Python", "difficulty": "beginner",
            }, 42, rows)
        self.assertIsNone(error)
        self.assertEqual(batch.call_count, 1)
        payload = batch.call_args.args[3]
        self.assertEqual(len(payload), 5)
        self.assertEqual([item.get("unanswered", False) for item in payload], [True, True, False, False, False])
        self.assertEqual(result[0]["ideal_answer"], "Ideal 1")
        self.assertIsNone(result[0]["verdict"])
        self.assertIsNone(result[1]["verdict"])

    def _answered_rows(self, count):
        return [{"id": 100 + index, "question": f"Question {index}", "answer": f"Answer {index}",
                 "timed_out": False, "processing_status": "answer_received"} for index in range(1, count + 1)]

    def test_results_numbered_1_to_n_instead_of_the_ids_still_count(self):
        """The live failure: the evaluator numbered the answers 1..15, not by id,
        and the whole 15-question report failed."""
        from routes.interviews import _batch_evaluations_or_error

        rows = self._answered_rows(15)
        evaluations = [{"question_id": index, "verdict": "correct", "reason": "Good", "ideal_answer": "Ideal"}
                       for index in range(1, 16)]
        with (
            patch("routes.interviews.groq_client.evaluate_answers_batch", return_value=evaluations) as batch,
            patch("routes.interviews.track_ai_usage", side_effect=lambda **_kwargs: nullcontext()),
        ):
            result, error = _batch_evaluations_or_error({"student_id": 1, "round_type": "technical",
                                                         "subject": "Excel", "difficulty": "intermediate"}, 7, rows)
        self.assertIsNone(error)
        self.assertEqual(batch.call_count, 1)
        self.assertEqual([item["question_id"] for item in result], [row["id"] for row in rows])

    def test_evaluation_stops_within_its_time_budget_and_keeps_what_was_graded(self):
        """A stalled OpenAI used to run past the gateway's 180 seconds: 504, no report."""
        from routes.interviews import _batch_evaluations_or_error

        rows = self._answered_rows(10)
        interview = {"student_id": 1, "round_type": "technical", "subject": "Excel", "difficulty": "intermediate"}

        def partly(_round, _subject, _difficulty, pairs):
            return [{"question_id": pair["question_id"], "verdict": None if index else "correct", "reason": "r",
                     "ideal_answer": "i"} for index, pair in enumerate(pairs)]

        with (
            patch("routes.interviews.groq_client.evaluate_answers_batch", side_effect=partly) as batch,
            patch("routes.interviews.track_ai_usage", side_effect=lambda **_kwargs: nullcontext()),
            patch("routes.interviews.EVALUATION_BUDGET_SECONDS", 0),
            patch("routes.interviews.db.query") as query,
        ):
            result, error = _batch_evaluations_or_error(interview, 7, rows)
        self.assertIsNone(result)
        self.assertIn("No valid evaluation", error)
        self.assertEqual(batch.call_count, 1)  # no retries once the budget is spent
        saved = [call for call in query.call_args_list if "UPDATE interview_details" in call.args[0]]
        self.assertEqual(len(saved), 1)
        self.assertEqual(saved[0].args[1][-1], rows[0]["id"])

    def test_an_interview_waiting_for_its_report_is_a_normal_answer(self):
        waiting = {"active": False, "interview_id": 7, "awaiting_report": True, "needs_next_question": False}
        with patch("routes.interviews.active_interview_payload", return_value=waiting):
            response = create_app().test_client().get("/api/active_interview/1")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["awaiting_report"])

    def test_a_missing_verdict_is_asked_again_in_a_small_group(self):
        from routes.interviews import _batch_evaluations_or_error

        rows = self._answered_rows(15)
        calls = []

        def evaluate(_round, _subject, _difficulty, pairs):
            calls.append([pair["question_id"] for pair in pairs])
            if len(pairs) == 15:       # the long reply drops a verdict
                return [{"question_id": pair["question_id"], "verdict": None if index == 9 else "partial", "reason": "r",
                         "ideal_answer": "i"} for index, pair in enumerate(pairs)]
            return [{"question_id": pair["question_id"], "verdict": "wrong", "reason": "r", "ideal_answer": "i"} for pair in pairs]

        with (
            patch("routes.interviews.groq_client.evaluate_answers_batch", side_effect=evaluate),
            patch("routes.interviews.track_ai_usage", side_effect=lambda **_kwargs: nullcontext()),
        ):
            result, error = _batch_evaluations_or_error({"student_id": 1, "round_type": "technical",
                                                         "subject": "Excel", "difficulty": "intermediate"}, 7, rows)
        self.assertIsNone(error)
        self.assertEqual(calls[1], [110])                     # only the missing answer, asked again
        self.assertEqual(result[9]["verdict"], "wrong")
        self.assertEqual(result[0]["verdict"], "partial")

    def test_partial_batch_response_preserves_valid_results_and_retries_only_missing_ids(self):
        from routes.interviews import _batch_evaluations_or_error

        rows = self._answered_rows(3)
        calls = []

        def evaluate(_round, _subject, _difficulty, pairs):
            ids = [pair["question_id"] for pair in pairs]
            calls.append(ids)
            if len(calls) == 1:
                return [
                    {"question_id": 101, "verdict": "correct", "reason": "First", "ideal_answer": "I1"},
                    {"question_id": 102, "verdict": "partial", "reason": "Second", "ideal_answer": "I2"},
                    {"question_id": "bad-id", "verdict": "correct", "reason": "Bad", "ideal_answer": "Ix"},
                ]
            return [{"question_id": 103, "verdict": "wrong", "reason": "Third", "ideal_answer": "I3"}]

        with (
            patch("routes.interviews.groq_client.evaluate_answers_batch", side_effect=evaluate),
            patch("routes.interviews.track_ai_usage", side_effect=lambda **_kwargs: nullcontext()),
        ):
            result, error = _batch_evaluations_or_error(
                {"student_id": 1, "round_type": "technical", "subject": "Python", "difficulty": "medium"},
                7, rows,
            )

        self.assertIsNone(error)
        self.assertEqual(calls, [[101, 102, 103], [103]])
        self.assertEqual([item["verdict"] for item in result], ["correct", "partial", "wrong"])

    def test_batch_evaluation_parser_keeps_partial_model_list_for_route_level_validation(self):
        from ai.answer_evaluation import evaluate_answers_batch

        pairs = [
            {"question_id": 101, "question": "Q1", "answer": "A1"},
            {"question_id": 102, "question": "Q2", "answer": "A2"},
        ]
        partial = [{"question_id": 101, "verdict": "correct", "reason": "Good", "ideal_answer": "Ideal"}]
        result = evaluate_answers_batch(
            "technical", "Python", "intermediate", pairs,
            chat_fn=lambda *_args, **_kwargs: json.dumps({"evaluations": partial}),
        )
        self.assertEqual(result, partial)

    def test_the_report_fails_only_if_an_answer_never_gets_a_verdict(self):
        from routes.interviews import _batch_evaluations_or_error

        with (
            patch("routes.interviews.groq_client.evaluate_answers_batch", side_effect=RuntimeError("provider down")),
            patch("routes.interviews.track_ai_usage", side_effect=lambda **_kwargs: nullcontext()),
        ):
            result, error = _batch_evaluations_or_error({"student_id": 1, "round_type": "technical",
                                                         "subject": "Excel", "difficulty": "intermediate"}, 7, self._answered_rows(3))
        self.assertIsNone(result)
        self.assertIn("3 answer", error)

    def test_revealed_and_skipped_questions_are_zero_marked_and_distinct_from_timed_out(self):
        rows = [
            {
                "question": "What is a list?", "answer": None,
                "is_followup": False, "verdict": None,
                "verdict_reason": "Answer revealed by interviewer.",
                "ideal_answer": "A list is an ordered mutable sequence.",
                "timed_out": False, "processing_status": "revealed",
            },
            {
                "question": "What is a tuple?", "answer": None,
                "is_followup": False, "verdict": None,
                "verdict_reason": "Question skipped by candidate.",
                "ideal_answer": None,
                "timed_out": False, "processing_status": "skipped",
            },
        ]
        scorecard, marks, maximum = build_scorecard(rows)
        self.assertEqual((marks, maximum), (0, 2))
        self.assertEqual(scorecard[0]["status"], "revealed")
        self.assertEqual(scorecard[0]["answer"], "Revealed by AI")
        self.assertEqual(scorecard[0]["ideal_answer"], "A list is an ordered mutable sequence.")
        self.assertIsNone(scorecard[0]["verdict"])
        self.assertEqual(scorecard[1]["status"], "skipped")
        self.assertEqual(scorecard[1]["answer"], "Skipped")
        self.assertIsNone(scorecard[1]["verdict"])

    def test_prepared_but_unfinalized_reveal_is_unanswered_not_revealed(self):
        rows = [{
            "question": "What is a set?", "answer": None,
            "is_followup": False, "verdict": None,
            "verdict_reason": None,
            "ideal_answer": "A set is an unordered collection of unique elements.",
            "timed_out": False, "processing_status": "question_ready",
        }]
        scorecard, marks, maximum = build_scorecard(rows)
        self.assertEqual((marks, maximum), (0, 1))
        self.assertEqual(scorecard[0]["status"], "unanswered")
        self.assertIsNone(scorecard[0]["marks"])
        self.assertIsNone(scorecard[0]["answer"])
        self.assertIsNone(scorecard[0]["verdict"])


if __name__ == "__main__":
    unittest.main()
