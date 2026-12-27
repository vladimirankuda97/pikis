"""Turns the drawings in design/ into the app's icons. Run from the project folder after changing a drawing.
Needs: pip install pillow numpy scipy potracer"""
import numpy as np, potrace
from PIL import Image, ImageDraw
from scipy import ndimage as nd

# --- Pikis ---
img = Image.open("design/pikis.png").convert("RGB")
px = np.asarray(img).astype(int)
GROUND = tuple(int(v) for v in np.median(px[:100].reshape(-1, 3), axis=0))
near = np.abs(px - GROUND).max(axis=2) < 22
labels, _ = nd.label(near)
outside = labels == labels[3, 3]
flat = px.copy()
flat[nd.binary_erosion(outside, iterations=3, border_value=1)] = GROUND  # removes specks in the background
flat[(nd.distance_transform_edt(outside) > 3)] = GROUND
icon = Image.fromarray(flat.astype("uint8"))
for size in (180, 192, 512):
    icon.resize((size, size), Image.LANCZOS).save(f"public/icon-{size}.png")
# Android cuts icons into a circle, so that one gets more room around the ears.
room = Image.new("RGB", icon.size, GROUND)
small = icon.resize((1066, 1066), Image.LANCZOS)
room.paste(small, ((1254 - 1066) // 2,) * 2)
room.resize((512, 512), Image.LANCZOS).save("public/icon-maskable.png")
icon.resize((64, 64), Image.LANCZOS).save("public/favicon.png")

# The head alone: everything that isn't background, without the whiskers, which are thinner than the brush used here.
yy, xx = np.ogrid[-12:13, -12:13]
head = nd.binary_opening(nd.binary_fill_holes(~near), structure=xx**2 + yy**2 <= 144)
labels, _ = nd.label(head)
head = labels == labels[650, 627]
alpha = nd.gaussian_filter(nd.binary_erosion(head, iterations=3).astype(float), 1.2)

def cutout(picture, name):
    out = Image.fromarray(np.dstack([np.asarray(picture), (alpha * 255).astype("uint8")]).astype("uint8"), "RGBA")
    side = 976
    x, y = 624 - side // 2, 632 - side // 2
    out.crop((x, y, x + side, y + side)).resize((288, 288), Image.LANCZOS).save(f"src/client/{name}.png", optimize=True)

face = icon.copy()
# Fill the whiskers' gaps in the outline, so the head stays whole on a white page.
f = np.asarray(face).astype(int)
edge = head & ~nd.binary_erosion(head, iterations=24)
whisker = edge & (f.min(axis=2) > 110)
whisker[:760] = False
f[nd.binary_dilation(whisker, iterations=3) & edge] = (53, 38, 26)
face = Image.fromarray(f.astype("uint8"))
cutout(face, "pikis")
sleep = face.copy()
d = ImageDraw.Draw(sleep)
for cx, cy in ((463, 657), (803, 663)):
    d.ellipse((cx - 86, cy - 78, cx + 86, cy + 78), fill=(172, 132, 92))
    d.arc((cx - 70, cy - 60, cx + 70, cy + 44), 10, 170, fill=(53, 38, 26), width=20)
cutout(sleep, "pikis-asleep")

# --- Line icons: 4 x 3 drawings on one sheet, turned into shapes that take the colour of the text ---
NAMES = [["today", "gym", "progress", "goals"], ["steps", "weight", "measure", "basket"], ["meals", "chores", "calendar", "money"]]
USED = {"today", "gym", "progress", "goals", "steps", "weight", "calendar", "meals"}
sheet = np.asarray(Image.open("design/icons-sheet.png").convert("RGBA"))[..., 3]
h, w = sheet.shape
shapes = []
for r, row in enumerate(NAMES):
    for c, name in enumerate(row):
        cell = np.zeros_like(sheet, dtype=bool)
        cell[r * h // 3 : (r + 1) * h // 3, c * w // 4 : (c + 1) * w // 4] = True
        ink = cell & (sheet > 128)
        parts, n = nd.label(ink)
        ink = np.isin(parts, [i + 1 for i, s in enumerate(nd.sum(ink, parts, range(1, n + 1))) if s > 60])
        ys, xs = np.where(ink)
        ox, oy = (xs.min() + xs.max()) / 2 - 125, (ys.min() + ys.max()) / 2 - 125
        assert max(np.ptp(xs), np.ptp(ys)) < 246, name
        if name not in USED:
            continue
        pt = lambda p: f"{p.x - ox:.0f} {p.y - oy:.0f}"
        path = ""
        for curve in potrace.Bitmap(~ink).trace(turdsize=20, opttolerance=0.6):
            path += "M" + pt(curve.start_point)
            for s in curve.segments:
                path += f"L{pt(s.c)}L{pt(s.end_point)}" if s.is_corner else f"C{pt(s.c1)} {pt(s.c2)} {pt(s.end_point)}"
            path += "z"
        shapes.append(f'  {name}: "{path}",')
open("src/client/icons.ts", "w").write("// Made by scripts/make-icons.py from design/icons-sheet.png.\nexport const ICONS = {\n" + "\n".join(shapes) + "\n};\n")
