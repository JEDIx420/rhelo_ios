#!/usr/bin/env python3

from pathlib import Path
import shutil
import subprocess
import tempfile

from PIL import Image


FRONTEND = Path(__file__).resolve().parents[1]
REPOSITORY = FRONTEND.parent
TAURI = FRONTEND / "src-tauri"
PDF = REPOSITORY / "output/pdf/rhelo-pass3-multilingual.pdf"


def run(*command: str, cwd: Path = REPOSITORY) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        cwd=cwd,
        check=True,
        text=True,
        capture_output=True,
    )


run("cargo", "test", "renders_multilingual_session_pdf", "--", "--nocapture", cwd=TAURI)
info = run("pdfinfo", str(PDF)).stdout
page_line = next(line for line in info.splitlines() if line.startswith("Pages:"))
page_count = int(page_line.split(":", 1)[1].strip())
if page_count < 2:
    raise SystemExit("PDF validation expected a multi-page fixture.")

render_dir = Path(tempfile.mkdtemp(prefix="rhelo-pdf-render-"))
try:
    run("pdftoppm", "-png", "-r", "110", str(PDF), str(render_dir / "page"))
    pages = sorted(render_dir.glob("page-*.png"))
    if len(pages) != page_count:
        raise SystemExit(f"Rendered {len(pages)} pages, expected {page_count}.")

    coverage = []
    for page in pages:
        image = Image.open(page).convert("RGB")
        total = image.width * image.height
        non_white = sum(1 for pixel in image.get_flattened_data() if min(pixel) < 245)
        ratio = non_white / total
        if ratio < 0.005:
            raise SystemExit(f"{page.name} appears blank ({ratio:.3%} non-white pixels).")
        coverage.append(ratio)
finally:
    shutil.rmtree(render_dir)

print(
    f"PDF render validation passed: {page_count} pages, "
    f"{min(coverage):.3%}-{max(coverage):.3%} non-white coverage, {PDF}"
)
