# Testläufe: super-board an Karten ohne Code

**Frage:** Wo scheitern die Skills von super-board, wenn eine Karte keinen Code verlangt? Nur dafür darf es einen Zusatz geben (Festlegung vom 24.12.2026: „Angepasst wird nur, wo ein Testlauf zeigt, dass ein Skill bei Arbeit ohne Code scheitert, und dann als kurzer Zusatz zum Skill, nie als Neubau.“).

**Aufbau:** super-board 3.3.0, eingerichtet mit `harness software einrichten` in einem Wegwerf-Projekt mit dem Ersatz-GitHub aus `tests/stand-in`. Eine Auftragskarte auf dem erweiterten Weg („Willkommensblatt für neue Mitglieder“), dazu Unterkarten auf dem direkten Weg: ein Text, eine Checkliste und drei Betreffzeilen, die nur an der Karte stehen. Gestartet wurde das Laufskript von super-board, so umhüllt, wie es der Harness beim Start tut (`mod/core/models/workflow.mjs`), mit den Modellen aus den Einstellungen. Echte Agenten, 24.12.2026.

**Grenzen:** Die Läufe starteten in einer Sitzung, in der noch die alte Fassung des Plugins lief. Regeln, Rollentexte und die Kennung je Agent, die im echten Plugin der Hook mitgibt, standen darum im Auftrag. Der Anfang des Laufs (`/super-board run`: Karten holen und beanspruchen) lief nicht mit; das Beanspruchen geschah von Hand.

## Was ohne Zusatz geschah

| Agent | Beobachtet | Darum der Zusatz |
| --- | --- | --- |
| Vorprüfung | Lauf 2: hielt alle drei Karten an. Bei den Betreffzeilen, weil „ein Pull Request mit Änderung“ dafür nicht möglich sei; bei allen dreien wegen des Etiketts „weg:direkt“, das die alte Fassung in dieser Sitzung noch als „du mit dem Menschen“ beschrieb | `vorpruefung.md` |
| Bauer | Lauf 1: schrieb den Text richtig, legte aber Code-Kopie und Zweig an und wollte hochladen; das hielt die Freigabe-Sperre an, die Karte landete in Blocked | `bauer.md` |
| Tester | Lauf 3: kam zurecht, prüfte in einer eigenen Kopie jedes Kriterium und schob die Karte weiter | keiner nötig, nur die Klarstellung, dass es keinen Pull Request gibt |
| Prüfer | Lauf 3: suchte den Commit auf GitHub, wo er nicht liegt. Der dritte Lesefehler hielt den ganzen Lauf an | `pruefer.md` |

Lauf 1 zeigte außerdem, dass `harness karte beginnen` und `karte haken` Karten ablehnten, die super-board für das Agentenkonto beansprucht hatte. Seitdem gehören die Karten eines Laufs den Agenten dieses Laufs.

## Mit Zusatz

LAUF4

## Was daraus folgt

- Die vier Zusätze liegen in `mod/core/software/zusatz/`. Der Harness hängt sie nur an Karten ohne Code (Etikett „direkt“, „einfach“ oder „erweitert“, deren Auftrag nicht auf dem Software-Weg läuft); an Karten mit Code hängt nichts.
- Ändert super-board seine Skills, gehört dieser Lauf wiederholt: `tests/stand-in/README.md` erklärt den Aufbau.
