from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'assets')
os.makedirs(OUT, exist_ok=True)

GREEN = '#173A32'
CREAM = '#F7C9A9'
CORAL = '#EE6C4D'


def make(size):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * 0.22), fill=GREEN)

    # Cesto
    left, right = int(size * 0.19), int(size * 0.63)
    top, bottom = int(size * 0.47), int(size * 0.77)
    d.polygon([(left, top), (right, top), (int(size * 0.58), bottom), (int(size * 0.24), bottom)], fill=CREAM)
    d.arc([int(size * 0.28), int(size * 0.24), int(size * 0.55), int(size * 0.56)],
          start=180, end=360, fill=CREAM, width=max(2, int(size * 0.035)))
    for i in (0.58, 0.68):
        y = int(size * i)
        d.line([(int(size * 0.225), y), (int(size * 0.595), y)], fill=GREEN, width=max(2, int(size * 0.012)))

    # Etiqueta coral
    d.ellipse([int(size * 0.62), int(size * 0.16), int(size * 0.83), int(size * 0.37)], fill=CORAL)
    d.ellipse([int(size * 0.72), int(size * 0.25), int(size * 0.75), int(size * 0.28)], fill='#FFFFFF')

    return img


for s in (192, 512):
    make(s).save(os.path.join(OUT, f'icon-{s}.png'))
    print(f'assets/icon-{s}.png')
