import unittest

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import cloudflare_moondream_backend as backend


def envelope(answer="Une chaussure visible.", caption=None, finish="stop", neurons=12.5):
    return {"success": True, "result": {"result": {
        "answer": answer, "caption": caption, "finish_reason": finish,
        "metrics": {"input_tokens": 20, "output_tokens": 5}},
        "usage": {"neurons": neurons, "total_tokens": 25}}}


class CloudflareResponseTests(unittest.TestCase):
    def test_reads_nested_answer_and_usage(self):
        got = backend.interpret_response(200, envelope())
        self.assertTrue(got["success"])
        self.assertEqual(got["text"], "Une chaussure visible.")
        self.assertEqual(got["neurons_used"], 12.5)
        self.assertEqual(got["tokens_used"], 25)

    def test_reads_caption_field(self):
        got = backend.interpret_response(200, envelope(answer=None, caption="Chaussure."), "caption")
        self.assertTrue(got["success"])
        self.assertEqual(got["text"], "Chaussure.")

    def test_distinguishes_empty_response(self):
        got = backend.interpret_response(200, envelope(answer=""))
        self.assertFalse(got["success"])
        self.assertEqual(got["result_status"], "empty_response")

    def test_distinguishes_interrupted_generation(self):
        got = backend.interpret_response(200, envelope(finish="length"))
        self.assertFalse(got["success"])
        self.assertEqual(got["result_status"], "interrupted")

    def test_distinguishes_bad_format(self):
        got = backend.interpret_response(400, {"errors": [{"message": "bad input"}]})
        self.assertFalse(got["success"])
        self.assertEqual(got["result_status"], "format_error")

    def test_distinguishes_generation_error(self):
        got = backend.interpret_response(500, {"success": False, "errors": [{"message": "failed"}]})
        self.assertFalse(got["success"])
        self.assertEqual(got["result_status"], "generation_error")


if __name__ == "__main__":
    unittest.main()

