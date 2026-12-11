#!/usr/bin/env python3
"""Vorschaubilder für die Android-Widgets (previewImage).

Android 12+ zeigt `previewLayout` (das echte Layout, siehe
`widget-vorschau-layouts.py`). Ältere Launcher und manche Hersteller nehmen
`previewImage`. Ohne das Bild steht im Widget-Katalog nur ein leeres Kästchen —
deshalb hier gezeichnet, im 4x1-Format.

Das Skript zeichnet dieselbe Aufteilung wie die echten Layouts: Fläche mit
1-dp-Haarlinie, links ein schmaler Farbstreifen, zwei Zeilen als Block, Balken
unten. Maße in dp, damit Vorschau und Widget nicht auseinanderlaufen.

Aufruf:

    python3 scripts/widget-vorschau.py

Farben kommen aus derselben Solar-Palette wie die App (hell, weil das Bild
nicht zwischen hell und dunkel unterscheiden kann).
"""
from __future__ import annotations

import pathlib

from PIL import Image, ImageChops, ImageDraw, ImageFont

WURZEL = pathlib.Path(__file__).resolve().parent.parent
ZIEL = WURZEL / "twa" / "app" / "src" / "main" / "res" / "drawable-nodpi"

# Solar, hell
FLAECHE_OBEN = (0xFF, 0xFF, 0xFF)
FLAECHE_UNTEN = (0xF8, 0xF1, 0xEA)
LINIE = (0xE7, 0xE0, 0xD9)
TINTE = (0x17, 0x10, 0x12)
ZWEIT = (0x3B, 0x30, 0x36)
LEISE = (0x6F, 0x60, 0x68)
GLUT = (0xD9, 0x3F, 0x12)
GLUT_HELL = (0xE8, 0x50, 0x1F)
GLUT_TEXT = (0xB8, 0x33, 0x0C)
AUF_GLUT = (0x2A, 0x0B, 0x00)
LAGUNE = (0x08, 0x77, 0x6B)
LAGUNE_HELL = (0x0F, 0x9C, 0x8B)
LAGUNE_TEXT = (0x05, 0x6B, 0x61)
SPUR = (0xEA, 0xE3, 0xDC)
KNOPF_LEISE = (0xF8, 0xF1, 0xEA)
GRUND = (0xF3, 0xEC, 0xE4)

# 4x1: 250 x 40 dp. Gezeichnet wird mit 4x Überabtastung je dp.
DP = 4
SS = 4
BREITE_DP, HOEHE_DP = 250, 40
BREITE, HOEHE = BREITE_DP * DP, HOEHE_DP * DP

# Maße aus den echten Layouts, auf die 4x1-Vorschau umgerechnet (Faktor 0,53).
RAND = 2.0
RADIUS = 10.0
KANTE = 2.1
KANTE_ABSTAND = 5.3
INNEN_LINKS = 6.4
INNEN_RECHTS = 7.4
INNEN_OBEN = 5.0
ZEILE_A = 9.5
ZEILE_B = 22.0
BALKEN_Y = 31.0
BALKEN_HOEHE = 2.0

LINKS = RAND + KANTE_ABSTAND + KANTE + INNEN_LINKS
RECHTS = BREITE_DP - RAND - INNEN_RECHTS


def px(dp: float) -> int:
    return int(round(dp * DP * SS))


def schrift(dp_groesse: float) -> ImageFont.FreeTypeFont:
    return ImageFont.load_default(size=max(1, px(dp_groesse)))


def text(draw: ImageDraw.ImageDraw, x: float, mitte_y: float, wert: str, groesse: float,
         farbe: tuple[int, int, int], fett: bool = False) -> float:
    """Text linksbündig, senkrecht mittig. Gibt die Breite in dp zurück."""
    font = schrift(groesse)
    if fett:
        for versatz in (0, 0.3 * SS):
            draw.text((px(x) + versatz, px(mitte_y)), wert, font=font, fill=farbe, anchor="lm")
    else:
        draw.text((px(x), px(mitte_y)), wert, font=font, fill=farbe, anchor="lm")
    return draw.textlength(wert, font=font) / (DP * SS)


def breite(draw: ImageDraw.ImageDraw, wert: str, groesse: float) -> float:
    """Textbreite in dp."""
    return draw.textlength(wert, font=schrift(groesse)) / (DP * SS)


