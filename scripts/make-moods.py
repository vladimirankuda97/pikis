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
bell = Image.open("design/bell.png").convert("RGBA")
cut(bell, (0, 0, *bell.size), "pikis-bell")

# The small one-colour symbol Android shows for a notification: only the shape counts, not the colour.
shape = np.array(Image.open("design/badge.png").convert("RGBA"))[..., 3] > 120
parts, n = ndimage.label(shape)
sizes = ndimage.sum(shape, parts, range(1, n + 1))
shape = np.isin(parts, 1 + np.flatnonzero(sizes > 1000))  # Without stray specks.
ys, xs = np.nonzero(shape)
cat = Image.fromarray((shape * 255).astype("uint8")).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
side = max(cat.size)
mask = Image.new("L", (side, side))
mask.paste(cat, ((side - cat.width) // 2, (side - cat.height) // 2))
badge = Image.new("RGBA", (96, 96), (255, 255, 255, 0))
badge.putalpha(mask.resize((96, 96), Image.Resampling.LANCZOS))
badge.save("public/badge.png")
