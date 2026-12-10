#!/usr/bin/env python3
"""Baut alle App-Symbole aus einer Geometrie.

Eine Quelle, alle Ausgaben: Web (Favicon, PWA), Desktop (EXE-Symbol) und
Android (Launcher, Adaptive Icon, Splash, Benachrichtigung). Aufruf:

    python3 scripts/icons-bauen.py

Farben und Geometrie stehen nur hier. Wer die Marke ändert, ändert diese
Datei und lässt das Skript laufen — sonst bleibt irgendwo ein altes Symbol
liegen (genau das war bei APK und EXE der Fall).
"""
from __future__ import annotations

import math
import pathlib

from PIL import Image, ImageDraw

WURZEL = pathlib.Path(__file__).resolve().parent.parent
PUBLIC = WURZEL / "public"
DESKTOP = WURZEL / "desktop"
RES = WURZEL / "twa" / "app" / "src" / "main" / "res"

# Marke "Solar": Glut führt, Sonne begleitet. Das Symbol steht in Tinte,
# also demselben Fast-Schwarz, das die App auf Akzentflächen benutzt
# (--on-accent: #1d0800).
GLUT = (0xFF, 0x6A, 0x3D)
SONNE = (0xFF, 0xB0, 0x3A)
HITZE = (0xC4, 0x3A, 0x18)   # dunkler Rand unten rechts, gibt dem Verlauf Tiefe
LICHT = (0xFF, 0xF3, 0xE2)   # warmes Licht oben links
TINTE = (0x1D, 0x08, 0x00)

SS = 4  # Supersampling: 4x zeichnen, einmal sauber runterskalieren.

DICHTEN = {
    "mdpi": 1.0,
    "hdpi": 1.5,
    "xhdpi": 2.0,
    "xxhdpi": 3.0,
    "xxxhdpi": 4.0,
}


def mische(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def flaeche(groesse: int) -> Image.Image:
    """Diagonaler Glut-Sonne-Verlauf mit warmem Licht oben links.

    Gerechnet auf 256 px und danach hochskaliert: bei 2048 px pro Kante wäre
    die Schleife in Python zu langsam, und ein Verlauf braucht die Auflösung
    nicht.
    """
    n = 256
    klein = Image.new("RGB", (n, n))
    px = klein.load()
    for y in range(n):
        for x in range(n):
            t = (x + y) / (2 * (n - 1))
            farbe = mische(GLUT, SONNE, t**0.85)
            # Licht: weicher Fleck oben links.
            d = math.hypot(x / n - 0.18, y / n - 0.12) / 0.95
            farbe = mische(farbe, LICHT, max(0.0, 1.0 - d) ** 2 * 0.38)
            # Tiefe: untere rechte Ecke eine Spur dunkler.
            schatten = max(0.0, (t - 0.62) / 0.38)
            farbe = mische(farbe, HITZE, schatten**1.6 * 0.5)
            px[x, y] = farbe
    return klein.resize((groesse, groesse), Image.LANCZOS)


def hantel(d: ImageDraw.ImageDraw, s: float, dx: float = 0.0, dy: float = 0.0,
           vereinfacht: bool = False, farbe: tuple[int, int, int] = TINTE) -> None:
    """Hantel im 512er Koordinatenraum, skaliert um s und verschoben."""
    def r(x0: float, y0: float, x1: float, y1: float, rad: float) -> None:
        d.rounded_rectangle(
            [x0 * s + dx, y0 * s + dy, x1 * s + dx, y1 * s + dy],
            radius=rad * s,
            fill=farbe,
        )

    r(178, 240, 334, 274, 17)          # Stange
    r(132, 180, 178, 332, 18)          # innen links
    r(334, 180, 380, 332, 18)          # innen rechts
    if not vereinfacht:
        r(94, 206, 124, 306, 14)       # außen links
        r(388, 206, 418, 306, 14)      # außen rechts


def icon(rand: bool = True, symbol: float = 1.0, vereinfacht: bool = False,
         zoom: float = 1.0) -> Image.Image:
    px = 512 * SS
    bild = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    grund = flaeche(px).convert("RGBA")
    maske = Image.new("L", (px, px), 0)
    md = ImageDraw.Draw(maske)
    if rand:
        md.rounded_rectangle([0, 0, px - 1, px - 1], radius=116 * SS, fill=255)
    else:
        md.rectangle([0, 0, px, px], fill=255)
    bild.paste(grund, (0, 0), maske)

    d = ImageDraw.Draw(bild)
    # Lichtkante: haucht dem Symbol Tiefe ein, ohne bunt zu werden.
    if rand:
        d.rounded_rectangle(
            [4 * SS, 4 * SS, px - 4 * SS, px - 4 * SS],
            radius=112 * SS,
            outline=(255, 255, 255, 46),
            width=max(1, 2 * SS),
        )
    skala = symbol * zoom
    versatz = 512 * (1 - skala) / 2
    hantel(d, SS * skala, dx=versatz * SS, dy=versatz * SS, vereinfacht=vereinfacht)
    return bild


def hantel_bild(symbol: float, farbe: tuple[int, int, int]) -> Image.Image:
    """Nur die Hantel auf durchsichtigem Grund — für Adaptive Icon und Badge."""
    px = 512 * SS
    bild = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    d = ImageDraw.Draw(bild)
    versatz = 512 * (1 - symbol) / 2
    hantel(d, SS * symbol, dx=versatz * SS, dy=versatz * SS, farbe=farbe)
    return bild


def speichern(bild: Image.Image, ziel: pathlib.Path, groesse: int) -> None:
    ziel.parent.mkdir(parents=True, exist_ok=True)
    bild.resize((groesse, groesse), Image.LANCZOS).save(ziel, "PNG", optimize=True)
    print(f"{ziel.relative_to(WURZEL)}  {groesse}x{groesse}")


def svg(rand: bool = True, symbol: float = 1.0) -> str:
    """Dieselbe Geometrie als SVG — für favicon.svg und icon.svg."""
    def farbe(c: tuple[int, int, int]) -> str:
        return "#%02x%02x%02x" % c

    teile = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">',
        '  <defs>',
        '    <linearGradient id="solar" x1="0" y1="0" x2="1" y2="1">',
        f'      <stop offset="0" stop-color="{farbe(mische(GLUT, LICHT, 0.4))}"/>',
        f'      <stop offset="0.55" stop-color="{farbe(GLUT)}"/>',
        f'      <stop offset="1" stop-color="{farbe(SONNE)}"/>',
        '    </linearGradient>',
        '  </defs>',
    ]
    if rand:
        teile.append('  <rect width="512" height="512" rx="116" fill="url(#solar)"/>')
        teile.append(
            '  <rect x="4" y="4" width="504" height="504" rx="112" fill="none" '
            'stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>'
        )
    else:
        teile.append('  <rect width="512" height="512" fill="url(#solar)"/>')
    skala = symbol
    versatz = 512 * (1 - symbol) / 2
    teile.append(
        f'  <g transform="translate({versatz:.2f} {versatz:.2f}) scale({skala:.4f})" fill="{farbe(TINTE)}">'
    )
    teile.append('    <rect x="178" y="240" width="156" height="34" rx="17"/>')
    teile.append('    <rect x="132" y="180" width="46" height="152" rx="18"/>')
    teile.append('    <rect x="334" y="180" width="46" height="152" rx="18"/>')
    teile.append('    <rect x="94" y="206" width="30" height="100" rx="14"/>')
    teile.append('    <rect x="388" y="206" width="30" height="100" rx="14"/>')
    teile.append('  </g>')
    teile.append('</svg>')
    return "\n".join(teile) + "\n"


