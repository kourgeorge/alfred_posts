import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

DEPLOY = Path(__file__).resolve().parent.parent / "deploy"


def read(name):
    return (DEPLOY / name).read_text()


class DeployFilesTest(unittest.TestCase):
    def test_timer_schedule(self):
        self.assertIn("OnCalendar=*:07,37", read("alfred-runner.timer"))

    def test_runner_service_template(self):
        text = read("alfred-runner.service")
        self.assertIn("Type=oneshot", text)
        self.assertIn("EnvironmentFile=@ENV_FILE@", text)
        self.assertIn("TimeoutStartSec=15min", text)
        self.assertIn("flock -n", text)
        self.assertIn("-m studio.runner", text)

    def test_web_service_template(self):
        text = read("alfred-web.service")
        self.assertIn("EnvironmentFile=@ENV_FILE@", text)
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
        for name in ("deploy.sh", "backup.sh", "install.sh"):
            result = subprocess.run(["bash", "-n", str(DEPLOY / name)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)

    def test_deploy_script_points_site_at_local_server_after_build(self):
        code = [l.strip() for l in read("deploy.sh").splitlines() if not l.strip().startswith("#")]
        build = code.index("npm run build")
        self.assertIn("node web/use-local-config.mjs", code[build + 1:])

    def test_deploy_script_has_no_sudo_call_or_python313(self):
        text = read("deploy.sh")
        code = [l for l in text.splitlines() if not l.strip().startswith(("#", "echo"))]
        self.assertFalse([l for l in code if "sudo" in l])
        self.assertFalse([l for l in code if "python3.13" in l])
        self.assertIn("sudo systemctl restart alfred-web.service", text)


class InstallScriptTest(unittest.TestCase):
    def run_install(self, home, **extra):
        env = {
            "PATH": os.environ["PATH"],
            "HOME": str(home),
            "ALFRED_USER": "george",
            "ALFRED_OUT_DIR": str(home / "gen"),
            "ALFRED_GATEWAY_IP": "192.168.1.50",
            # Keep the folders it makes inside the temp folder, not the real repo.
            "ALFRED_STATE_DIR": str(home / "alfred-state"),
            "ALFRED_BACKUP_DIR": str(home / "alfred-backups"),
            "ALFRED_ENV_FILE": str(home / "alfred-config" / "studio.env"),
            **extra,
        }
        result = subprocess.run(["bash", str(DEPLOY / "install.sh")], capture_output=True, text=True, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def test_no_settings_stays_inside_repo(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = Path(tmp) / "app"
            shutil.copytree(DEPLOY, app / "deploy")
            home = Path(tmp) / "home"
            home.mkdir()
            env = {"PATH": os.environ["PATH"], "HOME": str(home)}
            result = subprocess.run(["bash", str(app / "deploy" / "install.sh")], capture_output=True, text=True, env=env)
            self.assertEqual(result.returncode, 0, result.stderr)
            gen = app / "secrets" / "generated"
            for name in ("alfred-web.service", "alfred-runner.service", "alfred-backup.service"):
                text = (gen / name).read_text()
                paths = re.findall(r"(?<![\w.])/(?:[\w.-]+/)*[\w.-]+", text)
                for p in paths:
                    if p.startswith(("/usr/bin/", "/bin/")) or p == "/usr/bin/flock":
                        continue
                    self.assertTrue(p.startswith(str(app)), f"{name}: {p} is outside the repo")
            web = (gen / "alfred-web.service").read_text()
            runner = (gen / "alfred-runner.service").read_text()
            self.assertIn(f"EnvironmentFile={app}/secrets/studio.env", web)
            self.assertIn(f"STUDIO_STATE_DIR={app}/data", web)
            self.assertIn(f"flock -n {app}/data/runner.lock {app}/venv/bin/python", runner)
            self.assertIn(f"BACKUP_DIR={app}/data/backups", (gen / "alfred-backup.service").read_text())
            nginx = (gen / "nginx-alfred.conf").read_text()
            self.assertNotIn("real_ip", nginx)
            self.assertNotIn("set_real_ip_from", nginx)
            self.assertNotIn("@", nginx)
            self.assertEqual(list(home.iterdir()), [])

    def test_gitignore_lists_local_folders(self):
        lines = (DEPLOY.parent / ".gitignore").read_text().splitlines()
        for entry in ("secrets/", "data/", "venv/"):
            self.assertIn(entry, lines)

    def test_nginx_trusts_only_gateway(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.run_install(Path(tmp))
            nginx = (Path(tmp) / "gen" / "nginx-alfred.conf").read_text()
            self.assertIn("set_real_ip_from 192.168.1.50;", nginx)
            self.assertIn("real_ip_header X-Forwarded-For;", nginx)
            self.assertIn("real_ip_recursive on;", nginx)
            self.assertNotIn("@GATEWAY_IP@", nginx)
            self.assertNotIn("certbot", nginx.lower())

    def test_default_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            stdout = self.run_install(
                home,
                ALFRED_VENV_DIR=f"{home}/alfred-venv",
                ALFRED_STATE_DIR=f"{home}/alfred-state",
                ALFRED_ENV_FILE=f"{home}/alfred-config/studio.env",
                ALFRED_BACKUP_DIR=f"{home}/alfred-backups",
                ALFRED_LOCK_FILE=f"{home}/alfred-runner.lock",
            )
            gen = home / "gen"
            web = (gen / "alfred-web.service").read_text()
            runner = (gen / "alfred-runner.service").read_text()
            backup = (gen / "alfred-backup.service").read_text()
            nginx = (gen / "nginx-alfred.conf").read_text()
            app = str(DEPLOY.parent)
            for text in (web, runner, backup):
                self.assertIn("User=george", text)
                self.assertNotIn("@", text)
                self.assertIn(f"EnvironmentFile={home}/alfred-config/studio.env", text)
                self.assertIn(f"STUDIO_STATE_DIR={home}/alfred-state", text)
                self.assertNotIn("/opt/alfred", text)
            self.assertIn(f"WorkingDirectory={app}", web)
            self.assertIn(f"STUDIO_PYTHON={home}/alfred-venv/bin/python", web)
            self.assertIn(f"flock -n {home}/alfred-runner.lock {home}/alfred-venv/bin/python -m studio.runner", runner)
            self.assertIn(f"BACKUP_DIR={home}/alfred-backups", backup)
            self.assertIn(f"ExecStart={app}/deploy/backup.sh", backup)
            self.assertIn(f"root {app}/dist;", nginx)
            self.assertNotIn("@APP_DIR@", nginx)
            self.assertIn("OnCalendar=*:07,37", (gen / "alfred-runner.timer").read_text())
            self.assertIn("sudo systemctl daemon-reload", stdout)
            self.assertTrue((home / "alfred-state").is_dir())

    def test_custom_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            self.run_install(
                home,
                ALFRED_USER="bob",
                ALFRED_APP_DIR="/srv/app",
                ALFRED_VENV_DIR="/srv/venv",
                ALFRED_STATE_DIR=str(home / "st"),
                ALFRED_LOCK_FILE="/srv/x.lock",
            )
            runner = (home / "gen" / "alfred-runner.service").read_text()
            self.assertIn("User=bob", runner)
            self.assertIn("WorkingDirectory=/srv/app", runner)
            self.assertIn("flock -n /srv/x.lock /srv/venv/bin/python", runner)

    def test_no_secret_values_in_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.run_install(Path(tmp))
            for path in (Path(tmp) / "gen").iterdir():
                self.assertNotRegex(path.read_text(), r"(sk-[A-Za-z0-9]{10,}|EAA[A-Za-z0-9]{20,})")

    def test_env_example_lists_every_key_name_the_code_reads(self):
        import re
        root = DEPLOY.parent
        names = set()
        for folder, suffixes in (("local", {".js"}), ("studio", {".py"})):
            for path in (root / folder).rglob("*"):
                if path.suffix in suffixes and "node_modules" not in path.parts:
                    names |= set(re.findall(r"\b[A-Z][A-Z0-9_]*_KEY\b", path.read_text()))
        names.add("GOOGLE_SERVICE_ACCOUNT_FILE")
        listed = {line.split("=")[0] for line in read("studio.env.example").splitlines() if "=" in line}
        self.assertIn("STUDIO_SETTINGS_KEY", names)
        self.assertEqual(sorted(names - listed), [])
        self.assertNotIn("SETTINGS_KEY", listed)


if __name__ == "__main__":
    unittest.main()
