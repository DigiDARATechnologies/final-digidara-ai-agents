import os
import unittest
from unittest.mock import patch

os.environ.setdefault("JWT_SECRET", "test-secret-key-for-orchestrator-unit-tests-only")

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth.verified import get_verified_user_id
from app.voice import tts
from app.voice.routes import router as voice_router

test_app = FastAPI()
test_app.include_router(voice_router)


class TestGdVoiceSelection(unittest.TestCase):
    def setUp(self):
        tts._cache.clear()

    def test_orchestrator_voice_validation_and_default(self):
        self.assertEqual(tts.resolve_voice(None), tts.VOICE)
        self.assertEqual(tts.resolve_voice(""), tts.VOICE)
        self.assertEqual(tts.resolve_voice("onyx"), "onyx")
        self.assertEqual(tts.resolve_voice("NOVA"), "nova")
        with self.assertRaises(tts.VoiceError) as ctx:
            tts.resolve_voice("invalid_voice_name")
        self.assertEqual(ctx.exception.status_code, 400)

    def test_orchestrator_cache_isolation_by_voice(self):
        k_onyx = tts._cache_key("Hello team.", "en", "onyx", "normal")
        k_nova = tts._cache_key("Hello team.", "en", "nova", "normal")
        self.assertNotEqual(k_onyx, k_nova)

        tts._remember(k_onyx, b"onyx-mp3", "Hello team.")
        self.assertEqual(tts.cached("Hello team.", "en", "nila", "normal", voice="onyx"), b"onyx-mp3")
        self.assertIsNone(tts.cached("Hello team.", "en", "nila", "normal", voice="nova"))

    def test_orchestrator_ticket_and_speak_forward_voice(self):
        seen_voices = []

        def fake_hedged_open(text, spoken_as, pace, voice=None):
            seen_voices.append(voice)

            class FakeResp:
                def close(self):
                    return None

            return FakeResp(), b"ID3-mp3", iter([])

        test_app.dependency_overrides[get_verified_user_id] = lambda: "test-user-1"
        try:
            with patch.dict(os.environ, {"OPENAI_API_KEY": "sk-test-12345"}), \
                 patch.object(tts, "_hedged_open", side_effect=fake_hedged_open), \
                 patch("app.voice.routes.auth_service.get_by_id", return_value=None), \
                 patch("app.voice.routes.auth_service.settle_tokens", return_value=None):
                client = TestClient(test_app)
                r_speak = client.post("/voice/speak", json={"text": "Arjun point.", "language": "en", "voice": "onyx"})
                self.assertEqual(r_speak.status_code, 200)
                self.assertEqual(seen_voices[-1], "onyx")

                r_ticket = client.post("/voice/ticket", json={"text": "Meera point.", "language": "en", "voice": "nova"})
                self.assertEqual(r_ticket.status_code, 200)
                r_stream = client.get(r_ticket.json()["url"])
                self.assertEqual(r_stream.status_code, 200)
                self.assertEqual(seen_voices[-1], "nova")

                r_bad = client.post("/voice/ticket", json={"text": "Bad voice.", "language": "en", "voice": "not_a_voice"})
                self.assertEqual(r_bad.status_code, 400)
        finally:
            test_app.dependency_overrides.pop(get_verified_user_id, None)


if __name__ == "__main__":
    unittest.main()
