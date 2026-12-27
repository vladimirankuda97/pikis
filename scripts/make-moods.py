"""Cuts Pikis's moods from the pictures in design/ (python3 scripts/make-moods.py)."""
import numpy as np
from PIL import Image, ImageDraw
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

# The small one-colour symbol Android shows for a notification: only the shape counts, so it's his outline with holes.
def badge():
    head = np.array(pair.crop((0, 0, half, pair.height)))[..., 3] > 120
    head = ndimage.binary_opening(head, iterations=14)  # Without whiskers.
    parts, n = ndimage.label(head)
    head = parts == 1 + np.argmax(ndimage.sum(head, parts, range(1, n + 1)))
    ys, xs = np.nonzero(head)
    img = Image.fromarray((head * 255).astype("uint8"))
    d = ImageDraw.Draw(img)
    for x in (375, 625):
        d.ellipse((x - 58, 432 - 66, x + 58, 432 + 66), fill=0)
    d.polygon([(440, 530), (550, 530), (495, 600)], fill=0)
    d.line([(495, 590), (495, 625)], fill=0, width=26)
    d.arc((395, 560, 499, 660), 10, 150, fill=0, width=28)
    d.arc((491, 560, 595, 660), 30, 170, fill=0, width=28)
    img = img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    side = max(img.size)
    mask = Image.new("L", (side, side))
    mask.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    out = Image.new("RGBA", (96, 96), (255, 255, 255, 0))
    out.putalpha(mask.resize((96, 96), Image.Resampling.LANCZOS))
    out.save("public/badge.png")

badge()
