#!/usr/bin/env python3

import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


FRONTEND = Path(__file__).resolve().parents[1]
REPOSITORY = FRONTEND.parent
SOURCE = FRONTEND / "public/nrerellogo.png"
MASTER = FRONTEND / "public/rhelo-app-icon-1024.png"
NATIVE_MASTER = FRONTEND / "src-tauri/icons/app-icon-1024.png"
CATALOG = FRONTEND / "src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset"
CONTACT_SHEET = FRONTEND / "public/rhelo-icon-contact-sheet.png"

source = Image.open(SOURCE).convert("RGB")
master_rgb = Image.open(MASTER).convert("RGB")
master = master_rgb.convert("RGBA")
if master.size != (1024, 1024):
    raise SystemExit(f"App icon master is {master.size}, expected 1024x1024.")
if master.getchannel("A").getextrema() != (255, 255):
    raise SystemExit("App icon master is not fully opaque.")
if source.width != source.height:
    raise SystemExit(f"Authoritative logo source is not square: {source.size}.")

expected_master = source.resize((1024, 1024), Image.Resampling.LANCZOS)
if hashlib.sha256(master_rgb.tobytes()).digest() != hashlib.sha256(expected_master.tobytes()).digest():
    raise SystemExit("App icon master is not an exact Lanczos resize of the authoritative source.")
if Image.open(NATIVE_MASTER).convert("RGB").tobytes() != master_rgb.tobytes():
    raise SystemExit("Native durable icon master does not match the public app-icon master.")

edge_pixels = []
for y in range(master.height):
    for x in range(master.width):
        if x < 8 or y < 8 or x >= master.width - 8 or y >= master.height - 8:
            edge_pixels.append(master.getpixel((x, y))[:3])
white_fraction = sum(
    1 for red, green, blue in edge_pixels if red >= 248 and green >= 248 and blue >= 248
) / len(edge_pixels)
if white_fraction > 0.02:
    raise SystemExit(f"Possible external white border detected: {white_fraction:.2%}.")

contents = json.loads((CATALOG / "Contents.json").read_text())
images = []
for slot in contents["images"]:
    filename = slot.get("filename")
    if not filename:
        continue
    size = float(slot["size"].split("x", 1)[0])
    scale = int(slot["scale"].rstrip("x"))
    expected = round(size * scale)
    path = CATALOG / filename
    image = Image.open(path).convert("RGBA")
    if image.size != (expected, expected):
        raise SystemExit(f"{filename} is {image.size}, expected {expected}x{expected}.")
    if image.getchannel("A").getextrema() != (255, 255):
        raise SystemExit(f"{filename} is not fully opaque.")
    images.append((filename, expected, image.convert("RGB")))

CONTACT_SHEET.parent.mkdir(parents=True, exist_ok=True)
sheet = Image.new("RGB", (1200, 760), "#dbeafe")
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default()
draw.text((36, 24), "Rhelo icon validation contact sheet", fill="#0f172a", font=font)

def rounded_preview(image, size, radius):
    resized = image.resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    preview = Image.new("RGB", (size, size), "#cbd5e1")
    preview.paste(resized, mask=mask)
    return preview

previews = [
    ("1024 master", master_rgb, 320),
    ("iPad 167px", next(image for _, size, image in images if size == 167), 167),
    ("iPad 152px", next(image for _, size, image in images if size == 152), 152),
    ("Spotlight 80px", next(image for _, size, image in images if size == 80), 80),
    ("Sidebar 40px", master_rgb, 40),
]

x = 36
for label, image, size in previews:
    display_size = 260 if size >= 160 else 180
    preview = image.resize((display_size, display_size), Image.Resampling.NEAREST)
    sheet.paste(preview, (x, 70))
    draw.text((x, 340), label, fill="#0f172a", font=font)
    x += display_size + 34

masked = rounded_preview(master_rgb, 320, 72)
sheet.paste(masked, (36, 405))
draw.text((36, 730), "Simulated iPadOS rounded mask", fill="#0f172a", font=font)

circle = Image.new("L", (220, 220), 0)
ImageDraw.Draw(circle).ellipse((0, 0, 219, 219), fill=255)
circle_preview = Image.new("RGB", (220, 220), "#cbd5e1")
circle_preview.paste(master_rgb.resize((220, 220), Image.Resampling.LANCZOS), mask=circle)
sheet.paste(circle_preview, (400, 455))
draw.text((400, 685), "Adaptive circle preview", fill="#0f172a", font=font)

small = master_rgb.resize((64, 64), Image.Resampling.LANCZOS)
sheet.paste(small.resize((192, 192), Image.Resampling.NEAREST), (680, 455))
draw.text((680, 655), "64px pixel preview", fill="#0f172a", font=font)
sheet.save(CONTACT_SHEET)

print(
    f"Brand icon validation passed: source {source.size}, {len(images)} iOS slots, "
    f"edge white fraction {white_fraction:.3%}, "
    f"contact sheet {CONTACT_SHEET}"
)
