# rootwork-harness-mod

Der Rootwork Harness als Plugin für Claude. Er bringt mit:

- **Fenster und Leiste** in der Claude-App: Live-Anzeige der Karten in Arbeit, Einstellungen, Zugangs-Profile, Aktualisieren und Import.
- **Vier Arbeitswege** mit Karten auf GitHub: direkt (eine vorhandene Karte selbst erledigen), einfach (du und eine Sitzung), erweitert (super-board mit Agenten) und Software (super-board mit Code). Ein Etikett an der Karte sagt, welcher gilt.
- **Eine Frage am Anfang jeder Sitzung**: neues Projekt, bestehendes Projekt, Recherche oder direkt an einer Karte.
- **Fünf Agententypen**: Orchestrator, Planer, Bauer, Prüfer und Tester, jeder mit eigenen Anweisungen, eigenem Modell und Aufwand.
- **Zugangs-Profile**: welches Konto je Dienst gilt, für alles, je Projekt oder je Sitzung. Das Profil ist zugleich die oberste Ebene der Einstellungen: Profil, Projekt, Sitzung.
- **Schutz**: keine Dateiänderung ohne Karte, keine fertige Karte ohne Test und Prüfung, und nach außen (Löschen auf GitHub, Hochladen auf `main`, Veröffentlichen, Zugangsdaten, geschützte Daten der Firma) nichts ohne dein Ja.

## Einrichten

Im Alltag macht das der Installer von Rootwork. Von Hand, aus einer Kopie dieses Repos:

```
node install.mjs install --target <Harness-Ordner>
```

Jedes Git-Repo unter `user-projects/` wird dabei einmal eingetragen und genannt; `--ohne-projekte` lässt das weg. Was später dazukommt, trägt der Harness selbst ein: gleich nach dem Befehl, wenn eine Sitzung es klont oder anlegt, sonst beim nächsten Start einer Sitzung im Harness-Ordner. Eine Lücke bleibt: Klonst du ein Projekt außerhalb von Claude und öffnest es dort als Erstes, lädt diese Sitzung den Harness nicht, und keine seiner Sperren gilt. Starte darum vorher eine Sitzung im Harness-Ordner oder trag es mit `harness projekt eintragen --projekt <Name>` ein.

Diese Angaben schließen vorhandene Anmeldungen gleich mit an:

| Schalter | Wofür |
| --- | --- |
| `--konto <Name>` | das Konto, das im ganzen Harness gilt; daraus wird das Zugangs-Profil |
| `--git-name`, `--git-email` | der Name an deinen Commits |
| `--rootwork <Adresse>`, `--roadmap <Adresse>` | wohin die Knöpfe „In Rootwork öffnen“ und „Geteilte Roadmap öffnen“ führen; die Roadmap auf diesem Rechner braucht keine Adresse. Nach Rootwork führt der Knopf erst, wenn das Board des Projekts dort angebunden ist (Einstellung `kartenInRootwork`) |
| `--agentenkonto <GitHub-Name>` | das Konto, unter dem super-board Karten beansprucht |
| `--aus <Ordner>` | ein alter Harness, aus dem Einstellungen und Anmeldungen übernommen werden; einen Ordner `<Harness-Ordner>-alt` daneben findet die Einrichtung von selbst |

Anmeldungen kommen aus dem alten Harness als Kopie und nur, solange im neuen noch niemand angemeldet ist; der alte bleibt, wie er ist. Was später noch fehlt, holt `harness konto uebernehmen`. Arbeite danach nur noch im neuen: Claude und Vercel erneuern ihre Anmeldung laufend, und an zwei Orten benutzt kann sie an einem verloren gehen.

Fertig ist die Einrichtung erst, wenn die Selbstprüfung nichts mehr nennt: `harness rechner pruefen`, oder `node install.mjs doctor --target <Harness-Ordner>`. Sie sagt je Punkt, was fehlt und mit welchem Befehl es sich beheben lässt. `uninstall` entfernt das Plugin wieder und lässt Einstellungen, Anmeldungen und Projekte liegen; kommt dabei der alte Harness zurück, liegen die Einstellungen des neuen danach als Sicherung unter `runtime/`. Das Plugin gilt nur für diesen Harness-Ordner und seine Projekte.

Läuft im Ordner noch der alte Harness, ersetzt ihn das Umstellen. Was zum alten gehört, zieht dabei nach `.rootwork-harness/umstellung/` um; Projekte und Anmeldungen bleiben, wo sie sind, und gelöscht wird nichts. In einem eigenen Terminal, im Harness-Ordner:

```
node .rootwork-harness/plugin/rootwork-harness/core/cli.mjs umstellung einschalten
```

`umstellung stand` zeigt vorher, was der alte Harness hatte und der neue nicht hat; `umstellung regeln` holt danach deine eigenen Regeldateien als Kopie, von allein kommen sie nicht mit; `umstellung zurueck` stellt ihn wieder her. Eigene Skills und Regeln, die nicht zum alten Harness gehören, bleiben liegen. Die alte Einstellung „ready“ kommt nicht mit: Nach Ready ziehst du die Karte selbst, bis du es anders einstellst.

## Auf einem Firmenrechner

`harness runner einrichten` legt den Agenten an, der ein Board von selbst abarbeitet, ausgeschaltet; `harness runner einschalten --board <Slug>` startet ihn, `runner stand`, `ausschalten` und `entfernen` gehören dazu.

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

- `docs/entscheidungen-orchestrator.md`: jede Entscheidung mit Grund, Rückweg und Prüfergebnis; Teil 5 nennt, was seit dem 24.12.2026 anders gilt.
- `docs/grafik/vier-arbeitswege.html` (als Bild `docs/grafik/vier-arbeitswege.png`): die Grafik der vier Arbeitswege.
- `docs/testlauf-ohne-code.md`: wie super-board Karten ohne Code abarbeitet und warum es dafür Zusätze gibt.
- `docs/liste-anzeigen-und-knoepfe.md`: jede Anzeige und jeder Knopf mit Quelle und Befehl.
- `docs/packages/harness-plugin-bau/`: Bauplan, Messungen und die Karte der Arbeit.
- `tests/stand-in/README.md`: das Ersatz-GitHub für Versuche auf dem eigenen Rechner.
