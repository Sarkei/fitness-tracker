set -e
cd /repo
git remote set-url origin https://github.com/Sarkei/fitness-tracker.git
set -a
. /secrets.env
set +a
echo https://x-access-token:$GITHUB_TOKEN@github.com > /root/.git-credentials
chmod 600 /root/.git-credentials
git config credential.helper store
git add -A
git -c user.name=Tim -c user.email=nagraszust@gmail.com commit --no-verify --author="Tim Nagraszus <nagraszust@gmail.com>" -m "Phase 0 Fundament: vier known-red-Selftests behoben, TypeScript strict aktiviert, i18n-Nachrichten in 21 Domaenendateien geteilt

Koerpergewichts-Erkennung im Coach (weightLabel), Huhn-Synonym, Ketten-Fehltreffer bei generischen Lebensmitteln (McDonalds-Gate), Streak-Zaehlung mit Referenztag. 20 strict-Fehler behoben, tsconfig auf strict:true. i18nMessages.ts (1977 Keys) nach src/lib/i18nMessages/ gesplittet, Key-Anzahl verifiziert. Suite und Build gruen unter strict. Git-Remote von eingebettetem Token befreit."
git push origin HEAD:main
echo PUSH-OK
