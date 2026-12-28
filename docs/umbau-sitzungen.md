# Umbau: Rollen als sichtbare Sitzungen, alles als Schalter

Karte 2. Grundlage ist der Bericht vom 28.12.2026 (`BERICHT-HARNESS-REPARATUR.md` im Harness-Ordner). Hier steht, was die Messung ergab und wie darum gebaut wird.

## Gemessen in der laufenden App (28.12.2026)

| Frage | Ergebnis |
|---|---|
| Neue Sitzung im Zug des Menschen | geht, auch aus einer Sitzung, die selbst gestartet wurde |
| Neue Sitzung im Zug der Uhr | abgelehnt (automatische Prüfung der App) |
| Nachricht und Archivieren im Zug der Uhr | geht |
| Weckruf (ScheduleWakeup) ohne /loop | geht, rundet auf volle Minuten |
| Weckruf, wenn der Prozess endet | wird noch gemessen; eine Nachricht weckt die Sitzung auch ohne Prozess |
| Verschiedene Berechtigungsstufen | die Nachricht kommt an, aber verspätet, und der Absender erfährt davon nichts |
| Aufwand über dem eigenen beim Start | wird still gesenkt (xhigh verlangt, medium bekommen) |
| Modell und Aufwand nachträglich | bis zur eigenen Stufe ohne Rückfrage, darüber fragt die App den Menschen |
| Sitzung mit gestelltem Weckruf | gilt als „arbeitet“ und lässt sich nicht archivieren |
| Alle gestarteten Sitzungen fertig | die App weckt den Orchestrator selbst |

## Aufbau

