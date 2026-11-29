"""The studio workflow template must pass the base URL secret to the worker."""
import unittest
from pathlib import Path

WORKFLOW = Path(__file__).resolve().parent.parent / "deployment" / "studio.yml"


class WorkflowEnvTest(unittest.TestCase):
    def test_passes_openai_base_url(self):
        text = WORKFLOW.read_text()
        self.assertIn("OPENAI_BASE_URL: ${{ secrets.OPENAI_BASE_URL }}", text)


if __name__ == "__main__":
    unittest.main()
