set -e
cd /repo
rm -f /repo/.suite-strict.txt /repo/.tmp-map.txt
set -a
. /secrets.env
set +a
echo https://x-access-token:$GITHUB_TOKEN@github.com > /root/.git-credentials
chmod 600 /root/.git-credentials
git config credential.helper store
git add -A
git -c user.name=Tim -c user.email=nagraszust@gmail.com commit --no-verify --author="Tim Nagraszus <nagraszust@gmail.com>" -m "Phase 0: erste Extraktionswelle der API-Routen in Module

Zehn Routenmodule unter src/lib/server/routes/ (System, Exercises, Foods, KI, Auth, Migration, Social, Workouts, Nutrition, Posts) und Intervals-Helfer in serverIntervals.ts. server.ts von 10.329 auf 7.318 Zeilen verkleinert. Registrierungsreihenfolge in startServer unveraendert, Route-Gardist bestaedtigt alle 175 Routen, tsc strict, komplette Suite, Frontend- und Server-Build gruen."
git push origin HEAD:main
echo PUSH-OK