def main() -> None:
    voll = icon()
    speichern(voll, PUBLIC / "icon-192.png", 192)
    speichern(voll, PUBLIC / "icon-512.png", 512)
    speichern(voll, DESKTOP / "icon.png", 512)
    speichern(voll, WURZEL / "twa" / "store_icon.png", 512)

    speichern(icon(rand=False, symbol=0.66), PUBLIC / "icon-512-maskable.png", 512)
    speichern(icon(rand=False, symbol=0.86), PUBLIC / "apple-touch-icon.png", 180)
    speichern(icon(vereinfacht=True, zoom=1.22), PUBLIC / "favicon-32.png", 32)
    speichern(icon(vereinfacht=True, zoom=1.22), PUBLIC / "favicon-16.png", 16)

    badge = hantel_bild(0.82, (255, 255, 255))
    speichern(badge, PUBLIC / "badge-96.png", 96)
    speichern(badge, PUBLIC / "badge-24.png", 24)

    (PUBLIC / "icon.svg").write_text(svg(), encoding="utf-8")
    (PUBLIC / "favicon.svg").write_text(svg(symbol=0.88), encoding="utf-8")
    print("public/icon.svg, public/favicon.svg geschrieben")

    # --- Android ------------------------------------------------------------
    # Alle Dichten aus derselben Quelle. 48 dp Launcher, 108 dp Adaptive Icon
    # (davon 72 dp sichtbar), 24 dp Benachrichtigung, Splash 300–1200 px.
    rund = icon()
    randlos = icon(rand=False, symbol=0.66)
    vordergrund = hantel_bild(0.90, TINTE)
    einfarbig = hantel_bild(0.90, (255, 255, 255))
    benachrichtigung = hantel_bild(0.82, (255, 255, 255))
    splash = icon()

    for dichte, faktor in DICHTEN.items():
        speichern(rund, RES / f"mipmap-{dichte}" / "ic_launcher.png", round(48 * faktor))
        speichern(randlos, RES / f"mipmap-{dichte}" / "ic_maskable.png", round(82 * faktor))
        speichern(vordergrund, RES / f"mipmap-{dichte}" / "ic_foreground.png", round(108 * faktor))
        speichern(einfarbig, RES / f"mipmap-{dichte}" / "ic_monochrome.png", round(108 * faktor))
        speichern(benachrichtigung, RES / f"drawable-{dichte}" / "ic_notification_icon.png",
                  round(24 * faktor))
        speichern(splash, RES / f"drawable-{dichte}" / "splash.png", round(300 * faktor))


if __name__ == "__main__":
    main()
