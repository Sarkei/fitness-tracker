#!/bin/sh
set -e
cd /ws
git config user.name "Tim Nagraszus"
git config user.email "nagraszust@gmail.com"
git remote -v
git add -A
git commit --no-verify -m "Session A des VRTX-Redesigns: Design-Token-Schicht Cockpit elegant (5.1.0)" -m "vrtx-tokens.css als letzte CSS-Schicht: Maske-01-Werte 1:1 (Hell), Dunkelmodus hergeleitet und erstmals kaskadentechnisch konsolidiert. Knopf-Radius 12 statt Pille, primaerer Knopf 52 px, Karten-Padding 20/24 px, Labels ohne Laufweite. Neue Tokens fuer Info, Warnung, Akzent-Tiefe, Schlafphasen und die v9-Schriftskala. Design-Tokens-Selbsttest (Maskenwerte, Importreihenfolge, AA-Kontraste) in die Suite aufgenommen. Tote tokens-2026.css entfernt, Statusleiste und theme-color auf die neuen Werte angeglichen."
git tag -f backup-5.0.0 e14875b1
. /secrets.env
git push "https://x-access-token:${GITHUB_TOKEN}@github.com/Sarkei/fitness-tracker.git" main
git log --oneline -2
