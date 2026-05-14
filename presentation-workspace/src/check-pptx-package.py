import json
import re
import sys
import zipfile
from pathlib import Path

PPTX = Path("output/output.pptx")
OUT_DIR = Path("output")
REPORT = Path("scratch/python-quality-report.json")
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
PLACEHOLDER = re.compile(r"\b(Slide Number|Click to add|Lorem ipsum|Replace with|TODO|TBD)\b", re.I)

report = {
    "pptx": str(PPTX.resolve()),
    "slide_count": 0,
    "media_count": 0,
    "zero_byte_media": [],
    "invalid_png_media": [],
    "placeholder_text": [],
    "slide_number_placeholders": [],
    "unexpected_output_files": [],
    "failures": [],
}

if not PPTX.exists() or PPTX.stat().st_size == 0:
    report["failures"].append("Missing or empty PPTX")
else:
    with zipfile.ZipFile(PPTX) as zf:
        names = zf.namelist()
        slide_names = sorted(
            [name for name in names if re.match(r"ppt/slides/slide\d+\.xml$", name)],
            key=lambda value: int(re.search(r"slide(\d+)", value).group(1)),
        )
        media_names = [name for name in names if name.startswith("ppt/media/")]
        report["slide_count"] = len(slide_names)
        report["media_count"] = len(media_names)

        if not slide_names:
            report["failures"].append("PPTX contains no slide XML parts")

        for media in media_names:
            data = zf.read(media)
            if not data:
                report["zero_byte_media"].append(media)
            if media.lower().endswith(".png") and data[:8] != PNG_MAGIC:
                report["invalid_png_media"].append(media)

        for index, slide in enumerate(slide_names, start=1):
            xml = zf.read(slide).decode("utf-8", errors="ignore")
            if PLACEHOLDER.search(xml):
                report["placeholder_text"].append(index)
            if re.search(r'\btype="sldNum"|Slide Number', xml, re.I):
                report["slide_number_placeholders"].append(index)

for item in OUT_DIR.iterdir():
    if item.name != PPTX.name:
        report["unexpected_output_files"].append(item.name)

if report["zero_byte_media"]:
    report["failures"].append("PPTX contains zero-byte media")
if report["invalid_png_media"]:
    report["failures"].append("PPTX contains invalid PNG media")
if report["placeholder_text"]:
    report["failures"].append("PPTX contains placeholder/debug text candidates")
if report["slide_number_placeholders"]:
    report["failures"].append("PPTX contains slide-number placeholders")
if report["unexpected_output_files"]:
    report["failures"].append("output/ contains non-deliverable files")

REPORT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print(json.dumps(report, indent=2))
if report["failures"]:
    sys.exit(1)
