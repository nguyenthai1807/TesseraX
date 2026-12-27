"""Vercel entry point: serves src/api.py with the Linux build of the nesting core.

Local use is unchanged (`uvicorn api:app --app-dir src`). Two things differ on Vercel:
the project folder is read-only and may lose the executable bit, so the core runs from /tmp;
the 500 MB of qualifying results are not bundled, so a set is fetched from GitHub when it is opened.
"""
import importlib.util
import os
import re
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

if os.name != "nt":
    core = Path(tempfile.gettempdir()) / "tesserax_nest"
    if not core.is_file():
        part = core.with_suffix(f".{os.getpid()}")
        shutil.copyfile(ROOT / "cutting-plan-solver" / "solver" / "core" / "nest", part)
        part.chmod(0o755)
        os.replace(part, core)
    os.environ["NEST_CORE"] = str(core)

# Loaded under its own name: on Vercel this folder is itself imported as "api"
_spec = importlib.util.spec_from_file_location("tesserax_backend", ROOT / "src" / "api.py")
backend = importlib.util.module_from_spec(_spec)
sys.modules["tesserax_backend"] = backend
_spec.loader.exec_module(backend)

from fastapi.middleware.gzip import GZipMiddleware  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402

app = backend.app
SETS_URL = "https://raw.githubusercontent.com/nguyenthai1807/TesseraX/main/outputs/000_999/"

if not backend.QUALIFYING_DIR.is_dir():
    backend.QUALIFYING_DIR = Path(tempfile.gettempdir()) / "tesserax_sets"
    backend.QUALIFYING_DIR.mkdir(exist_ok=True)

    def _fetch_set(sid: int) -> None:
        target = backend.QUALIFYING_DIR / f"set_{sid:06d}.json"
        if not target.is_file():
            with urllib.request.urlopen(SETS_URL + target.name, timeout=15) as r:
                data = r.read()
            part = target.with_suffix(f".{os.getpid()}")
            part.write_bytes(data)
            os.replace(part, target)

    @app.middleware("http")
    async def qualifying_sets(request, call_next):
        m = re.fullmatch(r"/api/qualifying/(\d{1,3})", request.url.path)
        if m:
            try:
                await run_in_threadpool(_fetch_set, int(m[1]))
            except Exception:
                backend.log.exception("qualifying set %s could not be fetched", m[1])
        return await call_next(request)

app.add_middleware(GZipMiddleware, minimum_size=2000)  # answers are capped at 4.5 MB on Vercel
