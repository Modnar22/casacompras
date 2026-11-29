"""Gera os ícones do CasaCompras (PWA + Android launcher/adaptive)."""
from PIL import Image, ImageDraw
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')
RES = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')

GREEN = '#173A32'
CREAM = '#F7F5EF'
BASKET = '#F2C9A4'
CORAL = '#EE6C4D'


def draw_art(d, x0, y0, w):
    """Desenha o cesto dentro de uma caixa quadrada de lado w."""
    # alça
    d.arc([x0 + 0.24 * w, y0 + 0.20 * w, x0 + 0.58 * w, y0 + 0.58 * w],
          start=180, end=360, fill=BASKET, width=max(2, int(0.035 * w)))
    # corpo do cesto
    d.polygon([
        (x0 + 0.16 * w, y0 + 0.44 * w),
        (x0 + 0.66 * w, y0 + 0.44 * w),
        (x0 + 0.59 * w, y0 + 0.78 * w),
        (x0 + 0.23 * w, y0 + 0.78 * w),
    ], fill=BASKET)
    # faixas
    for p in (0.56, 0.67):
        y = y0 + p * w
        d.line([(x0 + 0.19 * w, y), (x0 + 0.63 * w, y)],
               fill=GREEN, width=max(1, int(0.012 * w)))
    # etiqueta coral
    d.ellipse([x0 + 0.61 * w, y0 + 0.13 * w, x0 + 0.84 * w, y0 + 0.36 * w], fill=CORAL)
    d.ellipse([x0 + 0.712 * w, y0 + 0.230 * w, x0 + 0.748 * w, y0 + 0.266 * w], fill=CREAM)


def make(size, mode='square'):
    """mode: square (fundo verde), rounded, round (círculo), adaptive (transparente)."""
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if mode == 'square':
        d.rectangle([0, 0, size - 1, size - 1], fill=GREEN)
        draw_art(d, 0, 0, size)
    elif mode == 'rounded':
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * 0.22), fill=GREEN)
        draw_art(d, 0, 0, size)
        mask = Image.new('L', (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1],
                                               radius=int(size * 0.22), fill=255)
        img.putalpha(mask)
    elif mode == 'round':
        mask = Image.new('L', (size, size), 0)
        ImageDraw.Draw(mask).ellipse([0, 0, size - 1, size - 1], fill=255)
        d.rectangle([0, 0, size - 1, size - 1], fill=GREEN)
        draw_art(d, 0, 0, size)
        img.putalpha(mask)
    elif mode == 'adaptive':
        # área segura: arte ocupa ~62% da canvas, centralizada
        w = int(size * 0.62)
        off = (size - w) // 2
        draw_art(d, off, off, w)

    return img


os.makedirs(ASSETS, exist_ok=True)
for s in (192, 512):
    make(s, 'rounded').save(os.path.join(ASSETS, f'icon-{s}.png'))

densities = {
    'mdpi': 48,
    'hdpi': 72,
    'xhdpi': 96,
    'xxhdpi': 144,
    'xxxhdpi': 192,
}
for name, size in densities.items():
    folder = os.path.join(RES, f'mipmap-{name}')
    os.makedirs(folder, exist_ok=True)
    make(size, 'square').save(os.path.join(folder, 'ic_launcher.png'))
    make(size, 'round').save(os.path.join(folder, 'ic_launcher_round.png'))
    fg = make(size, 'adaptive')
    fg.save(os.path.join(folder, 'ic_launcher_foreground.png'))

print('Ícones gerados: assets/, android/app/src/main/res/mipmap-*')
