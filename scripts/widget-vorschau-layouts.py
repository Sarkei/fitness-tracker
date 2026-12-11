#!/usr/bin/env python3
"""Vorschau-Layouts für den Widget-Katalog, erzeugt aus den echten Layouts.

Android 12+ zeigt im Widget-Katalog `previewLayout`. Das ist ein eigenes Layout
mit Beispielwerten, weil ein leeres Widget im Katalog lieblos wirkt. Bisher
wurde es als verkleinerte Kopie von Hand gepflegt — bei jeder Design-Änderung
zwei Stellen, und genau da laufen Vorschau und Widget auseinander.

Dieses Skript liest `widget_<name>.xml`, verkleinert alle dp- und sp-Werte um
denselben Faktor wie bisher (0,62), setzt Beispieltexte und Beispielstände ein
und schreibt `widget_<name>_vorschau.xml`. Die echten Layouts bleiben
unangetastet, Kommentare inklusive.

Aufruf:

    python3 scripts/widget-vorschau-layouts.py           # schreiben
    python3 scripts/widget-vorschau-layouts.py --pruefen  # nur vergleichen

Nach jeder Änderung an einem Widget-Layout einmal laufen lassen und das
Ergebnis mit `--pruefen` im Git-Diff ansehen.
"""
from __future__ import annotations

import pathlib
import re
import sys

WURZEL = pathlib.Path(__file__).resolve().parent.parent
LAYOUTS = WURZEL / "twa" / "app" / "src" / "main" / "res" / "layout"

# Der Katalog zeigt die Karte kleiner als sie auf dem Homescreen ist.
FAKTOR = 0.62
VORSCHAU_BREITE_DP = 186

# Beispielwerte je Widget: Kennung → Text.
BEISPIELE: dict[str, dict[str, str]] = {
    "fasten": {
        "w_fasten_kicker": "FASTEN · 20:4",
        "w_fasten_serie": "Tag 19",
        "w_fasten_uhr": "16:41:01",
        "w_fasten_bis": "bis 16:00",
    },
    "heute": {
        "w_heute_kcal": "1.240",
        "w_heute_ziel": "von 2.850",
        "w_heute_makros": "P 96 · K 148 · F 62 g",
        "w_heute_schritte": "8.420 Schritte",
    },
    "wasser": {
        "w_wasser_stand": "1,4",
        "w_wasser_ziel": "von 2,5 l",
        "w_wasser_prozent": "56 %",
    },
    "essen": {
        "w_essen_kcal": "1.240",
        "w_essen_ziel": "von 2.850",
        "w_essen_makros": "P 96 · K 148 · F 62 g",
    },
    "erholung": {
        "w_erholung_schlaf": "7 h 12",
        "w_erholung_bereit": "Bereit 78",
        "w_erholung_score": "Score 82",
    },
}

# Balkenstände je Widget (Promille von 1000). Ohne Eintrag bleibt 0.
BALKEN: dict[str, int] = {
    "fasten": 460,
    "heute": 435,
    "wasser": 560,
    "essen": 435,
    "erholung": 720,
}

KOPF = """<?xml version="1.0" encoding="utf-8"?>
<!--
    ERZEUGT aus {quelle} von scripts/widget-vorschau-layouts.py.
    Nicht hier ändern: Layout dort anpassen, Skript laufen lassen.
    Nur für den Widget-Katalog (previewLayout), nie zur Laufzeit: Beispielwerte,
    alle Maße auf {faktor} verkleinert, damit der Katalog die Karte ungeschnitten
    zeigt.
-->
"""

DIMENSION = re.compile(r'(android:[a-zA-Z_]+=")(-?\d+(?:\.\d+)?)(dp|sp)"')


def zahl(wert: float) -> str:
    """9.3 statt 9.30, 12 statt 12.0 — so bleibt der Diff lesbar."""
    gerundet = round(wert, 2)
    if gerundet == int(gerundet):
        return str(int(gerundet))
    return f"{gerundet:g}"


