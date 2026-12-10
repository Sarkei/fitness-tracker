#!/usr/bin/env python3
"""Vorschaubilder für die Android-Widgets.

Android 12+ zeigt `previewLayout` (das echte Layout), ältere Launcher und
manche Hersteller nehmen `previewImage`. Ohne das Bild steht im Widget-Katalog
nur ein leeres Kästchen — deshalb hier gezeichnet, im 4x1-Format.

Aufruf:

    python3 scripts/widget-vorschau.py

Farben kommen aus derselben Solar-Palette wie die App (hell, weil das Bild
nicht zwischen hell und dunkel unterscheiden kann).
"""
from __future__ import annotations

import pathlib

from PIL import Image, ImageDraw, ImageFont

WURZEL = pathlib.Path(__file__).resolve().parent.parent
ZIEL = WURZEL / "twa" / "app" / "src" / "main" / "res" / "drawable-nodpi"

FLAECHE = (0xFF, 0xFF, 0xFF)
LINIE = (0xEC, 0xE6, 0xE0)
TINTE = (0x17, 0x10, 0x12)
LEISE = (0x6F, 0x60, 0x68)
GLUT = (0xD9, 0x3F, 0x12)
AUF_GLUT = (0x2A, 0x0B, 0x00)
LAGUNE = (0x08, 0x77, 0x6B)
SPUR = (0xF2, 0xEC, 0xE6)
KNOPF_LEISE = (0xF8, 0xF1, 0xEA)

# 4x1: 250 x 40 dp, also 6,25 : 1.
BREITE, HOEHE = 1000, 160
SS = 4  # Supersampling


def schrift(groesse: int) -> ImageFont.FreeTypeFont:
    return ImageFont.load_default(size=groesse * SS)


def text(draw: ImageDraw.ImageDraw, x: int, y: int, wert: str, groesse: int,
         farbe: tuple[int, int, int], fett: bool = False) -> int:
    """Text linksbündig zeichnen, gibt die Breite zurück."""
    font = schrift(groesse)
    if fett:
        # Pillow-Synthese: mehrfach mit 0,5-px-Versatz zeichnen.
        for dx in (0, 0.6 * SS):
            draw.text((x + dx, y), wert, font=font, fill=farbe)
    else:
        draw.text((x, y), wert, font=font, fill=farbe)
    return int(draw.textlength(wert, font=font))


def leinwand() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    bild = Image.new("RGB", (BREITE * SS, HOEHE * SS), (0xF3, 0xEC, 0xE4))
    draw = ImageDraw.Draw(bild)
    rand = 8 * SS
    draw.rounded_rectangle(
        [rand, rand, BREITE * SS - rand, HOEHE * SS - rand],
        radius=16 * SS,
        fill=FLAECHE,
        outline=LINIE,
        width=SS,
    )
    return bild, draw


def balken(draw: ImageDraw.ImageDraw, anteil: float, farbe: tuple[int, int, int]) -> None:
    links = 22 * SS
    rechts = BREITE * SS - 16 * SS
    oben = HOEHE * SS - 34 * SS
    draw.rounded_rectangle([links, oben, rechts, oben + 4 * SS], radius=2 * SS, fill=SPUR)
    ende = links + int((rechts - links) * max(0.0, min(1.0, anteil)))
    if ende > links:
        draw.rounded_rectangle([links, oben, ende, oben + 4 * SS], radius=2 * SS, fill=farbe)


