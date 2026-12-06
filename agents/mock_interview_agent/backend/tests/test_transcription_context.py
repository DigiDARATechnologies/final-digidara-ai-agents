import unittest
import os
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

os.environ.setdefault("OPENAI_API_KEY", "test-key")

from ai import chat_client


class TranscriptionContextTests(unittest.TestCase):
    def test_python_question_context_is_sent_to_openai_prompt(self):
        create = Mock(return_value="A tuple in Python is an immutable collection.")
        fake_client = SimpleNamespace(
            audio=SimpleNamespace(
                transcriptions=SimpleNamespace(create=create)
            )
        )

        with patch.object(chat_client, "client", fake_client), patch.object(
            chat_client, "record_provider_usage"
        ):
            transcript = chat_client.transcribe_audio(
                BytesIO(b"audio"),
                "answer.webm",
                "technical",
                subject="Python",
                question="What is a tuple in Python?",
                content_type="audio/mp4; codecs=mp4a.40.2",
            )

        self.assertEqual(
            transcript,
            "A tuple in Python is an immutable collection.",
        )
        options = create.call_args.kwargs
        self.assertIn("Technical interview about Python", options["prompt"])
        self.assertIn("What is a tuple in Python?", options["prompt"])
        self.assertIn("tuple", options["prompt"])
        self.assertEqual(options["model"], "gpt-4o-mini-transcribe")
        self.assertEqual(options["file"][0], "answer.webm")
        self.assertEqual(options["file"][2], "audio/mp4")
        self.assertEqual(create.call_count, 1)

    def test_missing_context_omits_prompt_without_failing(self):
        create = Mock(return_value=SimpleNamespace(text="Fallback transcript"))
        fake_client = SimpleNamespace(
            audio=SimpleNamespace(
                transcriptions=SimpleNamespace(create=create)
            )
        )

        with patch.object(chat_client, "client", fake_client), patch.object(
            chat_client, "record_provider_usage"
        ):
            transcript = chat_client.transcribe_audio(BytesIO(b"audio"))

        self.assertEqual(transcript, "Fallback transcript")
        self.assertNotIn("prompt", create.call_args.kwargs)
        self.assertEqual(create.call_count, 1)

    def test_custom_topic_uses_subject_and_question_without_keyword_call(self):
        prompt = chat_client.build_transcription_prompt(
            "technical",
            "Kubernetes Operators",
            "How does a reconciliation loop work?",
        )
        self.assertIn("Kubernetes Operators", prompt)
        self.assertIn("reconciliation loop", prompt)
        self.assertLess(len(prompt.split()), 120)

    def test_technical_prompt_contains_terms_misheard_in_real_reports(self):
        prompt = chat_client.build_transcription_prompt(
            "technical",
            "React",
            "Explain the component lifecycle and an API endpoint URL.",
        )
        for term in ("endpoint", "URL", "JSON", "JavaScript", "JSX", "HTML", "lifecycle"):
            self.assertIn(term, prompt)

    def test_proper_name_context_primes_transcription_without_inserting_unspoken_names(self):
        prompt = chat_client.build_transcription_prompt(
            "technical", "Python", candidate_name="Kiruthika Rao",
        )
        self.assertIn("candidate's name is Kiruthika Rao", prompt)
        self.assertIn("use that spelling only if the name is spoken", prompt)
        self.assertNotIn("Nehru", prompt)
        self.assertNotIn("Prithika", prompt)

    def test_introduction_prompt_preserves_tamil_english_and_proper_nouns(self):
        prompt = chat_client.build_transcription_prompt(
            "technical", "candidate self-introduction", candidate_name="Kiruthika Rao",
        )
        for instruction in (
            "English, Tamil, or Tamil-English mixed speech",
            "Tamil words in Tamil script",
            "English words in Latin script",
            "Preserve code-switching",
            "do not translate, transliterate, summarize",
            "village, town, city, district, state, school, college, employer",
            "Do not replace an unfamiliar name or place",
            "only if the name is spoken",
            "Optional recognition vocabulary, not facts about this candidate",
            "Nehru Memorial College; Puthanampatti; Kongunadu College",
            "spoken syllables and surrounding context support them",
            "Nehru and Nair are different names",
            "Do not force either example into the transcript",
            "Kongunadu and Kundaladu are different spellings",
        ):
            self.assertIn(instruction, prompt)

if __name__ == "__main__":
    unittest.main()