def verkleinere(text: str) -> str:
    def ersetze(treffer: re.Match[str]) -> str:
        return f"{treffer.group(1)}{zahl(float(treffer.group(2)) * FAKTOR)}{treffer.group(3)}\""

    return DIMENSION.sub(ersetze, text)


def element_um(text: str, kennung: str) -> tuple[int, int]:
    """Spanne des Elements, das diese Kennung trägt."""
    stelle = text.find(f'android:id="@+id/{kennung}"')
    if stelle < 0:
        raise SystemExit(f"Kennung fehlt im Layout: {kennung}")
    start = text.rfind("<", 0, stelle)
    ende = text.find("/>", stelle)
    if start < 0 or ende < 0:
        raise SystemExit(f"Element nicht lesbar: {kennung}")
    return start, ende + 2


def setze_text(text: str, kennung: str, wert: str) -> str:
    """Beispieltext im Element setzen — vorhandenen Text ersetzen, nicht doppeln."""
    start, ende = element_um(text, kennung)
    block = text[start:ende]
    if 'android:text="' in block:
        block = re.sub(r'android:text="[^"]*"', f'android:text="{wert}"', block, count=1)
    else:
        block = block.replace(
            f'android:id="@+id/{kennung}"',
            f'android:id="@+id/{kennung}"\n                android:text="{wert}"',
            1,
        )
    return text[:start] + block + text[ende:]


def chronometer_zu_text(text: str, kennung: str, wert: str) -> str:
    """Ein Chronometer zeigt im Katalog 00:00 — dort steht ein Beispielwert."""
    start, ende = element_um(text, kennung)
    block = text[start:ende]
    if "<Chronometer" not in block:
        return text
    block = block.replace("<Chronometer", "<TextView")
    block = re.sub(r'\n[ \t]*android:(countDown|format)="[^"]*"', "", block)
    block = block.replace(
        f'android:id="@+id/{kennung}"',
        f'android:id="@+id/{kennung}"\n                android:text="{wert}"',
        1,
    )
    return text[:start] + block + text[ende:]


def setze_balken(text: str, wert: int) -> str:
    """Erster Balken im Layout bekommt einen sichtbaren Stand."""
    return re.sub(r'android:progress="0"', f'android:progress="{wert}"', text, count=1)


def baue(name: str) -> str:
    quelle = LAYOUTS / f"widget_{name}.xml"
    text = quelle.read_text(encoding="utf-8")

    rumpf = text.split("\n", 1)[1] if text.startswith("<?xml") else text
    text = KOPF.format(quelle=quelle.name, faktor=zahl(FAKTOR)).rstrip("\n") + "\n" + rumpf

    for kennung, wert in BEISPIELE.get(name, {}).items():
        if kennung == "w_fasten_uhr":
            text = chronometer_zu_text(text, kennung, wert)
        else:
            text = setze_text(text, kennung, wert)

    text = verkleinere(text)
    text = setze_balken(text, BALKEN.get(name, 0))

    # Breite der Karte im Katalog: fest, damit sie ungeschnitten erscheint.
    text = text.replace('android:layout_width="match_parent"', f'android:layout_width="{VORSCHAU_BREITE_DP}dp"', 1)
    return text


def main() -> int:
    pruefen = "--pruefen" in sys.argv
    abweichend = 0
    for name in BEISPIELE:
        ziel = LAYOUTS / f"widget_{name}_vorschau.xml"
        neu = baue(name)
        alt = ziel.read_text(encoding="utf-8") if ziel.exists() else ""
        if neu == alt:
            print(f"{ziel.name}: unverändert")
            continue
        abweichend += 1
        if pruefen:
            print(f"{ziel.name}: würde sich ändern")
        else:
            ziel.write_text(neu, encoding="utf-8")
            print(f"{ziel.name}: geschrieben")
    if pruefen and abweichend:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
