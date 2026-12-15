import httpx
from unittest.mock import Mock

from app.services import groq_speaking


def test_transcribe_retries_on_connect_error_and_connect_timeout(app, monkeypatch):
    app.config["OPENAI_API_KEY"] = "sk-test"
    req = httpx.Request("POST", "https://api.openai.com/v1/audio/transcriptions")
    ok_resp = httpx.Response(200, json={"text": "I went to the office."}, request=req)

    post = Mock(
        side_effect=[
            httpx.ConnectError("[WinError 10054] An existing connection was forcibly closed by the remote host"),
            httpx.ConnectTimeout("_ssl.c:993: The handshake operation timed out"),
            ok_resp,
        ]
    )
    monkeypatch.setattr(groq_speaking.httpx, "post", post)
    monkeypatch.setattr(groq_speaking.time, "sleep", lambda _s: None)

    with app.app_context():
        transcript = groq_speaking.transcribe_speaking_audio(b"\x1a\x45audio", "ans.webm", "audio/webm")

    assert transcript == "I went to the office."
    assert post.call_count == 3


def test_transcribe_retries_on_write_timeout(app, monkeypatch):
    app.config["OPENAI_API_KEY"] = "sk-test"
    req = httpx.Request("POST", "https://api.openai.com/v1/audio/transcriptions")
    ok_resp = httpx.Response(200, json={"text": "Yesterday I went to the office."}, request=req)

    post = Mock(
        side_effect=[
            httpx.WriteTimeout("The write operation timed out"),
            ok_resp,
        ]
    )
    monkeypatch.setattr(groq_speaking.httpx, "post", post)
    monkeypatch.setattr(groq_speaking.time, "sleep", lambda _s: None)

    with app.app_context():
        transcript = groq_speaking.transcribe_speaking_audio(b"\x1a\x45audio", "ans.webm", "audio/webm")

    assert transcript == "Yesterday I went to the office."
    assert post.call_count == 2
