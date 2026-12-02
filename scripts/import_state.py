#!/usr/bin/env python3
"""One-time import of the old `studio-state` GitHub branch into the server's state folder.

Usage:
  STUDIO_STATE_DIR=/var/lib/alfred/state python3 scripts/import_state.py /tmp/state-src
  python3 scripts/import_state.py --dry-run /tmp/state-src
  python3 scripts/import_state.py --force /tmp/state-src     # target already has state.json

SOURCE is a local checkout of the branch, or a git remote URL (it is cloned
into a temporary folder that is deleted afterwards). Files are copied byte for
byte, so the 2 MiB part files of uploads/ and media/ keep their names. Nothing
from state.json or the file contents is printed.
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from studio.store import FILE, FileStore  # noqa: E402


def source_files(src):
    """All files of the checkout as relative paths, leaving out git's own folder."""
    found = []
    for path in sorted(src.rglob("*")):
        rel = path.relative_to(src)
        if ".git" in rel.parts or not path.is_file() or path.is_symlink():
            continue
        found.append(rel)
    return found


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def summary(files, src):
    groups = {}
    for rel in files:
        key = rel.parts[0] if len(rel.parts) > 1 else "(top level)"
        groups[key] = groups.get(key, 0) + 1
    size = sum((src / rel).stat().st_size for rel in files)
    return groups, size


def backup(target):
    if not target.exists() or not any(target.iterdir()):
        return None
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    dest = target.parent / f"{target.name}.backup-{stamp}"
    n = 1
    while dest.exists():
        n += 1
        dest = target.parent / f"{target.name}.backup-{stamp}-{n}"
    shutil.copytree(target, dest, symlinks=True)
    os.chmod(dest, 0o700)
    return dest


def copy_all(src, files, target):
    target.mkdir(parents=True, exist_ok=True)
    os.chmod(target, 0o700)
    for rel in files:
        out = target / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        tmp = out.with_name(".tmp-import-" + out.name)
        shutil.copyfile(src / rel, tmp)
        os.chmod(tmp, 0o600)
        os.replace(tmp, out)


def verify(src, files, target):
    """Return a list of problems (empty when all is fine)."""
    problems = []
    for rel in files:
        out = target / rel
        if not out.is_file():
            problems.append(f"missing file: {rel}")
        elif digest(out) != digest(src / rel):
            problems.append(f"file differs: {rel}")
    try:
        state, _ = FileStore(target).read()
        drafts = state.get("drafts", [])
        if not isinstance(drafts, list):
            raise ValueError("drafts is not a list")
    except Exception as exc:
        problems.append(f"state.json does not load through FileStore ({type(exc).__name__})")
        return problems
    for draft in drafts:
        if not isinstance(draft, dict):
            continue
        if draft.get("has_preview") and not draft.get("preview"):
            if not (target / "previews" / f"{draft.get('id')}.jpg").is_file():
                problems.append(f"draft {draft.get('id')}: preview file is missing")
    for kind in ("uploads", "media"):
        base = target / kind
        for manifest in sorted(base.glob("*/manifest.json")) if base.is_dir() else []:
            try:
                parts = int(json.loads(manifest.read_text())["parts"])
            except Exception:
                problems.append(f"{kind}/{manifest.parent.name}: manifest is unreadable")
                continue
            for i in range(parts):
                if not (manifest.parent / f"part-{i:02d}.bin").is_file():
                    problems.append(f"{kind}/{manifest.parent.name}: part {i} is missing")
    return problems


def run(source, state_dir, dry_run=False, force=False, out=print):
    clone = None
    try:
        if Path(source).is_dir():
            src = Path(source)
        else:
            clone = Path(tempfile.mkdtemp(prefix="state-src-"))
            result = subprocess.run(["git", "clone", "--quiet", "--branch", "studio-state",
                                     "--single-branch", source, str(clone / "src")],
                                    capture_output=True, text=True)
            if result.returncode:
                out("Could not clone the studio-state branch. Check the address and your access.")
                return 1
            src = clone / "src"
        files = source_files(src)
        if Path(FILE) not in files:
            out(f"The source has no {FILE}. Is it the studio-state branch?")
            return 1
        target = Path(state_dir)
        groups, size = summary(files, src)
        out(f"Source: {len(files)} files, {size} bytes")
        for name in sorted(groups):
            out(f"  {name}: {groups[name]} files")
        if dry_run:
            out(f"Dry run: would copy these files into {target}. Nothing was changed.")
            if (target / FILE).exists():
                out("Note: the target already has a state.json; a real run needs --force.")
            return 0
        if (target / FILE).exists() and not force:
            out(f"{target} already has a state.json. Nothing was changed. Use --force to replace it "
                "(a backup is made first).")
            return 1
        saved = backup(target)
        if saved:
            out(f"Backup of the old target: {saved}")
        copy_all(src, files, target)
        problems = verify(src, files, target)
        if problems:
            out("Import finished, but the check found problems:")
            for p in problems:
                out("  - " + p)
            return 2
        out(f"Copied {len(files)} files into {target}. Check passed: every file matches, "
            "state.json loads, and every draft preview and upload part exists.")
        return 0
    finally:
        if clone:
            shutil.rmtree(clone, ignore_errors=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", help="local checkout of the studio-state branch, or a git remote URL")
    parser.add_argument("--dry-run", action="store_true", help="show what would be copied, change nothing")
    parser.add_argument("--force", action="store_true", help="allow replacing an existing state.json (backup first)")
    parser.add_argument("--state-dir", default=os.environ.get("STUDIO_STATE_DIR"),
                        help="target folder (default: $STUDIO_STATE_DIR)")
    args = parser.parse_args(argv)
    if not args.state_dir:
        parser.error("set STUDIO_STATE_DIR or pass --state-dir")
    return run(args.source, args.state_dir, args.dry_run, args.force)


if __name__ == "__main__":
    sys.exit(main())
