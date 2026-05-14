from PIL import Image, ImageDraw
import math
from pathlib import Path

src = Path("scratch/final-previews")
images = [Image.open(path).convert("RGB") for path in sorted(src.glob("*.png"))]

thumb_w, thumb_h = 480, 270
pad, label_h, cols = 28, 34, 4
rows = math.ceil(len(images) / cols)
sheet = Image.new("RGB", (cols * (thumb_w + pad) + pad, rows * (thumb_h + label_h + pad) + pad), (245, 245, 242))
draw = ImageDraw.Draw(sheet)

for index, image in enumerate(images):
    image.thumbnail((thumb_w, thumb_h))
    x = pad + (index % cols) * (thumb_w + pad)
    y = pad + (index // cols) * (thumb_h + label_h + pad)
    canvas = Image.new("RGB", (thumb_w, thumb_h), "white")
    canvas.paste(image, ((thumb_w - image.width) // 2, (thumb_h - image.height) // 2))
    sheet.paste(canvas, (x, y))
    draw.text((x, y + thumb_h + 8), f"Slide {index + 1}", fill=(40, 40, 40))

sheet.save("scratch/final-contact-sheet.png")
