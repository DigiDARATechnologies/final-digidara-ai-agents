"""The certificate assistant answers questions about the learner's own
certificates ("what name is on it?") and understands a message in the middle
of a task, instead of fixed replies."""
import unittest
from datetime import datetime
from unittest.mock import MagicMock, patch

from cert_app.services import certificate_concierge, exam_service

FACTS = [
    {"id": 2, "course": "Python Full Stack Development", "score_percentage": 93.33,
     "certificate_number": "DDT-AI-2026-012", "printed_name": "SANJAY M", "issued_on": "28 Sep 2026"},
    {"id": 3, "course": "Python Full Stack Development", "score_percentage": 76.67,
     "certificate_number": "DDT-AI-2026-013", "printed_name": "SANJAY M", "issued_on": "29 Sep 2026"},
]


def _llm_returning(content):
    llm = MagicMock()
    llm.invoke.return_value = MagicMock(content=content)
    return llm


class TestCertificateConcierge(unittest.TestCase):
    @patch("cert_app.services.certificate_concierge.record_llm_usage")
    @patch("cert_app.services.certificate_concierge.ChatOpenAI")
    def test_question_in_email_step_is_answered_from_the_records(self, chat, _usage):
        chat.return_value = _llm_returning(
            '{"intent":"question","reply":"The name on it is SANJAY M. Which email should I send it to?"}')
        result = certificate_concierge.interpret_certificate_request(
            "what name is on that certificate?", "email_step", FACTS, 2)

        self.assertEqual(result["intent"], "question")
        self.assertIn("SANJAY M", result["reply"])
        prompt = chat.return_value.invoke.call_args[0][0]
        self.assertIn('"printed_name": "SANJAY M"', prompt)
        self.assertIn('Selected certificate: {"id": 2', prompt)
        self.assertIn("the email address to send the certificate to", prompt)

    @patch("cert_app.services.certificate_concierge.record_llm_usage")
    @patch("cert_app.services.certificate_concierge.ChatOpenAI")
    def test_each_phase_accepts_only_its_own_intents(self, chat, _usage):
        chat.return_value = _llm_returning('{"intent":"provide_value"}')
        self.assertEqual(
            certificate_concierge.interpret_certificate_request("me@x.com please", "email_step", FACTS, 2)["intent"],
            "provide_value")
        # provide_value means nothing outside a task step: it falls back to unknown.
        self.assertEqual(
            certificate_concierge.interpret_certificate_request("hello", "request", FACTS)["intent"], "unknown")

        chat.return_value = _llm_returning('{"intent":"question","reply":"You have two certificates."}')
        self.assertEqual(
            certificate_concierge.interpret_certificate_request("how many do I have", "request", FACTS)["intent"],
            "question")
        self.assertEqual(
            certificate_concierge.interpret_certificate_request("which name?", "email_confirmation", FACTS, 2)["intent"],
            "question")

    @patch("cert_app.services.certificate_concierge.ChatOpenAI", side_effect=RuntimeError("down"))
    def test_unreachable_model_falls_back_to_unknown(self, _chat):
        result = certificate_concierge.interpret_certificate_request("what name?", "email_step", FACTS, 2)
        self.assertEqual(result["intent"], "unknown")

    @patch("cert_app.services.exam_service.get_connection")
    def test_certificate_facts_show_the_name_as_printed(self, connection):
        cursor = connection.return_value.cursor.return_value
        cursor.fetchall.return_value = [
            {"id": 2, "topic": "Python", "score_percentage": 93.33, "certificate_number": "N-1",
             "recipient_name": "Sanjay M", "account_name": "Sanjay M", "issued_at": datetime(2026, 9, 28)},
            {"id": 3, "topic": "Python", "score_percentage": 80, "certificate_number": "N-2",
             "recipient_name": None, "account_name": "Sanjay Kumar", "issued_at": datetime(2026, 9, 27)},
        ]
        facts = exam_service.certificate_facts(7)

        self.assertEqual(cursor.execute.call_args[0][1], (7,))
        self.assertEqual(facts[0]["printed_name"], "SANJAY M")
        self.assertEqual(facts[0]["issued_on"], "28 Sep 2026")
        # No recipient name stored: it was issued in the account name.
        self.assertEqual(facts[1]["printed_name"], "SANJAY KUMAR")


if __name__ == "__main__":
    unittest.main()