1. **Einstellungen.** Jede Einstellung steht in `core/lib/defaults.mjs`. Gesucht wird sie bei Karte, Auftragskarte, Sitzung, Orchestrator, Projekt, Harness; die erste gesetzte gilt. Nur was den Rechner oder das Fenster beschreibt (Aussehen, Kontenordner, Quelle, Import), gibt es einmal (`nurHarness`). `resolveFor(settings, ziel)` legt die geltenden Werte über die Wurzel, damit jeder Leser (`ctx.settings.board.runden`) die Vererbung bekommt. `effective` sagt dazu, ob ein Wert gesetzt oder mitgeliefert ist.
2. **Karten-Ebene.** Werte je Karte stehen in der Einstellungsdatei unter `karten["<Projekt>#<Nummer>"]`. Der Arbeitsweg einer Karte bleibt ihr Etikett.
3. **Orchestrator.** Der Startauftrag jeder Rollensitzung trägt die Zeilen „Agententyp: …“ und „Orchestrator: <Titel> (<App-Kennung>, <Sitzung>)“. Der Harness schreibt die zweite selbst hinein und merkt sie in beiden Sitzungen. An der Karte steht sie sichtbar im Statuskommentar.
4. **Ausführungsform.** `subagenten` (am Anfang aus) sperrt Agent, Task und Workflow, auch Leseagenten und Läufe mit lokalem Modell. Fehlt die Zeile „Agententyp: …“, hält der Start an. Rollen erben die Berechtigungsstufe. Jede Rolle läuft mit dem Modell und dem Aufwand, die für sie gelten. Senkt die App einen Wert beim Start, setzt der Harness den geltenden Wert danach durch; wie das ohne Rückfrage geht, ist noch zu messen. Nur wenn es nicht geht, hält er an und sagt es. Still schwächer arbeitet keine Rolle.
5. **Verteilen.** super-board kennt nur unsichtbare Laufarten (`workflow`, `claude-p`). Darum verteilt der Harness: `harness rollen plan` nennt die Sitzungen, die im ersten Zug starten; `harness rollen uebergeben` prüft eine Karte und gibt den Text für die Nachricht aus; `harness rollen stand` ist der Durchgang der Uhr. Die Skills von super-board bleiben die Anleitung für Bauen, Testen und Prüfen.
6. **Uhr.** `uhr.minuten` (15, 1 bis 60). Der Orchestrator stellt nach jedem Durchgang ScheduleWakeup. Der Harness merkt den nächsten Weckruf, hält das Ende eines Zuges an, wenn Sitzungen offen sind und keine Uhr läuft, und der Mod stößt an, wenn ein Weckruf ausgefallen ist (Neustart).
7. **Rückmeldung.** `rueckmeldung` (an). Eine Rolle beendet ihren Zug nicht, bevor sie dem Orchestrator per SendMessage berichtet hat.
8. **Auto-Modus.** `auto` (aus). `ready`, `fragenSelbst` und `archivieren` folgen ihm, solange sie nirgends gesetzt sind. Selbst gegebene Antworten schreibt `harness karte antwort` in fester Form an die Karte.
9. **Freigaben.** Statt einer Sperre fünf Schalter: `nachMain`, `liveStellen`, `datenbankNetz`, `githubLoeschen`, `geldZugaenge`, alle aus. `sperren.freigabe` und `sperren.loeschschutz` gehen darin auf (Fassung 3 der Datei zieht sie nach).
10. **Auftragszweig.** `harness auftrag zweig|zusammenfuehren|nach-main`. Geprüfte Karten kommen auf den Auftragszweig, nach main geht der ganze Auftrag in einem Stück. super-board bekommt ihn als Ziel; seine eigenen Ausnahmen stehen auf aus und bleiben als Einstellungen erreichbar.
11. **Seitenleiste.** Der Kern liefert die Beschreibung jedes Feldes mit; die Leiste zeichnet daraus alle Einstellungen, gruppiert und auf- und zuklappbar. Ein Test zählt nach.
12. **Regeln des Owners.** `.rootwork-harness/owner-regeln.md` im Harness-Ordner, nicht im Plugin: Eine Aktualisierung überschreibt sie nie.
13. **Model Router.** Owner 28.12.2026: „ICH WILL DAS DIESER MODELLROUTER FÜR JEDEN ARBEITSWEG FÜR DIE SITZUNG AN UND AUSTELLBAR IST“, „UND WENN ER NICHT AN IST GELTEN DIE VERERBUNGSREGELN“. Heute sitzt er nur in super-board, läuft also nur auf dem erweiterten Weg und dem Software-Weg, und hat keinen Schalter.
    - Ein Schalter `router` (an oder aus) für alle vier Wege, je Sitzung umstellbar. Er vererbt sich wie jede andere Einstellung, und nur ein Mensch stellt ihn um.
    - **An:** Jede Karte wird als leicht, mittel oder schwer eingestuft. Danach richtet sich das Modell dessen, der sie baut: auf dem erweiterten Weg und dem Software-Weg der Bauer, auf dem einfachen und dem direkten Weg die Sitzung selbst. Welches Modell zu welcher Stufe gehört, steht in der Seitenleiste und vererbt sich auch.
    - **Aus:** Es wird nichts eingestuft. Modell und Aufwand kommen allein aus der Vererbung.
    - Der Router wählt nur das Modell. Der Aufwand kommt immer aus der Vererbung.
    - Ohne begonnene Karte gibt es nichts einzustufen; bis dahin gilt die Vererbung.
14. **Die steuernde Sitzung** arbeitet nicht selbst (Owner-Regel vom 07.12.2026). Sie startet die Rollensitzungen, liest ihren Stand, prüft Ergebnisse und gibt weiter. Das gilt auch für den Bau dieser Reparatur.

## Selbst entschieden (Frage, Antwort, Grund)

- Mitgelieferter Arbeitsweg: „einfach“ statt „erweitert“. Grund: Was Kontrolle abgibt, beginnt mit aus; das Wort des Owners vom 04.12.2026 ist der einfache Weg.
- Hintergrund-Befehle einer Shell sind keine KI-Arbeit und bleiben erlaubt; `claude -p` aus einer Sitzung fällt unter `subagenten`.
- Ist ein Unterschalter ausdrücklich gesetzt, geht er dem Auto-Modus vor. Grund: Ein gesetzter Schalter ist das Wort des Owners.
- Der Router steht am Anfang auf aus. Grund: Was Kontrolle abgibt, beginnt mit aus.
- Eingestuft wird sichtbar: Die Stufe steht mit Grund an der Karte, und der Owner kann sie dort ändern. Auf dem erweiterten Weg und dem Software-Weg stuft der Planer ein, sonst die Sitzung, wenn sie die Karte beginnt. Grund: super-board stuft heute mit einem unsichtbaren Agenten ein, und unsichtbare Arbeit gibt es nicht mehr.
- Rollensitzungen in der Cloud halten an, weil die App dort weder Modell noch Aufwand annimmt; wer das will, stellt `modellEinsetzen` auf aus.
