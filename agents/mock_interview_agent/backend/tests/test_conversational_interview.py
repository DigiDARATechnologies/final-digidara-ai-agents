"""Conversational interviews: two-way chat, follow-ups, closing questions."""

import unittest
from unittest.mock import patch

from flask import jsonify

from app import create_app
from services import conversation as convo


class FakeStore:
    def __init__(self, num_questions=2, style="conversational"):
        self.interview = {
            "id": 7, "student_id": 3, "round_type": "technical", "subject": "Python",
            "role_name": None, "difficulty": "intermediate", "num_questions": num_questions,
            "status": "in_progress", "interview_style": style,
        }
        self.details = [
            {"question_order": order, "question": f"Main question {order}?", "answer": None,
             "verdict": None, "timed_out": False, "skipped": False}
            for order in range(1, num_questions + 1)
        ]
        self.messages = []
        self.submitted = []

    def query(self, sql, params=None, fetch=False, fetchone=False):
        compact = " ".join(sql.split())
        if compact.startswith("SELECT * FROM interviews"):
            return dict(self.interview), 0
        if compact.startswith("SELECT name FROM students"):
            return {"name": "Priya Kumar"}, 0
        if compact.startswith("SELECT id, question_order, role, kind, content"):
            return [dict(row) for row in self.messages], 0
        if compact.startswith("INSERT INTO interview_messages"):
            interview_id, order, role, kind, content = params
            self.messages.append({"id": len(self.messages) + 1, "question_order": order,
                                  "role": role, "kind": kind, "content": content})
            return None, len(self.messages)
        if compact.startswith("SELECT question_order, question, answer, verdict, timed_out"):
            return [dict(row) for row in self.details], 0
        if compact.startswith("UPDATE interviews SET num_questions"):
            self.interview["num_questions"] = params[0]
            return None, 1
        if compact.startswith("UPDATE interview_details SET processing_status = 'skipped'"):
            row = next(r for r in self.details if r["question_order"] == params[1])
            row["skipped"] = True
            return None, 1
        raise AssertionError(f"Unexpected SQL: {compact}")

    def submit(self, data):
        self.submitted.append(data)
        row = next(r for r in self.details if r["question_order"] == data["question_order"])
        if data["timed_out"]:
            row["timed_out"] = True
        else:
            row["answer"] = data["answer"]
        remaining = [r for r in self.details if r["answer"] is None and not r["timed_out"]]
        covered = len(self.details) - len(remaining)
        if not remaining or covered >= int(self.interview["num_questions"]):
            return jsonify({"interview_id": 7, "done": True, "total_questions": len(self.details)})
        nxt = remaining[0]
        return jsonify({"interview_id": 7, "done": False, "question": nxt["question"],
                        "question_order": nxt["question_order"], "total_questions": len(self.details)})