def leinwand(kante_farbe: tuple[int, int, int]) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    """Karte wie in widget_flaeche.xml plus linker Farbstreifen.

    Kein umlaufender Rahmen: die Fläche ist einfarbig im Verlauf, darüber eine
    1-dp-Haarlinie; die Farbe steckt allein im 4-dp-Streifen links, der oben und
    unten 16 dp Abstand zur Kante hat (widget_rail.xml).
    """
    breite, hoehe = BREITE * SS, HOEHE * SS
    bild = Image.new("RGB", (breite, hoehe), GRUND)
    draw = ImageDraw.Draw(bild)
    karte = [px(RAND), px(RAND), px(BREITE_DP - RAND), px(HOEHE_DP - RAND)]

    verlauf = Image.new("RGB", (breite, hoehe), FLAECHE_OBEN)
    zeichner = ImageDraw.Draw(verlauf)
    oben, unten = px(RAND), px(HOEHE_DP - RAND)
    for y in range(oben, unten):
        anteil = (y - oben) / max(1, unten - oben)
        zeichner.line(
            [(0, y), (breite, y)],
            fill=tuple(round(a + (b - a) * anteil) for a, b in zip(FLAECHE_OBEN, FLAECHE_UNTEN)),
        )
    maske = Image.new("L", (breite, hoehe), 0)
    ImageDraw.Draw(maske).rounded_rectangle(karte, radius=px(RADIUS), fill=255)
    bild.paste(verlauf, (0, 0), maske)
    draw.rounded_rectangle(karte, radius=px(RADIUS), outline=LINIE, width=SS)

    # Farbstreifen links, 16 dp Abstand oben und unten (auf die Vorschau
    # umgerechnet), 2 dp Radius.
    abstand = 16 * 0.53
    streifen = [
        px(RAND + KANTE_ABSTAND),
        px(RAND + abstand),
        px(RAND + KANTE_ABSTAND + KANTE),
        px(HOEHE_DP - RAND - abstand),
    ]
    if streifen[3] <= streifen[1]:
        streifen[1], streifen[3] = px(RAND + 6), px(HOEHE_DP - RAND - 6)
    draw.rounded_rectangle(streifen, radius=px(2), fill=kante_farbe)
    return bild, draw


def balken(draw: ImageDraw.ImageDraw, anteil: float, farbe: tuple[int, int, int],
           hell: tuple[int, int, int]) -> None:
    links, rechts = px(LINKS), px(RECHTS)
    oben = px(BALKEN_Y)
    unten = oben + px(BALKEN_HOEHE)
    draw.rounded_rectangle([links, oben, rechts, unten], radius=px(BALKEN_HOEHE / 2), fill=SPUR)
    ende = links + int((rechts - links) * max(0.0, min(1.0, anteil)))
    if ende > links:
        draw.rounded_rectangle([links, oben, ende, unten], radius=px(BALKEN_HOEHE / 2), fill=farbe)


def pille(draw: ImageDraw.ImageDraw, rechts: float, wert: str,
          fuell: tuple[int, int, int], schriftfarbe: tuple[int, int, int],
          min_breite: float = 30, groesse: float = 6) -> float:
    """Knopf im Widget: weiche Akzentfläche, 16 dp hoch. Gibt die linke Kante zurück."""
    mitte_y = ZEILE_B
    hoehe = 16
    breite_dp = max(min_breite, breite(draw, wert, groesse) + 14)
    links = rechts - breite_dp
    draw.rounded_rectangle(
        [px(links), px(mitte_y - hoehe / 2), px(rechts), px(mitte_y + hoehe / 2)],
        radius=px(hoehe / 2),
        fill=fuell,
    )
    draw.text(
        (px((links + rechts) / 2), px(mitte_y)),
        wert,
        font=schrift(groesse),
        fill=schriftfarbe,
        anchor="mm",
    )
    return links


def knopf_quadrat(draw: ImageDraw.ImageDraw, rechts: float, art: str,
                  fuell: tuple[int, int, int], strich: tuple[int, int, int]) -> float:
    """Erfassungs-Knopf: 16 x 16 dp, Glyphe in Strichfarbe."""
    breite_dp, hoehe = 16, 16
    mitte_y = ZEILE_B
    links = rechts - breite_dp
    draw.rounded_rectangle(
        [px(links), px(mitte_y - hoehe / 2), px(rechts), px(mitte_y + hoehe / 2)],
        radius=px(hoehe / 2),
        fill=fuell,
    )
    x0 = px((links + rechts) / 2)
    y0 = px(mitte_y)
    if art == "scan":
        for dx in (-4, -2, 0, 2, 4):
            draw.rectangle([x0 + px(dx) - SS, y0 - px(3.5), x0 + px(dx) + SS, y0 + px(3.5)], fill=strich)
    elif art == "foto":
        draw.ellipse([x0 - px(3.5), y0 - px(3.5), x0 + px(3.5), y0 + px(3.5)], outline=strich, width=SS)
    else:
        draw.line([x0 - px(3.5), y0 + px(3), x0 + px(2), y0 - px(3)], fill=strich, width=px(0.5))
        draw.polygon(
            [x0 + px(2.5), y0 - px(3.5), x0 + px(4), y0 - px(1.5), x0 + px(1), y0 - px(1.5)],
            fill=strich,
        )
    return links


def kopfzeile(draw: ImageDraw.ImageDraw, etikett: str) -> None:
    text(draw, LINKS, ZEILE_A, etikett, 5.3, GLUT_TEXT, fett=True)


def speichern(bild: Image.Image, name: str) -> None:
    bild.resize((BREITE, HOEHE), Image.LANCZOS).save(ZIEL / f"{name}.png")


