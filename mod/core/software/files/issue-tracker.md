# Wo die Karten liegen

Aufträge und Karten dieses Projekts sind Issues auf GitHub mit einem Board. Angelegt und geändert werden sie mit `harness karte …`, nicht mit `gh issue create`: Nur so stehen Auftrag, Arbeitsweg, Reihenfolge und Spalte an der Karte. Fehlt der Befehl `harness` in der Shell, nennt der Harness am Anfang der Sitzung den vollen Aufruf.

## Wenn ein Skill „publish to the issue tracker“ sagt

- **Eine Spec (`/to-spec`) wird die Auftragskarte.** Schreib den Text der Spec in eine Datei außerhalb des Projekts und leg die Karte an:
  `harness karte anlegen --titel "…" --problem "…" --intent "…" --goal "…" --scope "…" --zitat "<Wortlaut des Auftrags>" --weg erweitert --spec <Datei> -- "<Ergebnis>" "<Ergebnis>"`
- **Ein Ticket (`/to-tickets`) wird eine Unterkarte der Auftragskarte.** Die Karten, die vorher fertig sein müssen, kommen zuerst:
  `harness karte anlegen --unter <Auftragskarte> --weg erweitert --titel "…" --problem "…" --intent "…" --goal "…" --scope "…" --fix "<What to build>" --nach <Nummern> -- "<Acceptance criterion>" "<Acceptance criterion>"`
- **Der Weg je Karte:** `--weg software`, wenn Code entsteht, `--weg erweitert`, wenn nicht, `--weg direkt`, wenn die Sitzung die Unterkarte selbst abarbeitet.
- **Die Art je Karte:** `--art bug` für einen Fehler, `--art qa`, wenn nur geprüft wird, was es schon gibt, sonst `--art feature`.
- **Kein Etikett `ready-for-agent`.** Freigegeben ist eine Karte, wenn sie in Ready liegt. Ob der Orchestrator nach Ready zieht, Fragen aus Blocked beantwortet und fertige Sitzungen ohne Rückfrage archiviert, sagen `ready`, `fragenSelbst` und `archivierenSelbst` (`harness einstellung zeigen`); ohne eigene Wahl folgen sie dem Auto-Modus.

## Wenn ein Skill „fetch the relevant ticket“ sagt

`harness karte zeigen <Nummer>` nennt Weg, Schritte und Notizen; `gh issue view <Nummer>` den ganzen Text.

## Sonst

- **Nachtragen:** `harness karte ergaenzen <Nummer> …`, Unterpunkte mit `harness karte unterpunkte <Nummer> --unter <Schritt> -- "…"`.
- **Notiz oder Bericht:** `harness karte notiz <Nummer> "…"`, `harness karte bericht <Nummer> …`.
- **Etiketten für `/triage`:** keine. Pull Requests von außen sind hier keine Aufträge.
