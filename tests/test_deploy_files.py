import re
import subprocess
import unittest
from pathlib import Path

DEPLOY = Path(__file__).resolve().parent.parent / "deploy"


def read(name):
    return (DEPLOY / name).read_text()


class DeployFilesTest(unittest.TestCase):
    def test_timer_schedule(self):
        self.assertIn("OnCalendar=*:07,37", read("alfred-runner.timer"))

    def test_runner_service(self):
        text = read("alfred-runner.service")
        self.assertIn("Type=oneshot", text)
        self.assertIn("EnvironmentFile=/etc/alfred/studio.env", text)
        self.assertIn("TimeoutStartSec=15min", text)
        self.assertIn("flock -n", text)
        self.assertIn("-m studio.runner", text)

    def test_web_service(self):
        text = read("alfred-web.service")
        self.assertIn("EnvironmentFile=/etc/alfred/studio.env", text)
        self.assertIn("local/server.js", text)

    def test_nginx(self):
        text = read("nginx-alfred.conf")
        for part in ("/api/", "/media/", "/telegram/webhook", "X-Forwarded-For", "127.0.0.1:8787", "dist"):
            self.assertIn(part, text)

    def test_no_secret_values(self):
        for path in DEPLOY.iterdir():
            for number, line in enumerate(path.read_text().splitlines(), 1):
                if path.name == "studio.env.example":
                    if line.strip() and not line.startswith("#"):
                        name, _, value = line.partition("=")
                        self.assertRegex(name, r"^[A-Z0-9_]+$")
                        self.assertEqual(value, "", f"{path.name}:{number} has a value")
                self.assertNotRegex(line, r"(sk-[A-Za-z0-9]{10,}|EAA[A-Za-z0-9]{20,}|\d{8,}:[A-Za-z0-9_-]{30,})")

    def test_scripts_parse(self):
        for name in ("deploy.sh", "backup.sh"):
            result = subprocess.run(["bash", "-n", str(DEPLOY / name)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(re.search(r"python3\.13", read("deploy.sh")))


if __name__ == "__main__":
    unittest.main()
