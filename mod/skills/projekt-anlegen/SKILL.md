---
name: projekt-anlegen
description: Ein neues Projekt im Harness anlegen (Ordner, Git, Repo auf GitHub, Board, erste Karte) oder ein vorhandenes Repo dazuholen. Nimm ihn, wenn der Mensch „neues Projekt“ wählt oder ein Projekt noch fehlt.
---

# Projekt anlegen

**Der Name:** Das Projekt, sein Ordner und sein Repo auf GitHub heißen gleich: Kleinbuchstaben, Ziffern und Bindestriche, zum Beispiel `website-verein`. Der Ordner liegt unter `user-projects/`, nie in einem anderen Projekt.

1. **Klären:** Worum geht es, wie soll es heißen, und gibt es das Repo schon? Was du selbst nachsehen kannst, fragst du nicht.
2. **Ordner:** Ein vorhandenes Repo holst du mit `harness konto run -- git clone <Adresse> user-projects/<Name>`. Für ein neues legst du den Ordner an und darin `git init -b main` mit einer kurzen `README.md` und einer `.gitignore` als erstem Commit.
3. **Eintragen:** `harness projekt eintragen --projekt <Name>`. Damit gelten Plugin und Git-Schutz auch dort.
4. **Repo auf GitHub:** Karten gibt es nur mit einem Repo, und der Harness legt nie von selbst eins an. Frag den Menschen, unter welchem Konto oder welcher Organisation es liegen soll und ob es privat ist (Empfehlung: ja). Erst nach seinem Ja: `harness konto run -- gh repo create <Konto>/<Name> --private --source user-projects/<Name>`. Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja.
5. **Board:** Das legt der Mensch mit einem Klick an: im Fenster unter Einstellungen, „Board einrichten“.
6. **Profil und Weg:** Sag ihm, welches Zugangs-Profil und welcher Arbeitsweg für das Projekt gelten (`harness einstellung zeigen --projekt <Name>`). Auf dem erweiterten Weg und dem Software-Weg richtet `harness software einrichten --projekt <Name>` super-board ein.
7. **Liegen schon Aufgaben darin** (Listen, alte Karten, ein Plan)? Dann biete den Import an: Skill `import`.

Danach beginnt die Arbeit wie immer mit einer Karte: Skill `arbeitsweg`.
