#!/usr/bin/env python3
"""Vorschaubilder für die Android-Widgets.

Android 12+ zeigt `previewLayout` (das echte Layout), ältere Launcher und
manche Hersteller nehmen `previewImage`. Ohne das Bild steht im Widget-Katalog
nur ein leeres Kästchen — deshalb hier gezeichnet, im 4x1-Format.

Seit 4.3.0 zeichnet das Skript dieselbe Aufteilung wie die echten Layouts:
Farbkante links, leises Etikett in Kapitälchen, große Zahl, Balken mit runden
Enden. Maße in dp, damit Vorschau und Widget nicht auseinanderlaufen.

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
GRUND = (0xF3, 0xEC, 0xE4)

# 4x1: 250 x 40 dp. Gezeichnet wird mit 4x Überabtastung je dp.
DP = 4
SS = 4
BREITE_DP, HOEHE_DP = 250, 40
BREITE, HOEHE = BREITE_DP * DP, HOEHE_DP * DP

RAND = 2            # Rand um die Karte in der Vorschau (dp)
INNEN_LINKS = 10    # paddingStart des Widgets
INNEN_RECHTS = 8    # paddingEnd
INNEN_OBEN = 3      # paddingTop
ZEILE = 25          # Höhe der Textzeile
BALKEN_HOEHE = 3

LINKS = RAND + INNEN_LINKS
RECHTS = BREITE_DP - RAND - INNEN_RECHTS
OBEN = RAND + INNEN_OBEN
MITTE = OBEN + ZEILE / 2
BALKEN = OBEN + ZEILE + 2


def links_innen(versatz: float = 0) -> float:
    return LINKS + 11 + versatz


def px(dp: float) -> int:
    return int(round(dp * DP * SS))


def schrift(dp_groesse: float) -> ImageFont.FreeTypeFont:
    return ImageFont.load_default(size=max(1, px(dp_groesse)))


def text(draw: ImageDraw.ImageDraw, x: float, mitte_y: float, wert: str, groesse: float,
         farbe: tuple[int, int, int], fett: bool = False) -> int:
    """Text linksbündig, senkrecht mittig. Gibt die Breite in Zeichenpixeln zurück."""
    font = schrift(groesse)
    if fett:
        for versatz in (0, 0.35 * SS):
            draw.text((px(x) + versatz, px(mitte_y)), wert, font=font, fill=farbe, anchor="lm")
    else:
        draw.text((px(x), px(mitte_y)), wert, font=font, fill=farbe, anchor="lm")
    return int(draw.textlength(wert, font=font) / (DP * SS) * DP)


def breite(draw: ImageDraw.ImageDraw, wert: str, groesse: float) -> float:
    """Textbreite in dp."""
    return draw.textlength(wert, font=schrift(groesse)) / (DP * SS)


def leinwand() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    bild = Image.new("RGB", (BREITE * SS, HOEHE * SS), GRUND)
    draw = ImageDraw.Draw(bild)
    draw.rounded_rectangle(
        [px(RAND), px(RAND), px(BREITE_DP - RAND), px(HOEHE_DP - RAND)],
        radius=px(16),
        fill=FLAECHE,
        outline=LINIE,
        width=SS,
    )
    return bild, draw


def kante(draw: ImageDraw.ImageDraw, farbe: tuple[int, int, int]) -> None:
    """Farbkante links, volle Zeilenhöhe."""
    draw.rounded_rectangle(
        [px(LINKS), px(OBEN), px(LINKS + 3), px(OBEN + ZEILE)],
        radius=px(2),
        fill=farbe,
    )


def balken(draw: ImageDraw.ImageDraw, anteil: float, farbe: tuple[int, int, int]) -> None:
    links = px(LINKS)
    rechts = px(RECHTS)
    oben = px(BALKEN)
    unten = oben + px(BALKEN_HOEHE)
    draw.rounded_rectangle([links, oben, rechts, unten], radius=px(1.5), fill=SPUR)
    ende = links + int((rechts - links) * max(0.0, min(1.0, anteil)))
    if ende > links:
        draw.rounded_rectangle([links, oben, ende, unten], radius=px(1.5), fill=farbe)


def pille(draw: ImageDraw.ImageDraw, rechts: float, wert: str,
          fuell: tuple[int, int, int], schriftfarbe: tuple[int, int, int],
          min_breite: float = 44, groesse: float = 10.5) -> float:
    """Knopf im Widget: 24 dp hoch, runde Enden. Gibt die linke Kante zurück."""
    mitte_y = MITTE
    hoehe = 24
    breite_dp = max(min_breite, breite(draw, wert, groesse) + 20)
    links = rechts - breite_dp
    draw.rounded_rectangle(
        [px(links), px(mitte_y - hoehe / 2), px(rechts), px(mitte_y + hoehe / 2)],
        radius=px(hoehe / 2),
        fill=fuell,
        outline=LINIE,
        width=SS,
    )
    draw.text(
        (px((links + rechts) / 2), px(mitte_y)),
        wert,
        font=schrift(groesse),
        fill=schriftfarbe,
        anchor="mm",
    )
    return links


def knopf_quadrat(draw: ImageDraw.ImageDraw, rechts: float, art: str) -> float:
    """Erfassungs-Knopf: 26 x 24 dp, leise Fläche, Glyphe in Tinte."""
    breite_dp, hoehe = 24, 24
    mitte_y = MITTE
    links = rechts - breite_dp
    draw.rounded_rectangle(
        [px(links), px(mitte_y - hoehe / 2), px(rechts), px(mitte_y + hoehe / 2)],
        radius=px(8),
        fill=KNOPF_LEISE,
    )
    x0 = px((links + rechts) / 2)
    y0 = px(mitte_y)
    if art == "scan":
        for dx in (-7, -3.5, 0, 3.5, 7):
            draw.rectangle([x0 + px(dx) - SS, y0 - px(6), x0 + px(dx) + SS, y0 + px(6)], fill=TINTE)
    elif art == "foto":
        draw.ellipse([x0 - px(6), y0 - px(6), x0 + px(6), y0 + px(6)], outline=TINTE, width=SS)
        draw.rectangle([x0 - px(3), y0 - px(9), x0 + px(2), y0 - px(6)], fill=TINTE)
    else:
        draw.line([x0 - px(6), y0 + px(6), x0 + px(5), y0 - px(6)], fill=TINTE, width=px(0.8))
        draw.polygon(
            [x0 + px(5), y0 - px(6), x0 + px(7), y0 - px(2), x0 + px(2), y0 - px(3)],
            fill=TINTE,
        )
    return links


def fasten() -> None:
    bild, draw = leinwand()
    mitte = MITTE
    kante(draw, GLUT)
    kicker = "FASTEN · 16:8"
    text(draw, links_innen(), mitte, kicker, 8.5, LEISE, fett=True)
    x = links_innen(breite(draw, kicker, 8.5) + 7)
    text(draw, x, mitte, "8:13:25", 17, TINTE, fett=True)
    pille(draw, RECHTS, "Essen", GLUT, AUF_GLUT)
    text(draw, x + breite(draw, "8:13:25", 17) + 6, mitte, "bis 12:00", 9.5, LEISE)
    balken(draw, 0.52, GLUT)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_fasten_vorschau.png")


def heute() -> None:
    bild, draw = leinwand()
    mitte = MITTE
    kante(draw, GLUT)
    text(draw, links_innen(), mitte, "HEUTE", 8.5, LEISE, fett=True)
    x = links_innen(breite(draw, "HEUTE", 8.5) + 7)
    text(draw, x, mitte, "1.240/2.400", 15.5, TINTE, fett=True)
    x += breite(draw, "1.240/2.400", 15.5) + 8
    text(draw, x, mitte, "P 96", 9, LEISE)
    x += breite(draw, "P 96", 9) + 8
    text(draw, x, mitte, "8.123 Schritte", 9, LEISE)
    balken(draw, 0.52, GLUT)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_heute_vorschau.png")


def wasser() -> None:
    bild, draw = leinwand()
    mitte = MITTE
    kante(draw, LAGUNE)
    text(draw, links_innen(), mitte, "WASSER", 8.5, LEISE, fett=True)
    text(draw, links_innen(breite(draw, "WASSER", 8.5) + 7), mitte, "1,4 / 2,5 l", 15.5, TINTE, fett=True)
    rechts = RECHTS
    links500 = pille(draw, rechts, "+500", KNOPF_LEISE, TINTE)
    pille(draw, links500 - 6, "+250", KNOPF_LEISE, TINTE)
    balken(draw, 0.56, LAGUNE)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_wasser_vorschau.png")


def essen() -> None:
    bild, draw = leinwand()
    mitte = MITTE
    kante(draw, GLUT)
    rechts = RECHTS
    for art in ("text", "foto", "scan"):
        rechts = knopf_quadrat(draw, rechts, art) - 4
    text(draw, links_innen(), mitte, "ESSEN", 8.5, LEISE, fett=True)
    x = links_innen(breite(draw, "ESSEN", 8.5) + 7)
    text(draw, x, mitte, "1.240", 15.5, TINTE, fett=True)
    x += breite(draw, "1.240", 15.5) + 7
    text(draw, x, mitte, "P96·K180·F52", 8.5, LEISE)
    balken(draw, 0.52, GLUT)
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / "widget_essen_vorschau.png")


def erholung() -> None:
    bild, draw = leinwand()
    mitte = MITTE
    kante(draw, LAGUNE)
    text(draw, links_innen(), mitte, "ERHOLUNG", 8.5, LEISE, fett=True)
    x = links_innen(breite(draw, "ERHOLUNG", 8.5) + 7)
    text(draw, x, mitte, "7 h 12", 15.5, TINTE, fett=True)
    x += breite(draw, "7 h 12", 15.5) + 8
    text(draw, x, mitte, "Score 78", 9.5, LEISE)
    bereit = "Bereit 74"
    text(draw, RECHTS - breite(draw, bereit, 10.5), mitte, bereit, 10.5, LAGUNE, fett=True)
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
