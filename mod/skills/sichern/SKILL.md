---
name: sichern
description: Die Arbeit dieser Sitzung mit Git sichern, ohne fremde Dateien mitzunehmen, und sagen, was ungesichert bleibt. Nimm ihn, wenn der Mensch „sichern“ sagt, auf „Jetzt sichern“ klickt oder der Harness an ungesicherte Dateien erinnert.
---

# Sichern

Sichern heißt: ein Commit auf diesem Rechner. Hochgeladen wird dabei nichts.

1. **Ansehen:** `git status --short` in jedem Repo, in dem du gearbeitet hast. `harness repo stand` zeigt den Zweig und die Zahl der Dateien.
2. **Trennen:** Zu dir gehören nur Dateien, die du in dieser Sitzung geändert oder angelegt hast. Arbeiten mehrere Sitzungen im selben Ordner, liegt dort auch fremde Arbeit; die lässt du, wie sie ist. Ausnahme: die Dateien, die das Einrichten von super-board angelegt hat (`harness software stand --projekt <Name>` nennt ihre Zahl). Sie gehören ins Git des Projekts, in einem eigenen Commit.
3. **Nachsehen, was nie hineingehört:** Zugangsdaten, `settings.local.json`, `.accounts/`, `.secrets/`, `runtime/`, geschützte Daten der Firma und große Ausgaben.
4. **Sichern:** `git add <Dateien>`, dann `git commit -m "<was sich ändert> (#<Karte>)" -- <Dateien>`. Nie `git add -A`, nie mit übersprungenen Prüfungen.
5. **Sagen:** was gesichert ist und welche Dateien ungesichert liegen bleiben, mit deiner Vermutung, wem sie gehören.

Hochladen ist ein eigener Schritt: der eigene Zweig, wenn die Karte ihn braucht, oder `main`. Bei Hauptzweig, Live stellen, Datenbank im Netz und Kaufen gilt allein der Schalter (`harness einstellung zeigen`): an ohne Rückfrage, aus nur mit Ja. Vor jedem Zurücksetzen oder Verwerfen sicherst du zuerst den Stand.
