from __future__ import annotations

import subprocess
from pathlib import Path

APP_NAME = "dotroute"
APP_TAGLINE = "AI-based last-mile delivery optimization powered by PyVRP"
BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
VENDOR_PYVRP_DIR = PROJECT_ROOT / "vendor" / "PyVRP"
INSTANCES_DIR = VENDOR_PYVRP_DIR / "instances"
TESTS_DATA_DIR = VENDOR_PYVRP_DIR / "tests" / "data"
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "dotroute.db"

DATA_DIR.mkdir(parents=True, exist_ok=True)


def get_vendor_pyvrp_info() -> dict[str, str | bool]:
    info: dict[str, str | bool] = {
        "repo_url": "https://github.com/PyVRP/PyVRP.git",
        "vendored": VENDOR_PYVRP_DIR.exists(),
        "path": str(VENDOR_PYVRP_DIR),
        "commit": "unknown",
        "commit_summary": "",
        "installed_version": "unknown",
        "instance_count": "0",
    }

    try:
        import importlib.metadata

        info["installed_version"] = importlib.metadata.version("pyvrp")
    except Exception:
        info["installed_version"] = "not-installed"

    if VENDOR_PYVRP_DIR.exists():
        try:
            res = subprocess.run(
                ["git", "-C", str(VENDOR_PYVRP_DIR), "log", "-1", "--format=%h|%s"],
                capture_output=True,
                text=True,
                timeout=3,
                check=False,
            )
            if res.returncode == 0 and "|" in res.stdout:
                h, msg = res.stdout.strip().split("|", 1)
                info["commit"] = h
                info["commit_summary"] = msg
        except Exception:
            pass

        vrp_files = list(TESTS_DATA_DIR.glob("*.vrp")) + list(TESTS_DATA_DIR.glob("*.txt"))
        if INSTANCES_DIR.exists():
            vrp_files += list(INSTANCES_DIR.glob("*.vrp"))
        info["instance_count"] = str(len(vrp_files))

    return info