def fasten() -> None:
    bild, draw = leinwand(GLUT)
    kopfzeile(draw, "FASTEN · 20:4")
    x = LINKS + breite(draw, "FASTEN · 20:4", 5.3) + 5
    draw.rounded_rectangle(
        [px(x), px(ZEILE_A - 4.8), px(x + breite(draw, "Tag 19", 5) + 8), px(ZEILE_A + 4.8)],
        radius=px(4.8),
        fill=KNOPF_LEISE,
    )
    draw.text((px(x + 4), px(ZEILE_A)), "Tag 19", font=schrift(5), fill=GLUT_TEXT, anchor="lm")

    text(draw, LINKS, ZEILE_B, "16:41:01", 14.8, TINTE, fett=True)
    pille(draw, RECHTS, "Essen", GLUT, AUF_GLUT)
    bis = "bis 16:00"
    text(draw, RECHTS - breite(draw, "Essen", 6) - 14 - breite(draw, bis, 5.8) - 4, ZEILE_B, bis, 5.8, LEISE)
    balken(draw, 0.17, GLUT, GLUT_HELL)
    speichern(bild, "widget_fasten_vorschau")


def heute() -> None:
    bild, draw = leinwand(GLUT)
    kopfzeile(draw, "HEUTE")
    makros = "P 96 · K 148 · F 62 g"
    text(draw, RECHTS - breite(draw, makros, 5.3), ZEILE_A, makros, 5.3, ZWEIT)
    text(draw, LINKS, ZEILE_B, "1.240", 14.8, TINTE, fett=True)
    x = LINKS + breite(draw, "1.240", 14.8) + 3
    text(draw, x, ZEILE_B + 2, "kcal", 5.8, LEISE)
    x += breite(draw, "kcal", 5.8) + 3
    text(draw, x, ZEILE_B + 2, "von 2.850", 5.8, LEISE)
    schritte = "8.420 Schritte"
    text(draw, RECHTS - breite(draw, schritte, 5.3), ZEILE_B + 2, schritte, 5.3, ZWEIT)
    balken(draw, 0.435, GLUT, GLUT_HELL)
    speichern(bild, "widget_heute_vorschau")


def wasser() -> None:
    bild, draw = leinwand(GLUT)
    kopfzeile(draw, "WASSER")
    text(draw, RECHTS - breite(draw, "56 %", 5.3), ZEILE_A, "56 %", 5.3, GLUT_TEXT, fett=True)
    text(draw, LINKS, ZEILE_B, "1,4", 14.8, TINTE, fett=True)
    x = LINKS + breite(draw, "1,4", 14.8) + 3
    text(draw, x, ZEILE_B + 2, "l", 5.8, LEISE)
    x += breite(draw, "l", 5.8) + 3
    text(draw, x, ZEILE_B + 2, "von 2,5 l", 5.8, LEISE)
    links500 = pille(draw, RECHTS, "+500", KNOPF_LEISE, TINTE, min_breite=24, groesse=5.6)
    pille(draw, links500 - 3, "+250", KNOPF_LEISE, TINTE, min_breite=24, groesse=5.6)
    balken(draw, 0.56, GLUT, GLUT_HELL)
    speichern(bild, "widget_wasser_vorschau")


def essen() -> None:
    bild, draw = leinwand(GLUT)
    kopfzeile(draw, "ESSEN")
    makros = "P 96 · K 148 · F 62 g"
    text(draw, RECHTS - breite(draw, makros, 5.3), ZEILE_A, makros, 5.3, ZWEIT)
    text(draw, LINKS, ZEILE_B, "1.240", 14.8, TINTE, fett=True)
    x = LINKS + breite(draw, "1.240", 14.8) + 3
    text(draw, x, ZEILE_B + 2, "kcal", 5.8, LEISE)
    x += breite(draw, "kcal", 5.8) + 3
    text(draw, x, ZEILE_B + 2, "von 2.850", 5.8, LEISE)
    rechts = RECHTS
    for art in ("text", "foto", "scan"):
        links = knopf_quadrat(
            draw,
            rechts,
            art,
            GLUT if art == "scan" else KNOPF_LEISE,
            AUF_GLUT if art == "scan" else TINTE,
        )
        rechts = links - 2.6
    balken(draw, 0.435, GLUT, GLUT_HELL)
    speichern(bild, "widget_essen_vorschau")


def erholung() -> None:
    bild, draw = leinwand(GLUT)
    kopfzeile(draw, "ERHOLUNG")
    x = LINKS + breite(draw, "ERHOLUNG", 5.3) + 5
    draw.rounded_rectangle(
        [px(x), px(ZEILE_A - 4.8), px(x + breite(draw, "Bereit 78", 5) + 8), px(ZEILE_A + 4.8)],
        radius=px(4.8),
        fill=KNOPF_LEISE,
    )
    draw.text((px(x + 4), px(ZEILE_A)), "Bereit 78", font=schrift(5), fill=GLUT_TEXT, anchor="lm")
    text(draw, RECHTS - breite(draw, "Score 82", 5.3), ZEILE_A, "Score 82", 5.3, ZWEIT)
    text(draw, LINKS, ZEILE_B, "7 h 12", 14.8, TINTE, fett=True)
    balken(draw, 0.72, GLUT, GLUT_HELL)
    speichern(bild, "widget_erholung_vorschau")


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