class ConversationalInterviewTests(unittest.TestCase):
    def setUp(self):
        self.store = FakeStore()
        self.client = create_app().test_client()
        self.ai_replies = []
        patches = [
            patch("db.query", side_effect=self.store.query),
            patch("routes.conversation._submit_answer", side_effect=self.store.submit),
            patch("services.conversation._call", side_effect=self._ai),
            patch("services.interview_memory.recall", return_value=["Struggled with decorators last time."]),
            patch("services.interview_memory.remember"),
        ]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    def _ai(self, system, user, temperature=0.6):
        reply = self.ai_replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    def turn(self, **body):
        return self.client.post("/api/interview_turn", json={"interview_id": 7, **body})

    def test_intro_greets_and_stores_the_first_question_once(self):
        self.ai_replies.append({"reply": "Hi Priya, I'm Alex. Last time decorators were tricky, so let's see."})
        first = self.turn(kind="intro").get_json()
        self.assertEqual(first["action"], "intro")
        self.assertIn("Priya", first["reply"])
        self.assertEqual(first["question"], "Main question 1?")
        again = self.turn(kind="intro").get_json()
        self.assertEqual(again["reply"], first["reply"])
        self.assertEqual([m["kind"] for m in self.store.messages], ["intro", "question"])

    def test_candidate_question_is_answered_without_moving_on(self):
        self.ai_replies.append({"intent": "question", "decision": "next", "reply": "A decorator wraps a function."})
        body = self.turn(question_order=1, message="What do you mean by decorator?").get_json()
        self.assertEqual(body["action"], "stay")
        self.assertEqual(body["question_order"], 1)
        self.assertEqual(self.store.submitted, [])
        self.assertEqual([(m["role"], m["kind"]) for m in self.store.messages],
                         [("candidate", "candidate_question"), ("interviewer", "clarification")])

    def test_follow_up_answers_are_scored_together_with_the_first_answer(self):
        self.ai_replies += [
            {"intent": "answer", "decision": "follow_up", "reply": "Nice. How would you keep its name?"},
            {"intent": "answer", "decision": "next", "reply": "Thanks, that's clear."},
        ]
        follow = self.turn(question_order=1, message="It wraps a function.").get_json()
        self.assertEqual(follow["action"], "follow_up")
        self.assertEqual(self.store.submitted, [])
        nxt = self.turn(question_order=1, message="With functools.wraps.").get_json()
        self.assertEqual(nxt["action"], "next")
        self.assertEqual(nxt["question"], "Main question 2?")
        self.assertEqual(nxt["reply"], "Thanks, that's clear.")
        answer = self.store.submitted[0]["answer"]
        self.assertIn("It wraps a function.", answer)
        self.assertIn("Follow-up question: Nice. How would you keep its name?", answer)
        self.assertIn("Answer: With functools.wraps.", answer)
        self.assertEqual(self.store.messages[-1]["kind"], "question")

    def test_no_more_follow_ups_than_the_limit(self):
        for _ in range(convo.MAX_FOLLOW_UPS):
            self.store.messages.append({"id": len(self.store.messages) + 1, "question_order": 1,
                                        "role": "interviewer", "kind": "follow_up", "content": "More?"})
        self.ai_replies.append({"intent": "answer", "decision": "follow_up", "reply": "And another thing?"})
        body = self.turn(question_order=1, message="Here is more detail.").get_json()
        self.assertEqual(body["action"], "next")
        self.assertEqual(len(self.store.submitted), 1)

    def test_ai_failure_saves_the_message_as_an_answer_and_moves_on(self):
        self.ai_replies.append(TimeoutError("slow"))
        body = self.turn(question_order=1, message="My answer.").get_json()
        self.assertEqual(body["action"], "next")
        self.assertEqual(self.store.submitted[0]["answer"], "My answer.")

    def test_retried_message_replays_the_stored_reply(self):
        self.ai_replies.append({"intent": "question", "decision": "stay", "reply": "Sure, here it is again."})
        first = self.turn(question_order=1, message="Can you repeat?").get_json()
        second = self.turn(question_order=1, message="Can you repeat?").get_json()
        self.assertEqual(second["reply"], first["reply"])
        self.assertEqual(len(self.store.messages), 2)

    def test_stale_question_order_never_answers_the_next_question(self):
        self.store.details[0]["answer"] = "Saved already."
        body = self.turn(question_order=1, message="My answer.").get_json()
        self.assertEqual(body["action"], "next")
        self.assertEqual(body["question_order"], 2)
        self.assertEqual(self.store.submitted, [])

    def test_silence_without_an_answer_times_the_question_out(self):
        body = self.turn(question_order=1, kind="timeout").get_json()
        self.assertEqual(body["action"], "next")
        self.assertTrue(self.store.submitted[0]["timed_out"])

    def test_silence_after_a_first_answer_keeps_that_answer(self):
        self.store.messages.append({"id": 1, "question_order": 1, "role": "candidate", "kind": "answer", "content": "Partial answer."})
        self.store.messages.append({"id": 2, "question_order": 1, "role": "interviewer", "kind": "follow_up", "content": "Why?"})
        self.turn(question_order=1, kind="timeout")
        self.assertFalse(self.store.submitted[0]["timed_out"])
        self.assertEqual(self.store.submitted[0]["answer"], "Partial answer.")

    def test_last_answer_opens_the_candidates_questions_then_finishes(self):
        self.store.details[0]["answer"] = "Saved."
        self.ai_replies += [
            {"intent": "answer", "decision": "next", "reply": "Great."},
            {"reply": "We look for clear thinking. Anything else?", "done": False},
            {"reply": "Thank you, Priya!", "done": True},
        ]
        closing = self.turn(question_order=2, message="Final answer.").get_json()
        self.assertEqual(closing["action"], "closing")
        self.assertFalse(closing["done"])
        self.assertIn(convo.CLOSING_INVITE, closing["reply"])
        asked = self.turn(message="What do you look for in candidates?").get_json()
        self.assertEqual(asked["action"], "closing")
        done = self.turn(message="No, that's all.").get_json()
        self.assertEqual(done["action"], "done")
        self.assertTrue(done["done"])

    def test_exit_with_nothing_answered_is_refused_so_the_plain_exit_runs(self):
        response = self.turn(kind="finish")
        self.assertEqual(response.status_code, 409)
        self.assertTrue(response.get_json()["nothing_answered"])
        self.assertEqual(self.store.interview["num_questions"], 2)

    def test_asking_to_wrap_up_ends_with_the_current_answer_scored(self):
        self.store.messages.append({"id": 1, "question_order": 1, "role": "candidate", "kind": "answer", "content": "JSON mostly."})
        self.store.messages.append({"id": 2, "question_order": 1, "role": "interviewer", "kind": "follow_up", "content": "Why JSON over XML?"})
        body = self.turn(question_order=1, message="Can you wrap up the interview and give me a score?").get_json()
        self.assertEqual(body["action"], "done")
        self.assertTrue(body["done"])
        self.assertEqual(self.store.interview["num_questions"], 1)
        self.assertEqual(len(self.store.submitted), 1)
        self.assertIn("JSON mostly.", self.store.submitted[0]["answer"])
        self.assertNotIn("wrap up", self.store.submitted[0]["answer"])
        self.assertEqual(self.store.messages[-1]["kind"], "goodbye")

    def test_wrap_up_on_an_unanswered_question_keeps_it_marked_skipped(self):
        self.store.details[0]["answer"] = "Answered first."
        self.store.messages.append({"id": 1, "question_order": 2, "role": "interviewer", "kind": "question", "content": "Main question 2?"})
        body = self.turn(question_order=2, message="Let's end here please.").get_json()
        self.assertEqual(body["action"], "done")
        self.assertEqual(self.store.submitted, [])
        self.assertEqual(self.store.interview["num_questions"], 1)
        self.assertTrue(self.store.details[1]["skipped"])

    def test_the_ai_recognises_other_ways_of_asking_to_finish(self):
        self.store.details[0]["answer"] = "Answered first."
        self.ai_replies.append({"intent": "wrap_up", "decision": "stay", "reply": "Let's finish first."})
        body = self.turn(question_order=2, message="I think I am done for today.").get_json()
        self.assertEqual(body["action"], "done")
        self.assertEqual(body["reply"], convo.WRAP_UP_GOODBYE)

    def test_wrap_up_before_any_answer_asks_for_one_first(self):
        body = self.turn(question_order=1, message="Can we wrap it up?").get_json()
        self.assertEqual(body["action"], "stay")
        self.assertEqual(body["reply"], convo.WRAP_UP_NOTHING)
        self.assertEqual(self.store.interview["num_questions"], 2)

    def test_exit_button_wraps_up_after_an_answer(self):
        self.store.details[0]["answer"] = "Answered first."
        body = self.turn(kind="finish", question_order=2).get_json()
        self.assertEqual(body["action"], "done")
        self.assertTrue(self.store.details[1]["skipped"])

    def test_standard_interviews_are_refused(self):
        self.store.interview["interview_style"] = "standard"
        response = self.turn(question_order=1, message="Hi")
        self.assertEqual(response.status_code, 409)

    def test_asking_if_the_answer_was_right_moves_on_after_answering(self):
        self.store.messages.append({"id": 1, "question_order": 1, "role": "candidate", "kind": "answer", "content": "Lists are ordered."})
        self.ai_replies.append({"intent": "question", "decision": "next", "reply": "Feedback comes in your report. Let's move on."})
        body = self.turn(question_order=1, message="Is my answer correct? Please explain the answer.").get_json()
        self.assertEqual(body["action"], "next")
        self.assertEqual(self.store.submitted[0]["answer"], "Lists are ordered.")
        kinds = [(m["role"], m["kind"]) for m in self.store.messages]
        self.assertIn(("candidate", "candidate_question"), kinds)

    def test_repeated_non_answers_after_an_answer_cannot_trap_the_interview(self):
        self.store.messages += [
            {"id": 1, "question_order": 1, "role": "candidate", "kind": "answer", "content": "Lists are ordered."},
            {"id": 2, "question_order": 1, "role": "candidate", "kind": "candidate_question", "content": "Is that right?"},
            {"id": 3, "question_order": 1, "role": "interviewer", "kind": "clarification", "content": "Why does order matter?"},
        ]
        self.ai_replies.append({"intent": "question", "decision": "stay", "reply": "Why does order matter?"})
        body = self.turn(question_order=1, message="Please tell me the answer.").get_json()
        self.assertEqual(body["action"], "next")
        self.assertNotIn("Why does order matter", body["reply"])
        self.assertEqual(len(self.store.submitted), 1)

    def test_a_question_before_answering_still_stays(self):
        self.ai_replies.append({"intent": "question", "decision": "next", "reply": "It means the sequence is kept."})
        body = self.turn(question_order=1, message="What do you mean by ordered?").get_json()
        self.assertEqual(body["action"], "stay")
        self.assertEqual(self.store.submitted, [])

    def test_messages_endpoint_reports_phase_and_history(self):
        self.store.messages.append({"id": 1, "question_order": 1, "role": "interviewer", "kind": "question", "content": "Main question 1?"})
        body = self.client.get("/api/interview_messages/7").get_json()
        self.assertEqual(body["interview_style"], "conversational")
        self.assertEqual(body["phase"], "question")
        self.assertEqual(body["messages"][0]["content"], "Main question 1?")