def pille(draw: ImageDraw.ImageDraw, rechts: int, mitte_y: int, wert: str,
          fuell: tuple[int, int, int], schriftfarbe: tuple[int, int, int],
          breite: int = 96) -> int:
    font = schrift(15)
    hoehe = 40 * SS
    links = rechts - breite * SS
    draw.rounded_rectangle(
        [links, mitte_y - hoehe // 2, rechts, mitte_y + hoehe // 2],
        radius=hoehe // 2,
        fill=fuell,
        outline=LINIE,
        width=SS,
    )
    t_breite = draw.textlength(wert, font=font)
    draw.text(
        (links + (breite * SS - t_breite) / 2, mitte_y - 10 * SS),
        wert,
        font=font,
        fill=schriftfarbe,
    )
    return int(links)


def fasten() -> None:
    bild, draw = leinwand()
    mitte = 62 * SS
    text(draw, 22 * SS, mitte - 24 * SS, "Fastenzeit · bis 12:00", 15, LEISE)
    text(draw, 22 * SS, mitte + 2 * SS, "8:13:25", 26, TINTE, fett=True)
    pille(draw, BREITE * SS - 18 * SS, mitte + 6 * SS, "Essen", GLUT, AUF_GLUT, 110)
    balken(draw, 0.52, GLUT)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_fasten_vorschau.png")


def heute() -> None:
    bild, draw = leinwand()
    mitte = 62 * SS
    text(draw, 22 * SS, mitte - 22 * SS, "1.240 / 2.400 kcal", 22, TINTE, fett=True)
    text(draw, 470 * SS // 1, mitte - 10 * SS, "P 96/180 g", 15, LEISE)
    text(draw, 660 * SS, mitte - 10 * SS, "8.123 Schritte", 15, LEISE)
    balken(draw, 0.52, GLUT)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_heute_vorschau.png")


def wasser() -> None:
    bild, draw = leinwand()
    mitte = 62 * SS
    text(draw, 22 * SS, mitte - 22 * SS, "1,4 / 2,5 l", 22, TINTE, fett=True)
    rechts = BREITE * SS - 18 * SS
    links500 = pille(draw, rechts, mitte + 4 * SS, "+500", KNOPF_LEISE, TINTE, 100)
    pille(draw, links500 - 10 * SS, mitte + 4 * SS, "+250", KNOPF_LEISE, TINTE, 100)
    balken(draw, 0.56, LAGUNE)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_wasser_vorschau.png")


def knopf_quadrat(draw: ImageDraw.ImageDraw, rechts: int, mitte_y: int, art: str) -> int:
    """Erfassungs-Knopf im Widget: 26 x 24 dp, leise Fläche, Glyphe in Tinte."""
    breite = 26 * SS
    hoehe = 24 * SS
    links = rechts - breite
    draw.rounded_rectangle(
        [links, mitte_y - hoehe // 2, rechts, mitte_y + hoehe // 2],
        radius=8 * SS,
        fill=KNOPF_LEISE,
    )
    x0 = links + breite // 2
    y0 = mitte_y
    if art == "scan":
        for i, dx in enumerate((-14, -7, 0, 7, 14)):
            draw.rectangle(
                [x0 + dx * SS - SS, y0 - 7 * SS, x0 + dx * SS + SS, y0 + 7 * SS],
                fill=TINTE,
            )
    elif art == "foto":
        draw.ellipse([x0 - 8 * SS, y0 - 8 * SS, x0 + 8 * SS, y0 + 8 * SS], outline=TINTE, width=2 * SS)
        draw.rectangle([x0 - 4 * SS, y0 - 11 * SS, x0 + 2 * SS, y0 - 7 * SS], fill=TINTE)
    else:
        draw.line([x0 - 8 * SS, y0 + 7 * SS, x0 + 6 * SS, y0 - 7 * SS], fill=TINTE, width=3 * SS)
        draw.polygon(
            [x0 + 6 * SS, y0 - 7 * SS, x0 + 8 * SS, y0 - 3 * SS, x0 + 3 * SS, y0 - 4 * SS],
            fill=TINTE,
        )
    return int(links)


def essen() -> None:
    bild, draw = leinwand()
    mitte = 62 * SS
    rechts = BREITE * SS - 18 * SS
    for art in ("text", "foto", "scan"):
        rechts = knopf_quadrat(draw, rechts, mitte, art) - 6 * SS
    text(draw, 22 * SS, mitte - 26 * SS, "1.240", 26, TINTE, fett=True)
    text(draw, 118 * SS, mitte - 12 * SS, "/ 2.400 kcal", 15, LEISE)
    text(draw, 300 * SS, mitte - 12 * SS, "P 96 · K 180 · F 52 g", 15, LEISE)
    balken(draw, 0.52, GLUT)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_essen_vorschau.png")


def erholung() -> None:
    bild, draw = leinwand()
    mitte = 62 * SS
    text(draw, 22 * SS, mitte - 24 * SS, "7 h 12", 26, TINTE, fett=True)
    text(draw, 210 * SS, mitte - 10 * SS, "Score 78", 15, LEISE)
    rechts = int(draw.textlength("bereit", font=schrift(16)))
    text(draw, BREITE * SS - 22 * SS - rechts, mitte - 11 * SS, "bereit", 16, LAGUNE, fett=True)
    balken(draw, 0.74, LAGUNE)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_erholung_vorschau.png")


def main() -> None:
    ZIEL.mkdir(parents=True, exist_ok=True)
    fasten()
    heute()
    wasser()
    essen()
    erholung()
    for name in (
        "widget_fasten_vorschau",
        "widget_heute_vorschau",
        "widget_wasser_vorschau",
        "widget_essen_vorschau",
        "widget_erholung_vorschau",
    ):
        pfad = ZIEL / f"{name}.png"
        print(f"{pfad.relative_to(WURZEL)}  {pfad.stat().st_size} Bytes")


if __name__ == "__main__":
    main()
