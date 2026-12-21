#!/bin/sh
set -e
apk add --no-cache git >/dev/null 2>&1
cd /repo
git add -A
git -c user.name="Tim Nagraszus" -c user.email="nagraszust@gmail.com" commit --no-verify -q -m "Fitness 4.8.0: Paketname korrigiert, STAND auf den aktuellen Stand gebracht"
git log --oneline -1
git rev-parse --short HEAD
rm -f .git-commit.sh