class CombinedAnswerTests(unittest.TestCase):
    def test_clarifying_questions_are_left_out(self):
        rows = [
            {"question_order": 1, "role": "candidate", "kind": "candidate_question", "content": "Hint?"},
            {"question_order": 1, "role": "interviewer", "kind": "clarification", "content": "Think of scope."},
            {"question_order": 1, "role": "candidate", "kind": "answer", "content": "First."},
            {"question_order": 1, "role": "interviewer", "kind": "follow_up", "content": "Why?"},
            {"question_order": 2, "role": "candidate", "kind": "answer", "content": "Other question."},
        ]
        self.assertEqual(
            convo.combined_answer(rows, 1, latest_answer="Because."),
            "First.\n\nFollow-up question: Why?\nAnswer: Because.",
        )


if __name__ == "__main__":
    unittest.main()


class ConversationScoringTests(unittest.TestCase):
    def test_the_final_scorer_gets_the_whole_conversation(self):
        from ai.answer_evaluation import evaluate_interview
        seen = {}

        def chat_fn(messages, json_mode=True):
            seen["system"], seen["user"] = messages[0]["content"], messages[1]["content"]
            return ('{"overall_score": 7, "technical_accuracy": 7, "communication_clarity": 8, "confidence": 6,'
                    '"strengths": ["a", "b"], "weaknesses": ["c", "d"], "feedback": "Good."}')

        evaluate_interview("technical", "Python", "beginner",
                           [{"question": "What is a list?", "answer": "Ordered."}], chat_fn=chat_fn,
                           conversation=[{"speaker": "Interviewer", "text": "What is a list?"},
                                         {"speaker": "Candidate", "text": "Ordered."},
                                         {"speaker": "Interviewer", "text": "Why does order matter?"},
                                         {"speaker": "Candidate", "text": "Indexes stay stable."}])
        self.assertIn("CONVERSATIONAL interview", seen["system"])
        self.assertIn("Candidate: Indexes stay stable.", seen["user"])

    def test_a_standard_interview_prompt_is_unchanged(self):
        from ai.answer_evaluation import evaluate_interview
        seen = {}

        def chat_fn(messages, json_mode=True):
            seen["system"], seen["user"] = messages[0]["content"], messages[1]["content"]
            return ('{"overall_score": 7, "technical_accuracy": 7, "communication_clarity": 8, "confidence": 6,'
                    '"strengths": ["a", "b"], "weaknesses": ["c", "d"], "feedback": "Good."}')

        evaluate_interview("technical", "Python", "beginner", [{"question": "Q", "answer": "A"}], chat_fn=chat_fn)
        self.assertNotIn("CONVERSATIONAL", seen["system"])
        self.assertNotIn("Full conversation", seen["user"])
