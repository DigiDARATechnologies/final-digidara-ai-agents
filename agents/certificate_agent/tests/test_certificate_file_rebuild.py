"""A certificate whose PDF was lost (the container was replaced by a deploy)
is drawn again from its database record, keeping its original issue date."""
import os
import tempfile
import unittest
from datetime import datetime
from unittest.mock import MagicMock, patch

from cert_app.services import exam_service


def _record(file_path):
    return {
        "id": 7, "user_id": 3, "topic": "Python Full Stack Development",
        "score_percentage": 93.33, "certificate_number": "DDT-AI-2026-012",
        "recipient_name": "Sanjay M", "account_name": "Sanjay M",
        "file_path": file_path, "issued_at": datetime(2026, 9, 28, 6, 39, 23),
    }


class TestCertificateFileRebuild(unittest.TestCase):
    @patch("cert_app.services.exam_service.get_connection")
    @patch("cert_app.services.exam_service.generate_certificate")
    @patch("cert_app.services.exam_service._get_owned_certificate")
    def test_missing_file_is_rebuilt_with_original_issue_date(self, owned, generate, connection):
        owned.return_value = _record("certificates/cert_DDT-AI-2026-012.pdf")
        generate.return_value = "certificates/cert_DDT-AI-2026-012.pdf"
        connection.return_value = MagicMock()

        result = exam_service.ensure_certificate_file(3, 7)

        args, kwargs = generate.call_args
        self.assertEqual(args[0], "Sanjay M")
        self.assertEqual(args[3], "DDT-AI-2026-012")
        self.assertEqual(kwargs["issued_at"], datetime(2026, 9, 28, 6, 39, 23))
        self.assertEqual(result["file_path"], "certificates/cert_DDT-AI-2026-012.pdf")
        sql, params = connection.return_value.cursor.return_value.execute.call_args[0]
        self.assertIn("UPDATE certificates SET file_path", sql)
        self.assertEqual(params[1:], (7, 3))

    @patch("cert_app.services.exam_service.generate_certificate")
    @patch("cert_app.services.exam_service._get_owned_certificate")
    def test_existing_file_is_served_as_is(self, owned, generate):
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as handle:
            path = handle.name
        try:
            owned.return_value = _record(path)
            self.assertEqual(exam_service.ensure_certificate_file(3, 7)["file_path"], path)
            generate.assert_not_called()
        finally:
            os.remove(path)

    def test_generator_prints_the_given_issue_date(self):
        from cert_app.services import certificate_generator as gen

        drawn = []
        with patch.object(gen, "_centered_text", lambda draw, y, text, *a, **k: drawn.append(text)):
            image = gen._render_certificate_image("Sanjay M", "Python", 93.3, "DDT-AI-2026-012",
                                                  issued_at=datetime(2026, 9, 28))
        self.assertIsNotNone(image)
        self.assertIn("Date of Issue:  28th Sep 2026", drawn)


if __name__ == "__main__":
    unittest.main()
