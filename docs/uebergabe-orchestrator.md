# Übergabe an den Rootwork-Harness Orchestrator (21.12.2026)

Geschrieben von einer Seitensitzung der Frontend-Sitzung.

## Wort des Owners (21.12.2026)

Frage des Owners: „Gibt es aktuell genug Informationen für den Root Work Harness Orchestrator mit diesen Sachen jetzt hier, die alle in dieser Sitzung liegen, dass wenn wir sagen, hey, die paar offenen Punkte, die jetzt noch offen sind, bitte selber ableiten, alle Sachen, die du entschieden hast, wo Fragen entstanden sind, alles in eine Liste schreiben. Also, trotzdem einfach ganz normal das mit den Fragen weiterhin machen, nur dass der Orchestrator die Fragen beantwortet und dann erstmal den Harness fertig bauen. Würde das ohne mich funktionieren?“

Antwort der Sitzung (gekürzt): zum größten Teil ja, nach einer Übergabe; der Orchestrator entscheidet den Rest selbst und führt jede Entscheidung mit Frage, Entscheidung und Warum in einer Liste; der Owner liest sie später und ändert, was ihm nicht passt. Darauf der Owner: „Ja, schreib sie“.

## Auftrag

1. Die offenen Punkte selbst ableiten und entscheiden, nach der Entscheidungsleiter. Die Fragen wie gewohnt stellen (Optionen, Empfehlung, Grund), aber selbst beantworten.
2. Jede Entscheidung in `docs/entscheidungen-orchestrator.md` (dieses Repo) eintragen: Frage, Entscheidung, Warum, wie man sie zurücknimmt. In einfachen Worten; das liest der Owner.
3. Den Harness fertig bauen.

## Jede Entscheidung einzeln prüfen lassen

Wort des Owners (21.12.2026): „Genau, wichtig ist nur, dass er wirklich jede Frage einzeln betrachtet und seine Antwort, wie er entschieden hat, von 'nem extra Agenten prüfen lässt. Der guckt, ob das nicht vielleicht totaler Schwachsinn ist, ob das redundant ist, ob das gegen den Plan geht, ob quasi wie wir sonst immer entschieden haben oder ich, ob das dazu passt und. Das muss da auch mit rein.“

- Eine Frage nach der anderen, nie gesammelt.
- Nach jeder Entscheidung prüft ein eigener Agent (`model: haiku`, `effort: xhigh`), der die Entscheidung nicht getroffen hat: Ist sie Unsinn? Doppelt sie etwas, das es schon gibt? Widerspricht sie dem Plan? Passt sie dazu, wie der Owner und wir bisher entschieden haben?
- Der Prüfer bekommt die Frage, die Entscheidung, das Warum und die Fundstellen (Plan, `docs/klaerung.md`, `entscheidungen.md`, `.claude/rules/workbench/owner-rules.md`), nicht nur die eigene Darstellung des Orchestrators.
- Hat er einen Einwand, wird neu entschieden und erneut geprüft, bevor gebaut wird.
- Das Ergebnis der Prüfung steht in der Entscheidungsliste neben der Entscheidung.
- Dieses Wort geht für die Entscheidungen der Werkbank-Regel „keine unabhängigen Prüfer“ vor.

Beim Owner bleiben: Push auf `main` und Release, neue Anmeldungen, Geld, nicht zurücknehmbare Schritte, die Wahl des Arbeitswegs, ein unklares Ziel.

## Zuerst prüfen (nicht geprüft)

- Ob es für den ganzen Harness einen vollständigen Bauplan gibt. Ausgangspunkt: `docs/packages/neubau-funktionsliste/` in der Werkbank (`entscheidungen.md`, `beschluss-kartenmodell.md`).
- Ob im Prototyp außer der Ready-Regel weitere Einstellungen des alten Harness fehlen (`docs/klaerung.md`, offener Punkt 6).

## Wo der Stand liegt (Repo `user-projects/rootwork-harness-mod`)

- `docs/liste-anzeigen-und-knoepfe.md`: jede Anzeige und jeder Knopf mit Herkunft und Befehl; der Bauauftrag für das Backend.
- `docs/klaerung.md`: Antworten des Owners im Wortlaut und 26 abgeleitete Punkte („Offene Fragen“).
- `docs/packages/frontend-prototyp/KARTE.md`: Karte offen; ihre eingetragene Prüfung ist älter als der heutige Stand.
- Artefakt mit den 26 Punkten in einfachen Worten: https://claude.ai/artifact/2HZjCNCWezmKSGgorDEwvp
- Der Mod läuft mit Beispieldaten; kein Backend gebaut. Lokale Commits sind nicht gepusht (Zahl: `git rev-list --count origin/main..HEAD`).

## Seit diesen Dateien anders

- **Karte in der Live-Anzeige:** nur kurz plus Link statt Aufklappen (Owner: „Ja, umbauen“). Ersetzt offenen Punkt 1 und Punkt 1 im Artefakt. **Gebaut am 21.12.2026 von der Frontend-Sitzung**; nichts mehr zu tun.
- **Roadmap nicht im Mod nachbauen.** Einwand des Owners: „Wir versuchen gerade, anscheinend, so wie es mir vorkommt, den Roadmap-Artefakt in dem Mod nachzubauen.“ und „Ich glaube, hier gibt es ein grundlegendes Verständnisproblem.“ Befund: In den Typen der Mod-Schnittstelle wurde kein Element gefunden, das eine Webseite oder ein Artefakt im Seitenfenster einbettet; `Link` öffnet außerhalb.
- Der Owner hatte gefragt, ob die Karte im Mod nicht die Rootwork-Karte widerspiegeln müsste (gleiche Kommentare, dazu die Live-Anzeige). Daraus wurde „kurz plus Link“.

## Vorschläge der Sitzung zu den offenen Punkten (nicht vom Owner bestätigt)

| Punkt | Vorschlag |
|---|---|
| Sperren abschwächbar? (2) | Alle Stufen wählbar, Abschwächen von Löschschutz und Freigabe-Sperre nur mit Bestätigung; alles bleibt einstellbar, und auch „Hinweis“ lässt die Aktion durch. |
| Untergrenze doppelt (14) | Nur in der Kachel „Arbeitsspeicher“. Das Streichen des zweiten Felds ist ein Entfernen: vorher den Gebrauch prüfen und in der Liste nennen. |
| Ready-Regel (6) | Abschnitt „Karten“ in den Einstellungen. |
| Rootwork verbunden (9) | Je Projekt, mit Vererbung. |
| Neue Zugänge (10) | Eintrag im Register des Harness, nicht im Mod. |

Die übrigen Punkte stehen mit Empfehlung in `docs/klaerung.md`.
