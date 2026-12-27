"""Cuts Pikis's moods from the pictures in design/ (python3 scripts/make-moods.py)."""
import numpy as np
from PIL import Image
from scipy import ndimage

def cut(src, box, out):
    a = np.array(src.crop(box))
    # The pictures are a little see-through everywhere, with stray specks around the head.
    alpha = np.clip((a[..., 3].astype(float) - 20) / 210, 0, 1)
    parts, n = ndimage.label(alpha > 0.1)
    head = 1 + np.argmax(ndimage.sum(np.ones_like(parts), parts, range(1, n + 1)))
    alpha[ndimage.binary_dilation(parts == head, iterations=2) == 0] = 0
    a[..., 3] = (alpha * 255).round()
    im = Image.fromarray(a)
    im = im.crop(im.getbbox())
    side = max(im.size)
    square = Image.new("RGBA", (side, side))
    square.paste(im, ((side - im.width) // 2, side - im.height))
    # Shrinking with premultiplied colour keeps the edge free of a dark or white line.
    square.convert("RGBa").resize((288, 288), Image.Resampling.LANCZOS).convert("RGBA").save(f"src/client/{out}.png")

pair = Image.open("design/happy-sad.png").convert("RGBA")
half = pair.width // 2
cut(pair, (0, 0, half, pair.height), "pikis-happy")
cut(pair, (half, 0, pair.width, pair.height), "pikis-sad")
one = Image.open("design/excited.png").convert("RGBA")
cut(one, (0, 0, *one.size), "pikis-excited")
