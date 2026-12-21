---
name: software-weg
description: Wann super-board genommen wird, was vorher da sein muss und wer welchen Befehl tippt. Nimm ihn, wenn es um Code geht und der Weg „Software“ gilt.
---

# Software-Weg

## Vorher

1. Das Projekt hat ein eigenes Git und ein Repo auf GitHub.
2. super-board ist im Projekt eingerichtet: `harness software stand --projekt <Name>`, sonst `harness software einrichten --projekt <Name>`. Der Befehl sagt, was noch fehlt.
3. Ein Board, angelegt von einem Menschen (im Fenster, „Board einrichten“). Danach tippt er im Projekt einmal `/super-board onboard`, und `harness software einrichten` läuft noch einmal.
4. Ab sechs Karten sein Ja zu „Zweige hochladen“ für dieses Projekt; ohne das bleiben die Karten im Backlog.

## Wer was tippt

| Schritt | Befehl | Wer |
|---|---|---|
| Klare Idee schärfen | `/grill-me` | Mensch |
| Große, neblige Idee | `/wayfinder` | Mensch |
| Fehler sammeln | `/super-collect` | Mensch |
| Beschreibung schreiben | `/to-spec` | Mensch |
| In Karten teilen | `/to-tickets` | Mensch |
| 1 bis 5 Karten bauen | `/implement-spec` | Mensch |
| Ab 6 Karten | `/super-board lint`, die guten nach Ready, `/super-board run` | Mensch |

Kleine Vorhaben laufen auf einem gemeinsamen Zweig, der einmal am Ende hochgeht. Große arbeitet super-board mit einem Zweig und einer Änderungsanfrage je Karte ab, nie direkt auf den Hauptzweig.

## Gut zu wissen

- Die Karten legt super-board selbst an und pflegt sie; der Harness legt für super-board Karten ohne Zuständigen an.
- Jede Spec beginnt mit Problem, Intent, Goal, Scope und den Worten des Menschen unter „## Auftrag“; jede Karte nennt die Spec.
- `harness software entfernen --projekt <Name>` nimmt nur weg, was das Einrichten angelegt hat.
