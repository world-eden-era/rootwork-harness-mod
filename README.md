# rootwork-harness-mod

Der Rootwork Harness als Plugin für Claude. Er bringt mit:

- **Fenster und Leiste** in der Claude-App: Live-Anzeige der Karten in Arbeit, Einstellungen, Zugangs-Profile, Aktualisieren und Import.
- **Drei Arbeitswege** mit Karten auf GitHub: direkt, allgemein und Software (super-board).
- **Fünf Agententypen**: Orchestrator, Planer, Bauer, Prüfer und Tester, jeder mit eigenem Modell und Aufwand.
- **Zugangs-Profile**: welches Konto je Dienst gilt, für den ganzen Harness, je Projekt oder je Sitzung.
- **Schutz für alles, was nach außen geht**: Löschen auf GitHub, Hochladen auf `main`, Zugangsdaten und geschützte Daten der Firma.

## Einrichten

Im Alltag macht das der Installer von Rootwork. Von Hand, aus einer Kopie dieses Repos:

```
node install.mjs install --target <Harness-Ordner>
```

`doctor` statt `install` prüft, ob alles da ist; `uninstall` entfernt das Plugin wieder und lässt Einstellungen, Anmeldungen und Projekte liegen. Das Plugin gilt nur für diesen Harness-Ordner und seine Projekte.

Läuft im Ordner noch der alte Harness, hält sich der neue zurück, bis man umstellt. In einem eigenen Terminal, im Harness-Ordner:

```
node .rootwork-harness/plugin/rootwork-harness/core/cli.mjs umstellung einschalten
```

`umstellung zurueck` macht es rückgängig.

## Bedienen

In der App über den Knopf „Mod“ rechts in der Leiste oder mit `/rootwork-harness`. In einer Sitzung heißt der Befehl `harness`; `harness --hilfe` nennt alle Befehle, `harness einstellung erklaeren` jede Einstellung.

## Aufbau

| Ordner | Was darin liegt |
| --- | --- |
| `mod/hooks/` | das Fenster und die Leiste |
| `mod/core/` | die Befehle, die Hooks und die Sperren |
| `mod/agents/`, `mod/skills/` | die Agententypen und die Arbeitswege |
| `install.mjs` | Einrichten, Prüfen, Entfernen |
| `tests/`, `mod/tests/` | die Tests der Befehle und des Fensters |

## Prüfen

```
npm test
npm run check
```

## Nachlesen

- `docs/entscheidungen-orchestrator.md`: jede Entscheidung mit Grund, Rückweg und Prüfergebnis.
- `docs/liste-anzeigen-und-knoepfe.md`: jede Anzeige und jeder Knopf mit Quelle und Befehl.
- `docs/packages/harness-plugin-bau/`: Bauplan, Messungen und die Karte der Arbeit.
