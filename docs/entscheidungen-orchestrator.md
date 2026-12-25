# Entscheidungen des Orchestrators für den neuen Harness

Hier steht jede offene Frage, die ich für dich entschieden habe. Du kannst jede einzeln ändern: Sag einfach „Frage 7 anders“ und was du willst.

Auftrag, 21.12.2026: „Betrachte jede offene Frage einzeln, entscheide sie selbst und lass jede Entscheidung von einem extra Agenten (Haiku, xhigh) prüfen: Ist sie Unsinn, redundant, gegen den Plan, passt sie zu dem, wie ich und wir bisher entschieden haben? Erst danach bauen. Alles kommt in die Entscheidungsliste, dann baust du den Harness fertig.“

Jeder Eintrag nennt die Frage, die Entscheidung, das Warum, wie man sie zurücknimmt, und was der Prüfer gesagt hat. Der Prüfer war je Frage ein eigener Agent, der die Entscheidung nicht getroffen hat. Steht im Warum „Dein Wort“, ist es wörtlich von dir; „Von mir abgeleitet“ heißt, dass du es noch nicht bestätigt hast.

Schon von dir entschieden und darum nicht hier: die Karte in der Live-Anzeige zeigt nur kurz plus Link (21.12.2026, „Ja, umbauen“), der Knopf „Mod“ mit dem Symbol darin (19.12.2026, „passt“) und die entfernte Messzeile.

# Teil 1: Das Fenster

## 1. Darfst du die Sperren abschwächen?

**Frage:** Es gibt fünf Sperren mit den Stufen „Aus“, „Hinweis“ und „Sperre“. Soll das auch für die vier gelten, die schützen, was nach außen geht (Löschschutz, Zugangsdaten-Wächter, Datenschutz-Wächter, Freigabe-Sperre)? (offener Punkt 2)
**Entscheidung:** Ja, alle drei Stufen sind bei allen fünf wählbar, aber nur du kannst sie umstellen. Die vier stehen auf „Sperre“, die Arbeitsweg-Sperre steht auf „Hinweis“. Wer eine der vier abschwächt, muss ein zweites Mal drücken; vorher steht dort, was das heißt: „Hinweis“ lässt die Handlung durch und sagt es nur, „Aus“ schützt gar nicht. Aus einer Sitzung nimmt der Harness keine Änderung an einer Stufe an: weder über seinen Befehl noch, wenn sie die Einstellungsdatei direkt schreibt. Ein eigens dafür geschriebenes Skript sieht er nicht; diese Grenze haben die Wächter im alten Harness auch. Meist brauchst du das nicht: Beim Löschen auf GitHub, beim Hochladen auf `main` und beim Release reicht dein Wort im Chat; beim Datenschutz bestimmst du die Liste der geschützten Quellen; einen echten Schlüssel gibst du selbst ein, nie Claude.
**Warum:** Im Plan steht: „Hart bleibt, was nach außen geht“ (Punkt 28); darum stehen die vier auf „Sperre“, bis du selbst etwas anderes wählst. Dein Wort vom 04.11.2026: „alles einstellbar“; darum gibt es die Wahl. Von mir abgeleitet: der zweite Druck.
**Zurücknehmen:** Die Wahl bei den vier aus dem Fenster nehmen.
**Prüfung:** Trägt, in der fünften Fassung. Die Prüfer wandten ein: Die Abweichung vom Plan war nicht genannt, der Plan war zu streng gelesen, die Stufe „Hinweis“ fehlte ohne guten Grund, und „keine Sitzung kann eine Stufe ändern“ war zu viel versprochen. Alles vier ist geändert.

## 2. Öffnet die Roadmap im Fenster oder im Browser?

**Frage:** Soll die Roadmap-Seite im Seitenfenster eingebettet sein oder im Browser aufgehen, und ist der Reiter „Harness“ der richtige Ort? (offener Punkt 3)
**Entscheidung:** Sie geht in der Claude-App selbst auf, nicht im Browser außerhalb, und zeigt gleich das Projekt, um das es geht. Für die ganze Roadmap gibt es einen Knopf, im Reiter „Harness“, Abschnitt „Roadmap“: „In Rootwork öffnen“, wenn Rootwork verbunden ist, sonst „Roadmap öffnen“. Der Knopf im Ergebnis des Imports bleibt, weil er etwas anderes öffnet: das gerade importierte Projekt statt des Projekts der offenen Sitzung. Die Knöpfe an den einzelnen Karten der Live-Anzeige bleiben, die hast du verlangt. Nachgebaut wird die Roadmap im Fenster nicht.
**Warum:** Deine Worte vom 21.12.2026: „ja aber der öffnet den artefakt im browser extern nicht intern, lieber intern“ und „es soll immer DIREKT das passende projekt geöffnet sein egal ob mit oder ohne rootwork“. Dass die beiden nicht nebeneinander gehören, hast du am 19.12.2026 gesagt: „warum Roadmap öffnen neben Projekte importieren ist, verstehe ich gar nicht“; darum hat die Roadmap ihren eigenen Abschnitt, und beim Import kommt der Knopf erst, wenn der Import fertig ist. In der Schnittstelle für Mods gibt es kein Element, das eine Webseite in das Seitenfenster einbettet; die App kann sie aber daneben zeigen. Eine Karte öffnet Rootwork heute schon direkt; ein ganzes Projekt noch nicht, das braucht eine kleine Ergänzung in Rootwork. Von mir abgeleitet: der Reiter „Harness“ als Ort.
**Zurücknehmen:** Der Knopf lässt sich in einen anderen Reiter setzen.
**Prüfung:** Trägt, nach drei Einwänden. Eingewandt wurde: Offen war, wo die Roadmap aufgeht und ob es den Knopf nach dem Import doppelt gibt. Jetzt geht sie in der App direkt beim passenden Projekt auf, wie du es wolltest.

## 3. Was zeigt die Kachel „Hinweise“?

**Frage:** Reichen Zahl, Repo und Zweig oben und ein Warnrahmen darunter? (offener Punkt 5)
**Entscheidung:** So lassen, mit zwei Ergänzungen. Erstens nennt die Warnung die Dinge beim Namen: bis zu drei Dateien oder Funde, danach „und 4 weitere“. Zweitens zeigt die Kachel ungesicherte Arbeit ab der ersten Datei; ab wann Claude dich zusätzlich im Chat daran erinnert, bleibt wie im alten Harness (mehr als 8 Dateien oder 120 Minuten seit der letzten Sicherung), und beide Zahlen sind im Abschnitt „Allgemein“ einstellbar.
**Warum:** Dein Wort vom 19.12.2026 zu den Hinweisen: „Da steht zwar Hinweise, aber ja, super, was soll ich damit anfangen?“ Der alte Wächter liest die Dateinamen und die Ordner schon, er zählt sie nur; die Namen kommen beim Übernehmen dazu. Von mir abgeleitet: drei Namen als Platzgrenze der Kachel.
**Zurücknehmen:** Die Namen weglassen, dann steht wieder nur die Zahl da.
**Prüfung:** Trägt, beim ersten Mal.

## 4. Wo stellst du ein, wer Karten nach „Ready“ ziehen darf?

**Überholt am 24.12.2026:** Es gilt Änderung A am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Die Einstellung fehlt im Prototyp. Wo gehört sie hin? (offener Punkt 6)
**Entscheidung:** In die Einstellungen, in einen eigenen Abschnitt „Board“, mit zwei Feldern. „Wer zieht nach Ready?“ hat die drei Stufen des alten Harness: „Nach Herkunft“ (voreingestellt), „Jeder Agent“ und „Nur du“, darunter der erklärende Satz der gewählten Stufe. „Aus welchen Spalten?“ ist mit Backlog, Ready und Blocked voreingestellt und warnt bei den anderen. Der Abschnitt gilt für Harness, Projekt und Sitzung wie der Arbeitsweg; das Lesen über die drei Ebenen wird dafür neu gebaut, weil der alte Harness nur eine Ebene kennt.
**Warum:** Dein Wort vom 14.10.2026: „muss wählbar sein und erklärt.“ Namen, Erklärungen und beide Vorgaben stehen schon im alten Harness und werden übernommen. Der Abschnitt heißt „Board“, weil „Karte“ bei dir nur ist, was auf dem Board liegt. Von mir abgeleitet: der Ort und die drei Ebenen.
**Zurücknehmen:** Den Abschnitt nur auf der Ebene Harness zeigen oder in „Allgemein“ verschieben.
**Prüfung:** Trägt, beim ersten Mal.

## 5. Welcher Reiter ist beim Öffnen zu sehen?

**Frage:** Womit öffnet das Fenster? (offener Punkt 8)
**Entscheidung:** Mit „Live“. Wechselst du den Reiter, bleibt deine Wahl für die Sitzung erhalten.
**Warum:** Karten in Arbeit mit ihrem Plan sind der Kern der Live-Anzeige, die du verlangt hast; im Prototyp steht dieser Reiter vorn. Von mir abgeleitet: dass er als Erstes zu sehen ist.
**Zurücknehmen:** Einen anderen Start-Reiter eintragen; ein schon gemerkter Reiter wird dabei einmal vergessen.
**Prüfung:** Trägt, beim ersten Mal.

## 6. Ab welcher Breite stehen Blöcke nebeneinander?

**Frage:** Passen die eingebauten Mindestbreiten? (offener Punkt 11)
**Entscheidung:** Vorläufig so lassen: Kachel 22, Feld 30, Karte der Live-Anzeige 44, Umschalter 36 Zeichen. Die vier Zahlen sind Einstellungen (Frage 15), damit sie sich ohne Umbau anpassen lassen.
**Warum:** Deine Worte vom 19.12.2026 zu der Fassung mit diesen Zahlen: „Grundsätzlich passt das aber soweit“ und „Du kannst weiterhin selbst an der Responsivität noch arbeiten“. Zu den Zahlen selbst hast du nichts gesagt; dass sie bleiben können, ist von mir abgeleitet. Wie breit das Fenster auf deinem Bildschirm ist, ist nicht gemessen; stehen die Blöcke bei dir falsch, werden die Zahlen danach angepasst.
**Zurücknehmen:** Die vier Zahlen ändern.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde: Der Harness merkt sich die Breite gar nicht, und ein Wort von dir war zu weit ausgelegt. Beides ist berichtigt.

## 7. Welches Grau haben die Felder?

**Frage:** Durchscheinendes Grau oder eine feste Farbe? (offener Punkt 12)
**Entscheidung:** Durchscheinend lassen, 12 und 32 Prozent. Beide Werte sind Einstellungen mit dieser Vorgabe (Frage 15).
**Warum:** Dein Wort: Es soll „wirklich zu dem originalen Claude-Design“ passen. Die Grautöne von Claude sind am 19.12.2026 an deinen Bildschirmfotos mit dunklem Hintergrund abgelesen. Von mir abgeleitet ist die Durchsicht: Sie liegt über hellem wie dunklem Grund, ohne dass der Mod das Thema ablesen muss. Nicht geprüft ist, ob die App die Durchsicht wirklich zeichnet und wie es auf hellem Hintergrund aussieht.
**Zurücknehmen:** Die beiden Werte ändern.
**Prüfung:** Trägt, in der vierten Fassung. Eingewandt wurde: Die Grautöne waren nicht gemessen, eine Einstellung war ausgeschlossen, und es stimmte nicht, dass ein Mod hell oder dunkel nicht lesen kann. Gemessen, einstellbar gemacht, berichtigt.

## 8. Wie heißen die Abschnitte im Fenster?

**Frage:** Bleiben die Titel „Allgemein“, „Zugänge im Profil“, „Agententypen“, „Sperren“, „Aktualisierung“, „Roadmap“ und „Projekt importieren“? (offener Punkt 13)
**Entscheidung:** Ja. Dazu kommt „Board“ aus Frage 4. So ein Block heißt überall „Abschnitt“, in der Oberfläche, in den Texten und in den Anleitungen.
**Warum:** Dein Wort vom 20.11.2026: „KARTEN SIND DAS WAS IN KANABN BOARDS LIEGT“. In den Notizen des Prototyps heißen die Blöcke noch „Karte“; das wird beim Anschließen berichtigt. Von mir abgeleitet: die Titel selbst, es sind übliche Wörter.
**Zurücknehmen:** Jeder Titel steht genau einmal in einer Wörter-Datei.
**Prüfung:** Trägt, beim ersten Mal.

## 9. Steht die Untergrenze für den Arbeitsspeicher einmal oder zweimal da?

**Frage:** Sie ist oben in der Kachel und noch einmal in den Einstellungen wählbar. Beides behalten? (offener Punkt 14)
**Entscheidung:** Nur in der Kachel „Arbeitsspeicher“. Das zweite Feld in den Einstellungen kommt weg. Sein erklärender Satz zieht in die Kachel um und ersetzt dort den kurzen Zustand: „Genug frei: große Prozesse starten.“ oder „Zu wenig frei: große Prozesse warten.“
**Warum:** Dein Wort vom 19.12.2026: „beim Arbeitsspeicher oben sollte man direkt die Grenze belegen können“, und die Regel vom 30.09.2026, dass jede Option genau einmal einstellbar ist („fünfmal dasselbe in zehn Unterpunkten“). Der Satz bleibt, weil eine Einstellung erklärt sein muss. Gebrauch geprüft: Das Feld benutzen der Abschnitt „Allgemein“, drei Tests, ein Erklärsatz und die Liste der Anzeigen; sie werden mitgeändert.
**Zurücknehmen:** Das Feld wieder in „Allgemein“ einsetzen; der Wert ist derselbe.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: In der Kachel steht nicht der ganze Satz, sondern nur „genug frei“ oder „zu wenig frei“. Berichtigt.

## 10. Was steht in der Leiste über dem Chat?

**Überholt am 24.12.2026:** Es gilt Änderung D am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Bleiben Name mit Version, Sitzungstyp, Arbeitsweg, Modell mit Aufwand, Karte, Warnzeichen und der Knopf „Mod“? (offener Punkt 15)
**Entscheidung:** Ja, vorläufig diese, in dieser Reihenfolge. Fällt dir ein, was du früher dafür festgelegt hattest, kommt es dazu.
**Warum:** Dein Wort vom 19.12.2026: „Da hatte ich schon Sachen für festgelegt eigentlich, die fehlen auch noch. Meiner Meinung nach sollte da immer der Sitzungstyp stehen. Ja, was empfiehlst du da noch, was da Sinnvolles stehen könnte?“ Der Sitzungstyp steht da, der Rest ist die Empfehlung. Die früher festgelegten Sachen wurden in den Entscheidungen und in den Protokollen der anderen Sitzungen gesucht und nicht gefunden. Am 08.12.2026 hattest du gesagt: „Mehr möchte ich da nicht.“; die spätere Frage geht vor.
**Zurücknehmen:** Jede Angabe lässt sich einzeln herausnehmen.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Vor deinem zitierten Satz stand noch einer, nach dem Einträge fehlen. Er ist jetzt berücksichtigt.

## 11. Müssen die Abschnitte runde Ecken haben?

**Frage:** Die grauen Flächen sind eckig. Hinnehmen? (offener Punkt 16)
**Entscheidung:** Ja, eckig lassen.
**Warum:** Die Fläche, die ein Mod selbst zeichnen kann, hat keine Einstellung für runde Ecken; rund wird nur eine Umrisslinie. Auf Umrisse hast du mit „diesen komischen anderen Kacheln mit den Umrissen“ reagiert (19.12.2026). Runde gefüllte Flächen kennt die Schnittstelle nur für Zeilen, die Claude selbst zeichnet, nicht für unser Fenster. Eckig weicht vom Aussehen von Claude ab, das du als Ziel genannt hast; mehr geht heute nicht.
**Zurücknehmen:** Umriss mit runden Ecken einschalten, in den zwei Bausteinen für Abschnitt und Warnung.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Die Begründung zu den runden Ecken galt nur für Flächen, die das Fenster selbst zeichnet. Berichtigt.

## 12. Bekommt das Fremdmaterial einen Knopf?

**Frage:** „Jetzt sichern“ gibt es für ungesicherte Arbeit. Braucht das Fremdmaterial im Benutzerordner auch einen Knopf? (offener Punkt 17)
**Entscheidung:** Ja, aber keinen zum Löschen: „Ordner zeigen“ öffnet den Ordner, in dem die Funde liegen. Gelöscht wird nichts.
**Warum:** Dein Wort vom 19.12.2026: „eigentlich oben bei den 3 Sachen jeweils noch ein Action-Button dazu, ne? Bei Hinweise, Harness und Arbeitsspeicher.“ Ohne diesen Knopf hätte die Kachel „Hinweise“ keinen, wenn nur Fremdmaterial gemeldet wird. Löschen bleibt an dein ausdrückliches Wort gebunden, weil die Dateien einem anderen Harness oder dir gehören können.
**Zurücknehmen:** Den Knopf weglassen, eine Stelle.
**Prüfung:** Trägt, beim ersten Mal.

## 13. Wie viel Abstand haben die Felder?

**Frage:** Passt der Rand von zwei Zeichen seitlich und einer Zeile oben und unten? (offener Punkt 18)
**Entscheidung:** So lassen, für Felder, Abschnitte und Warnung gleich. Eine Zahl, die kein Code benutzt, wird dabei gestrichen.
**Warum:** Dein Wort vom 19.12.2026: „Schrift ist sehr an den Rand geklatscht … Das muss ein bisschen breiter.“ Danach wurde der Abstand eingebaut, und du hast ihn nicht mehr beanstandet; ausdrücklich bestätigt ist er nicht.
**Zurücknehmen:** Der Rand steht in drei Bausteinen derselben Datei (Feld, Abschnitt, Warnung), je zwei Zahlen.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Der Weg zurück war falsch beschrieben, weil nicht nur eine Zahl betroffen ist. Berichtigt.

## 14. Welches Symbol steht wofür?

**Frage:** Passen die gewählten Symbole? (offener Punkt 19)
**Entscheidung:** So lassen, bis auf das Aktualisieren.
- Angaben: Roboter für den Sitzungstyp, Weg für den Arbeitsweg, Prozessor für das Modell, Kanban für Karte und Roadmap, Warndreieck für Hinweise, Speicherstick, Paket, Schlüssel, Zahnrad und Schild für Arbeitsspeicher, Harness, Zugänge, Einstellungen und Sperren.
- Zustände: Haken im Kreis für in Ordnung, Kreuz im Kreis für Fehler, Uhr mit Ausrufezeichen für „läuft bald ab“.
- Knöpfe: wie in Frage 17; „Aktualisieren“ bekommt dort Pfeile im Kreis statt des Pfeils nach unten.
Welches Symbol wofür steht, lässt sich in der Einstellungsdatei ändern (Abschnitt „Aussehen“, wie die Farben in Frage 15); zur Wahl stehen die Symbole, die der Harness mitbringt.
**Warum:** Dein Wort vom 19.12.2026 nach dem Ansehen: „diese coole Symbolik“. Sie kommen aus der Sammlung Lucide, die auch Rootwork benutzt. Von mir abgeleitet: welches Symbol zu welcher Angabe gehört.
**Zurücknehmen:** Mit einem Befehl je Angabe ein anderes Symbol eintragen.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Die Zeichen für die Zustände (Haken, Kreuz, Uhr) fehlten. Sie stehen jetzt dabei, und die Zuordnung ist einstellbar.

## 15. Welche Farben haben die Symbole?

**Frage:** Ein Symbol kann die Schriftfarbe von Claude nicht übernehmen. Bleiben die festen Farben? (offener Punkt 20)
**Entscheidung:** Ja, vier Farben: Grau, Gelb, Grün und Rot. Das Grau wird etwas dunkler (#8a8a8a), das Grün auch (#3f9c60), damit beide auf hellem und auf dunklem Hintergrund zu sehen sind. Das Gelb bleibt, wie es auf deinen Bildschirmfotos ist. Farben, Durchsicht, Mindestbreiten und Beschriftungen (Fragen 6, 7 und 16) stehen als „Aussehen“ in der Einstellungsdatei, jede mit Vorgabe und Erklärung. Im Fenster gibt es dafür kein Feld; du sagst Claude, was anders werden soll, und er stellt es mit einem Befehl um.
**Warum:** Dein Wort vom 04.11.2026: „alles einstellbar. … Keine Abkürzung, Claude. Niemals.“ Ein Feld je Farbton im Fenster gibt es nicht, weil du dort Ordnung willst („fünfmal dasselbe in zehn Unterpunkten“). Grau und Gelb sind am 19.12.2026 an deinen Bildschirmfotos gemessen, Grün und Rot sind gewählt, die neuen Werte nachgerechnet. Als Mindestmaß für Symbole gilt ein Kontrast von 3 zu 1. Das heutige Grau hat auf Weiß nur 2,7 zu 1, das neue 3,5 zu 1 auf Weiß und 4,5 zu 1 auf dem dunklen Hintergrund (#242424). Das Gelb bleibt auf Weiß schwach (1,8 zu 1); auf deinem dunklen Hintergrund hat es 8,5 zu 1, und neben dem Gelb steht immer ein Wort.
**Zurücknehmen:** Die Werte ändern oder den Block „Aussehen“ löschen; dann gelten die Vorgaben.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde zweimal: Die Farben waren fest, gegen dein „alles einstellbar“, dazu eine falsche Zahl. Jetzt sind sie einstellbar.

## 16. Braucht die Leiste kleine Beschriftungen unter den Werten?

**Frage:** Versteht man „Bauer“ mit einem Roboter davor ohne die Zeile „Sitzungstyp“ darunter? (offener Punkt 21)
**Entscheidung:** In der App ohne Beschriftung; das Terminal zeichnet keine Symbole und behält sie. Beides ist eine Einstellung unter „Aussehen“ (Frage 15).
**Warum:** Dein Wort vom 19.12.2026 zur Fassung mit Beschriftungen: „Viel Schrift, keine Symboliken.“ Dass die Beschriftungen darum wegfallen, ist von mir abgeleitet; ausdrücklich gesagt hast du es nicht. Ob jeder die Leiste ohne sie versteht, ist nicht geprüft.
**Zurücknehmen:** Die Einstellung umschalten.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde zweimal: Die Beschriftung war fest, gegen dein „alles einstellbar“. Jetzt ist sie einstellbar.

## 17. Bekommen die Reiter und die übrigen Knöpfe Symbole?

**Frage:** Die Reiter und Knöpfe wie „Aktualisieren“ tragen nur ihr Wort. (offene Punkte 22 und 24)
**Entscheidung:** Ja, alle, immer neben dem Wort. Reiter: Live (Kanban), Einstellungen (Zahnrad), Zugangs-Profile (Schlüssel), Harness (Paket). Knöpfe: Schließen (Kreuz), Aktualisieren (Pfeile im Kreis), Jetzt sichern (Diskette), Ordner zeigen (Ordner), Anmelden (Tür mit Pfeil), Neues Profil und Hinzufügen (Plus), Ändern und Umbenennen (Stift), Entfernen und Löschen (Papierkorb), Vorschau zeigen (Auge), Importieren (Pfeil in den Kasten), Fertig (Haken), Abbrechen (Kreuz). Bei Knöpfen wie „In Rootwork öffnen“ steht das Symbol (Pfeil nach außen) vor dem Text. Kein Knopf hat nur ein Symbol.
**Warum:** Dein Wort vom 19.12.2026: „ganz wenig mit Symbolik … Es gibt doch zu allen Sachen offizielle Symbole auch. Kann man das nicht auch einarbeiten?“ Über einen Knopf nur mit Zeichen sagtest du, er „erklärt überhaupt nichts“; darum steht das Wort immer dabei, auch bei „Schließen“. Der Knopf „Mod“ trägt sein Symbol schon so und reagiert („passt“). Von mir abgeleitet: welches Symbol zu welchem Knopf gehört.
**Zurücknehmen:** Das Symbol je Knopf weglassen, eine Zeile.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Der Knopf „Schließen“ hätte nur ein Kreuz gehabt, ein Zeichen ohne Wort. Jetzt steht das Wort dabei.

## 18. Was macht der Knopf „Mod“, wenn das Fenster schon offen ist?

**Frage:** Schließen und frisch öffnen oder umschalten? (offener Punkt 23)
**Entscheidung:** Er schließt es und öffnet es frisch. Dasselbe gilt für das Warnzeichen in der Leiste und den Befehl `/rootwork-harness`.
**Warum:** Laut Schnittstelle ändert ein zweites Öffnen nur den Titel; man drückt dann, und nichts passiert. Du hattest gemeldet, dass der Knopf nicht mehr geht; dass dies die Ursache war, ist eine Lesart, nicht gemessen. Dein „passt“ danach galt dem Reagieren und dem Sitz des Knopfes.
**Zurücknehmen:** Den Knopf zum Umschalter machen, eine Stelle.
**Prüfung:** Trägt, beim ersten Mal.

## 19. Was zeigt das verkleinerte Fenster?

**Frage:** Reichen Karten in Arbeit, freier Arbeitsspeicher und Zahl der Hinweise? (offener Punkt 25)
**Entscheidung:** Ja, diese drei mit ihren Symbolen, ohne Knopf. Bei den Hinweisen steht der erste Grund dabei, zum Beispiel „2 Hinweise: 3 Dateien nicht gesichert“.
**Warum:** Laut Schnittstelle erreichen Klicks die kleine Form nicht sicher; ein Knopf, der manchmal nichts tut, wäre schlechter als keiner. Der Grund steht dabei, weil dir eine Zahl allein nichts sagt (Frage 3).
**Zurücknehmen:** Jede der drei Angaben lässt sich einzeln herausnehmen.
**Prüfung:** Trägt, beim ersten Mal.

# Teil 2: Was hinter dem Fenster passiert

## 20. Woher kommen die Karten in Arbeit und ihr Plan?

**Frage:** Woher liest die Live-Anzeige Karten und Planpunkte, und woher „läuft“ und „fehlgeschlagen“, die eine Checkliste auf GitHub nicht kennt?
**Entscheidung:** Direkt von GitHub; der Harness führt keine Kopie. Er fragt je Board nur die Karten in den Spalten Building, QA und Review ab, samt Text und den letzten 20 Kommentaren. Die Planpunkte sind die Checkliste der Karte. „Läuft“ und „fehlgeschlagen“ stehen im Statuskommentar der Sitzung an der Karte (Frage 21). Diesen Kommentar erkennt der Harness an einer Kennung darin; steht er wegen vieler späterer Kommentare nicht unter den letzten 20, liest er ihn einzeln nach. Karten, an denen eine Sitzung auf diesem Rechner arbeitet, die aber in einer anderen Spalte liegen, liest er ebenso einzeln. Gelesen wird beim Öffnen, nach jeder eigenen Änderung und sonst jede Minute, solange das Fenster offen ist. Takt und Spalten sind einstellbar.
**Warum:** Dein Wort vom 16.12.2026: „das Issue ist die Karte samt Plan“ und „es gibt nur eine warheit“. Gemessen am 21.12.2026 am Board von Rootwork mit 243 offenen Einträgen: Die Karten in Arbeit kommen mit Text und den letzten 20 Kommentaren in 1,1 Sekunden; eine solche Abfrage kostet 1 von 5000 Einheiten je Stunde, jede Minute also 60 je Board. Was das einzelne Nachlesen kostet, ist nicht gemessen; es wird beim Bau an einer Karte mit mehr als 20 Kommentaren gemessen. Von mir abgeleitet: der Takt von einer Minute.
**Zurücknehmen:** Takt oder Spalten in der Einstellung ändern.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde: Ein Board mit 247 Karten lässt sich nicht mit einer Abfrage lesen, und die Obergrenze je Abfrage fehlte. Jetzt liest er nur die Karten in Arbeit, die Grenze steht da.

## 21. Woher weiß der Harness, wer an welcher Karte arbeitet?

**Frage:** Wie gehören Karte, Sitzung und Agententyp zusammen, und woher kennt die Leiste Karte und Sitzungstyp der eigenen Sitzung?
**Entscheidung:** Die Sitzung sagt es selbst, wenn sie eine Karte beginnt.
- Der alte Harness hat dafür schon einen Befehl, der eine Karte nach Building zieht (`karte spalte <Karte> aktiv`). Er wird übernommen und vermerkt zusätzlich, welche Sitzung mit welchem Agententyp daran arbeitet. Hat die Karte noch keinen Zuständigen, trägt er das GitHub-Konto des geltenden Zugangs-Profils ein; steht dort schon ein anderer, hält er an und nennt ihn.
- An der Karte steht genau ein Statuskommentar je Sitzung (Agententyp, Schritt, Zustand, Zeit); er wird aktuell gehalten, statt neue Kommentare zu häufen. Er ist der einzige Kommentar, den der Harness ändert.
- Auf dem Rechner merkt sich der Harness nur, welche Sitzung an welcher Karte arbeitet; das braucht er, weil die Leiste sonst bei jedem Zeichnen auf GitHub nachsehen müsste. Der alte Harness errät die Karte aus dem Namen des Zweigs oder einer Nummer im Auftrag; das bleibt als Rückfall für Sitzungen, die sich nicht gemeldet haben.
- Den Agententyp nimmt der Harness zuerst aus der Sitzung, wenn sie als Agent gestartet ist, sonst aus der Zeile „Agententyp: …“ ihres Startauftrags (Frage 34). Eine Untersitzung hat diese Zeile immer; eine Sitzung ohne beides hast du selbst geöffnet, sie ist Orchestrator.
- Bricht eine Sitzung ab, bleibt „läuft“ nicht stehen: Ist der Statuskommentar älter als 30 Minuten (einstellbar), zeigt das Fenster „keine Meldung seit …“.
**Warum:** Dein Wort vom 17.12.2026: „notizen sollten eher kommentare der sitzujngen an den karten sein oder?“ Ein Kommentar an der Karte ist auf jedem Rechner zu sehen, eine Datei nur auf einem. Aus den Typen gelesen: Den Agententyp nennt die Schnittstelle nur bei Sitzungen, die als Agent gestartet sind. Gemessen in einer Sitzung der App: Jeder Befehl kennt die Kennung der Sitzung aus der Umgebung. Gemessen auch: Eine Zeile, die der Harness in den Auftrag eines Agenten einsetzt, kommt bei ihm an; für Untersitzungen der App wird das beim Bau gemessen. Von mir abgeleitet: ein Kommentar je Sitzung, die Reihenfolge beim Agententyp und die 30 Minuten.
**Zurücknehmen:** Die Minuten ändern; den Statuskommentar ausschalten, dann sieht man „läuft“ nur auf dem eigenen Rechner.
**Prüfung:** Trägt, in der sechsten Fassung. Eingewandt wurde: Unklar war, woher der Sitzungstyp kommt, wie ein Statuskommentar zu „nur anhängen“ passt und wer Zuständiger wird; zuletzt stimmte ein Datum nicht. Alles ist berichtigt.

## 22. Wo liegen die Einstellungen?

**Frage:** Wo liegt der eine Speicher für drei Ebenen, fünf Agententypen, Profile und Sperren?
**Entscheidung:** In einer Datei im Harness-Ordner (`.rootwork-harness/settings.json`), die nie auf GitHub landet. Je Ebene (Harness, Projekt, Sitzung) stehen darin der Arbeitsweg, das Profil und für jeden der fünf Agententypen Modell und Aufwand; was leer ist, kommt von der Ebene darüber. Die Profile, die Listen der Sperren und die übrigen Werte stehen einmal für den ganzen Harness. Fenster, Sperren und Befehle lesen dieselbe Datei. Einträge von Sitzungen räumt der Harness weg, wenn sie 30 Tage nicht benutzt wurden; die Zahl ist einstellbar, 0 schaltet es ab.
**Warum:** Dein Wort vom 17.12.2026: „es wird immer aus der darüber Ebene gelesen“, und vom 24.11.2026: „Es darf nur in dem Harness-Ordner liegen.“ Der eigene Speicher der Mod-Schnittstelle scheidet aus, weil er im Ordner von Claude liegt, nicht im Harness-Ordner. Von mir abgeleitet: eine Datei und das Wegräumen nach 30 Tagen, damit sie nicht endlos wächst.
**Zurücknehmen:** Der Ort steht an einer Stelle; die Datei lässt sich kopieren.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Die 30 Tage bis zum Aufräumen waren fest und nicht als meine Annahme genannt. Beides ist geändert.

## 23. Was passiert, wenn du einen Knopf drückst?

**Frage:** Wie startet das Fenster einen Befehl, und wie kommt das Ergebnis zurück?
**Entscheidung:** Es gibt drei Sorten.
- Was etwas ändert oder nachliest (Wahlfelder, „Aktualisieren“, Import, Profile, „Anmelden“), startet einen Befehl des Harness. Der Befehl antwortet mit einem Satz, der oben im Fenster steht, auch wenn er scheitert. Startet er nicht oder braucht er zu lange, schreibt das Fenster den Satz selbst. Die Wartezeit ist einstellbar: voreingestellt 60 Sekunden, für Import und Aktualisieren 10 Minuten.
- „Anmelden“ wartet nicht auf dich: Der Befehl startet die Anmeldung und nennt sofort, was du im Browser tun musst, zum Beispiel die Adresse und den Code. Ob es geklappt hat, zeigt danach der Zustand des Zugangs.
- Was nur die Anzeige betrifft (Fenster öffnen und schließen, Reiter, Aufklappen), macht das Fenster selbst; „Öffnen“ zeigt eine Seite in der App (Frage 2). „Jetzt sichern“ gibt der Sitzung einen Auftrag (Frage 30).
Dieselben Befehle kann auch eine Sitzung benutzen, wenn du sie darum bittest; was nur du ändern darfst, lehnen sie dort ab (Frage 1).
**Warum:** Gemessen am 21.12.2026 in der Desktop-App: Der Fensterteil eines Plugins startet dort ein Programm und bekommt seine Ausgabe, und er kann der Sitzung einen Auftrag geben. Aus den Typen gelesen: Startet das Programm nicht oder reißt die Frist, bekommt das Fenster einen Fehler statt einer Antwort; darum schreibt es den Satz dann selbst. Dein Wort vom 19.12.2026 zu den Knöpfen: „es gibt ja für so Buttons auch klare Sprache, die jeder kennt“.
**Zurücknehmen:** Die Wartezeiten ändern. Der Rest betrifft nur den Unterbau.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde: Der Weg war nur gelesen, nicht gemessen, und für die Desktop-App war er unklar. Danach in der App gemessen: Er geht.

## 24. Wie hängt ein Zugangs-Profil mit den Konten zusammen?

**Frage:** Ein Konto ist heute ein Ordner mit Anmeldungen. Was ist dann ein Profil, und wie wirkt es?
**Entscheidung:** Ein Profil ist eine benannte Liste: je Dienst steht dort, welches Konto gilt. Die Anmeldungen bleiben, wo sie sind; niemand muss sich neu anmelden. Startet eine Sitzung, setzt der Harness die Konten ihres Profils; seine eigenen Befehle nehmen sie auch. Wechselst du das Profil einer laufenden Sitzung, gilt es für die Befehle des Harness sofort und für alles andere ab dem nächsten Start; das Fenster sagt das dazu.
**Warum:** Dein Wort vom 16.12.2026: „ich will Zugangs-Profile“, und vom 24.11.2026: „Ich habe keinen Bock, mich da neu anzumelden.“ Gemessen am 21.12.2026: Ein Plugin kann beim Start Werte setzen, die in beiden Terminals der Sitzung ankommen. In der Desktop-App ist es genauso gemessen.
**Zurücknehmen:** Ein Profil mit nur einem Konto verhält sich wie heute.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Gemessen war nur einer von zwei Wegen für Befehle. Danach sind beide in der App gemessen.

## 25. Wie läuft „Automatisch aktualisieren“?

**Frage:** Wann aktualisiert der Harness sich, und was geschieht bei einem Fehler?
**Entscheidung:** Ist der Schalter an, sieht der Harness beim Start einer Sitzung nach, höchstens einmal am Tag, und holt eine neue Fassung im Hintergrund. Sie gilt ab der nächsten Sitzung; laufende Arbeit wird nie unterbrochen. Klappt es nicht, bleibt die alte Fassung, die Kachel „Harness“ nennt den Grund, und am nächsten Tag versucht er es wieder. Voreingestellt ist „Aus“; auch dann zeigt die Kachel eine neue Fassung an.
**Warum:** Dein Wort vom 18.12.2026: „Das soll man an- oder ausstellen können.“ und „wenn der user es auswählt … ist es nicht still“. Der alte Harness prüft ebenfalls einmal am Tag. Von mir abgeleitet: „Aus“ als Vorgabe.
**Zurücknehmen:** Den Schalter umlegen; die Vorgabe ist ein Wert.
**Prüfung:** Trägt, beim ersten Mal.

## 26. Wohin führt der Knopf an einer Karte?

**Frage:** Wie sieht die Adresse einer Karte in Rootwork aus, und springt die Roadmap-Seite zu einer Karte?
**Entscheidung:** Mit Rootwork öffnet der Knopf genau diese Karte. Ohne Rootwork öffnet er die Roadmap-Seite und nennt ihr die Karte; die Seite öffnet dann das Projekt und die Karte. Findet sie die Karte nicht, zeigt sie das Board.
**Warum:** Dein Wort: „Karte auf Roadmap öffnen“. Gemessen: Rootwork kennt solche Adressen schon (`…/#/projects?karte=<Organisation>/<Repo>/<Nummer>`). Die Roadmap-Seite springt schon zum Projekt, zur einzelnen Karte noch nicht; das wird in der Seite ergänzt.
**Zurücknehmen:** Der Knopf lässt sich auf das Board umstellen, eine Stelle.
**Prüfung:** Trägt, beim ersten Mal. Danach nur im Wortlaut an Frage 2 angepasst (Knopf statt Link).

## 27. Wann gilt Rootwork als verbunden?

**Frage:** Je Projekt oder für den ganzen Harness, und woher kommt die Adresse?
**Entscheidung:** Je Projekt, mit Vererbung: Nennt das geltende Zugangs-Profil den Zugang „Rootwork“ mit einer Adresse und ist das Board des Projekts dort angebunden (Einstellung `kartenInRootwork`, Nachtrag vom 25.12.2026), öffnet das Fenster Karten und Roadmap dort. Die Adresse allein genügt nicht: In der App gemessen sagt Rootwork zu einer Karte ohne angebundenes Board nur „Diese Karte gibt es nicht mehr“. Die Adresse der Instanz steht genau einmal, bei diesem Zugang im Profil. Bei der Einrichtung kommt sie aus dem Firmen-Block des alten Harness, sonst vom Installer, der selbst von dieser Adresse geladen wird; der neue Harness liest danach nur noch das Profil. Eine zweite Adresse, die Schnittstelle, über die der alte Harness Karten in Rootwork schrieb, braucht der neue nicht: Karten liegen nur noch auf GitHub, und Rootwork liest sie dort.
**Warum:** Jede Instanz heißt nach deiner Regel `<name>-rootwork`, darum kann ein Projekt in einer anderen Instanz liegen als ein anderes; der alte Block kennt nur eine Instanz je Harness. Im Plan steht „Nur GitHub“ (Punkt 8). Von mir abgeleitet: der Ort der Adresse. Deine Umzugsregel vom 24.11.2026 („Dann schreib das da halt rein, als hätte ich das Onboarding so gemacht dann.“) gilt weiter: Du wirst nichts neu gefragt und meldest dich nicht neu an; nur der Platz, an dem die Werte stehen, ist im neuen Harness das Profil statt des Firmen-Blocks.
**Zurücknehmen:** Ein Profil für den ganzen Harness reicht, wenn alles in einer Instanz liegt.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde: Die Adresse hätte an zwei Stellen gestanden. Jetzt liest der neue Harness nur das Profil.

## 28. Welche Zugänge kann man einem Profil hinzufügen?

**Frage:** Nur die 21 aus dem Register des Harness oder auch andere wie Canva?
**Entscheidung:** Zur Auswahl steht alles aus dem Register, was dort einen gemessenen Anmeldeschritt hat, und dazu Verbindungen, die Claude selbst verwaltet. Danach richtet sich, was neben dem Zugang steht:
- Startet der Harness die Anmeldung selbst (GitHub, Google), steht dort „Anmelden“.
- Meldet man sich mit dem Programm des Dienstes oder mit einem Schlüssel an (zum Beispiel Claude, Vercel, Supabase), öffnet „Anmelden“ die kurze Anleitung aus dem Register mit dem Befehl für dein Terminal.
- Verwaltet Claude die Verbindung selbst, steht dort „verwaltet Claude“ statt eines Knopfs. Diese Art kommt neu ins Register, als Erstes mit Canva; angemeldet wird in den Einstellungen von Claude.
- Nicht zur Auswahl stehen Dienste, für die das Register heute keinen gemessenen Anmeldeschritt nennt: Shopify, Netlify, Stripe, Docker und Anthropic. Die Liste sagt bei ihnen, warum.
Fehlt dir ein Dienst, sagst du es Claude, und er trägt ihn mit einem Befehl in das Register deines Harness ein; danach steht er in der Auswahl.
**Warum:** Dein Wort vom 19.12.2026: „zum Beispiel Canva oder Versal, wenn ich Lust habe, oder da gibt es ja zig Sachen“. Ein Eingabefeld gibt es dafür nicht, weil zu einem Dienst mehr gehört als sein Name: wo die Anmeldung liegt und wie sie geht. Das sucht Claude heraus, nicht du. Am Register nachgelesen: Shopify und Anthropic haben keinen Schritt, bei Docker steht nur „bei Bedarf“, bei Netlify und Stripe ist der Weg nicht gemessen. Von mir abgeleitet: „verwaltet Claude“ für Verbindungen ohne eigenes Programm.
**Zurücknehmen:** Ein Eingabefeld für eigene Zugänge ins Fenster setzen.
**Prüfung:** Trägt, in der fünften Fassung. Eingewandt wurde viermal, dass für einzelne Dienste kein Anmeldeweg geklärt war. Jetzt lässt sich nur wählen, was der Harness nachweislich anmelden kann oder Claude selbst verwaltet; beim Rest steht der Grund.

## 29. Woher kommt die Liste der Projekte zum Importieren?

**Frage:** Der alte Importer nimmt nur Pfade und kennt keine Phasen. Was zeigt die Vorschau?
**Entscheidung:** Zur Wahl stehen die Ordner unter `user-projects`, die der Harness noch nicht kennt, und jedes Projekt, dessen Import unterbrochen ist, dazu ein Feld für einen eigenen Pfad. Die Vorschau liest Arbeitspakete, Aufgabenlisten und die Projektdatei der Roadmap und zeigt je Karte Titel, Phase und Zahl der Planpunkte. Steht in der Quelle keine Phase, sortiert Claude die Karten nach dem Import nach ihrem Inhalt ein. Angelegt wird erst nach deinem Klick auf „Importieren“; doppelte Karten werden erkannt.
**Warum:** Dein Wort vom 17.12.2026: „Es muss auf jeden Fall einen Import-Skill für Projekte geben … der das dann schön in der Roadmap und mit den ganzen Karten … anlegt und dann auch vernünftig einsortiert.“ Lesen und Doppelte erkennen kann der alte Importer schon; Phase und Projektdatei kommen neu dazu. Von mir abgeleitet: die Ordnerliste und das Pfadfeld.
**Zurücknehmen:** Das Pfadfeld weglassen oder einen anderen Ordner eintragen.
**Prüfung:** Trägt, beim ersten Mal.

## 30. Was tut „Jetzt sichern“?

**Frage:** Sichert ein Befehl alles oder nur, was zur Sitzung gehört?
**Entscheidung:** Der Knopf gibt der Sitzung den Auftrag, ihre Arbeit zu sichern. Claude sichert nur die Dateien, die zu dieser Sitzung gehören, und sagt danach, was liegen bleibt. Hochgeladen wird dabei nichts.
**Warum:** In einem Ordner arbeiten oft mehrere Sitzungen; ein Befehl, der alles sichert, nähme fremde Arbeit mit. Welche Dateien zu ihr gehören, weiß nur die Sitzung selbst. Aus den Typen gelesen, noch nicht ausprobiert: Ein Knopf im Fenster kann der Sitzung einen Auftrag geben.
**Zurücknehmen:** Den Knopf auf einen Befehl umstellen, der alles sichert.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Der Weg über den Knopf war nur gelesen, nicht gemessen. Danach in der App gemessen: Er geht.

## 31. Was heißt „Lokal (Ollama)“ in der Modellwahl?

**Frage:** Welche lokalen Modelle stehen zur Wahl, und wofür gelten sie?
**Entscheidung:** Der Eintrag bleibt immer sichtbar. Sind Modelle installiert, stehen sie einzeln zur Wahl; sonst steht dort „Lokal (Ollama): kein Modell installiert“, und Auswählen ändert nichts, sondern sagt, was zu tun ist. Wählbar ist ein lokales Modell für Planer, Bauer und Tester. Beim Orchestrator gibt es ihn nicht, weil das deine eigene Sitzung in der App ist, und beim Prüfer nicht, weil Prüfungen nach deinem Wort nur mit Haiku laufen; das Fenster nennt den Grund. Ein Agent innerhalb einer Sitzung kann kein lokales Modell benutzen; der Harness startet ihn darum als eigenen Lauf im Hintergrund und prüft vorher den freien Arbeitsspeicher.
**Warum:** Deine Worte vom 09.11.2026: „Das muss grundsätzlich offen bleiben“ und „Oder ich stelle Hintergrundprozesse über lokale Agenten ein.“, und vom 20.12.2026: „prüfungen nur mit haiku auf xhigh“. Der alte Harness zeigt den Eintrag ebenso mit Grund, wenn kein Modell da ist. Auf diesem Rechner ist Ollama installiert, aber kein Modell geladen (gemessen am 21.12.2026). Wie gut die Arbeit eines lokalen Modells ist, ist nicht gemessen; darum ist nirgends eines voreingestellt.
**Zurücknehmen:** Ein Claude-Modell wählen; für den Prüfer lässt sich der Eintrag in der Einstellungsdatei freigeben.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde: Lokale Modelle wären unsichtbar gewesen, solange keins da ist, und Prüfer wären gegen dein Wort lokal wählbar gewesen. Beides ist geändert.

# Teil 3: Der Harness als Ganzes

## 32. Wie schreibt Claude sicher auf GitHub, wenn mehrere daran arbeiten?

**Frage:** Deine Frage vom 16.12.2026: „Wie Claude das am schnellsten, am effektivsten und am sichersten auf GitHub schreibt“, auch bei mehreren Nutzern, Sitzungen und Arbeitszweigen.
**Entscheidung:** Alles, was der Harness und seine Agenten an Karten schreiben, läuft über einen Befehl des Harness. Ausgenommen ist nur super-board im Software-Weg: Es behält seine eigenen Schreibwege.
- Kommentare werden nur angehängt; da geht nichts verloren, egal wie viele schreiben. Einzige Ausnahme ist der Statuskommentar einer Sitzung (Frage 21), und den ändert nur diese Sitzung selbst.
- Beim Abhaken liest der Befehl die Karte frisch, ändert nur die eine Zeile, schreibt und liest zur Kontrolle zurück. Fehlt der Haken dann, wiederholt er es bis zu dreimal und meldet sich sonst.
- Auf einem Rechner schreibt immer nur einer gleichzeitig an einer Karte. Zwischen zwei Rechnern bleibt ein Rest: Schreibt der andere genau zwischen Lesen und Schreiben, kann ein Haken verloren gehen. Darum hat jede Karte, an der gearbeitet wird, genau einen Zuständigen, und nur der hakt ab.
- super-board setzt an seinen Karten Etikett, Kommentar, Spalte und den Zuständigen selbst. Den Text der Karte ändert es beim Bauen, Testen und Prüfen nicht, darum kann dort kein Haken verloren gehen; nur `lint` ändert ihn, und nur mit der Änderung, die du bestätigst. Karten für super-board legt der Harness ohne Zuständigen an, weil es nur solche nimmt; die Vorgabe für neue Karten (Frage 49) gilt für sie nicht.
- Zuständig wird bei super-board, wer zugreift: Es trägt das Agentenkonto dieses Rechners ein und lässt eine Karte liegen, an der schon jemand steht. Dieses Konto darf nicht dasselbe sein wie das deines Zugangs-Profils, mit dem eine Sitzung ihre Karte beginnt (Frage 21). Sonst hielte super-board so eine Karte beim nächsten Start für liegen geblieben und nähme sie der Sitzung weg. Sind beide gleich, startet der Harness super-board nicht und sagt, warum. Ohne Agentenkonto läuft es auch, dann ohne Zuständigen und nur auf einem Rechner je Board; auch das sagt er dir beim Einrichten.
- Code zu einer Karte liegt auf einem eigenen Zweig mit der Kartennummer, jede Sitzung in ihrer eigenen Arbeitskopie. Der Plan steht nie in einem Zweig, nur an der Karte.
- Hochgeladen wird gesammelt, einmal je Projekt am Ende, wenn die Arbeit geprüft ist, und nur vom Orchestrator; auf einen anderen Rechner wechselt eine Karte erst danach.
- Im Software-Weg gilt das auch für kleine Vorhaben (bis fünf Karten): Sie laufen auf einem gemeinsamen Zweig und gehen einmal am Ende hoch. Größere arbeitet super-board über das Board ab; dort prüft es an einem Pull Request je Karte und muss dafür den Zweig jeder Karte einzeln hochladen (nie `main`). Das tut dort der Agent, der die Karte baut, nicht der Orchestrator. Beides ist eine Ausnahme von der Regel oben, darum fragt dich der Harness beim Einrichten einmal je Projekt danach und sagt dir dabei, ob beim Hochladen von selbst Prüfläufe auf GitHub starten. Ohne dein Ja bleiben Vorhaben ab sechs Karten im Backlog stehen, und der Harness sagt dir, dass sie darauf warten; bis fünf Karten geht es ohne.
**Warum:** Dein Wort vom 18.12.2026: „Es gibt immer einen Zuständigen“. Du sagtest es zur Sicherheitswarnung, „damit alles genau zugeordnet ist“; dass es auch für Karten gelten soll, leite ich ab. Karten für super-board weichen davon ab, bis jemand zugreift, und das geht nicht anders: Sein Planer nimmt nur Karten ohne Zuständigen. Am 24.11.2026 sagtest du, dass Prüfminuten weg waren, „weil du jede Sache hier einzeln pusht und nicht einen Gesamtpush machst“. Eine Ausnahme davon kannst nur du erlauben; darum die Frage je Projekt statt einer Vorgabe von mir. Nachgelesen: In super-board lädt der bauende Agent den Zweig seiner Karte selbst hoch, und keiner seiner Schritte schreibt den Kartentext neu (durchsucht: `super-build`, `super-qa`, `super-review`, `super-board`). Nachgelesen auch: Beim Start holt es Karten in Building zurück, an denen nur sein eigenes Konto steht, und ohne Agentenkonto erlaubt seine Anleitung nur einen Lauf je Board. Die Prüfung, dass die beiden Konten verschieden sind, hat schon der alte Harness. Gemessen: Lesen dauert etwa eine halbe Sekunde; Schreiben ist nicht gemessen. Der alte Befehl schreibt den ganzen Kartentext neu, ohne nachzusehen. Dass GitHub beim Kartentext kein Schloss gegen gleichzeitiges Schreiben anbietet, ist mein Wissensstand, nicht gemessen.
**Zurücknehmen:** Das Ja je Projekt steht im Abschnitt „Board“ und lässt sich dort wieder wegnehmen.
**Prüfung:** Trägt, nach neun Einwänden, die meistgeprüfte Entscheidung der Liste. Eingewandt wurde unter anderem: Wer hochlädt, war falsch beschrieben, super-board hätte einer Sitzung ihre Karte wegnehmen können, und dein Wort zum Zuständigen war ohne seinen Zusammenhang zitiert. Alles ist berichtigt.

## 33. Mit welchem Modell und Aufwand startet jeder Agententyp?

**Frage:** Welche Vorgaben gelten, bis du etwas anderes einstellst?
**Entscheidung:** Orchestrator Opus mittel, Planer Opus mittel, Bauer Sonnet extra hoch, Prüfer Haiku extra hoch, Tester Haiku mittel. Es gilt immer das neueste Modell der Familie.
**Warum:** Deine Worte: „Du orchestrierst als Opus 5.5 Mittel“ (07.10.2026); „sonnet 5.5 auf xhigh zum bauen“ (07.11.2026); „prüfungen nur mit haiku auf xhigh“ (20.12.2026); zum Tester „Da würde zum Beispiel Haiku reichen“ (17.12.2026). Der Prototyp zeigt noch andere Beispielwerte, sie werden angepasst. Von mir abgeleitet: der Planer wie der Orchestrator, weil beide denken statt bauen, und „mittel“ beim Tester.
**Zurücknehmen:** Jeder Wert ist im Fenster auf drei Ebenen einstellbar.
**Prüfung:** Trägt, beim ersten Mal.

## 34. Wie wirken Modell und Aufwand wirklich?

**Frage:** Wer sorgt dafür, dass die Einstellung im Fenster auch gilt?
**Entscheidung:** Der Harness setzt sie ein, auch wenn die Sitzung etwas anderes angibt.
- Startet eine Sitzung einen Agenten, bekommt er Modell und Aufwand seines Typs.
- Startet sie eine Untersitzung in der App, setzt der Harness beides in den Startauftrag; welcher Typ gemeint ist, steht dort als „Agententyp: Bauer“. Fehlt die Angabe, trägt der Harness genau diese Zeile ein. So hat jede Untersitzung einen Typ; eine Sitzung, die du selbst öffnest, ist Orchestrator (Frage 21).
- Bei einer Sitzung, die du selbst öffnest, gilt, was du in der App gewählt hast. Stellst du für genau diese Sitzung im Fenster beim Orchestrator etwas anderes ein (Ebene „Sitzung“), gilt das ab der nächsten Antwort. Was dort für Harness und Projekt steht, gilt nur für das, was der Harness startet; das sagt ein Satz unter dem Feld.
- Die Leiste zeigt immer Modell und Aufwand, mit denen die Sitzung wirklich läuft.
Wie weit das Einsetzen geht, ist eine Einstellung: nur, was der Harness startet (voreingestellt), auch jede Sitzung, die du selbst öffnest, oder gar nicht.
**Warum:** Im Plan steht, dass Modell und Aufwand je Agententyp „für den ganzen Harness, je Projekt oder je Sitzung festlegbar“ sind (Punkt 19). Gemessen am 21.12.2026: In der Desktop-App kann ein Plugin Modell und Aufwand eines startenden Agenten ändern (bestellt war Sonnet, gelaufen ist Haiku mit dem eingesetzten Aufwand). Auf der Kommandozeile kann es beides auch in der laufenden Sitzung lesen und ändern; in der App wird das beim Bau nachgemessen, ebenso das Einsetzen bei Untersitzungen. Wirkt es bei Untersitzungen nicht, liest der Orchestrator nach dem Start nach und stellt um, wie heute. Von mir abgeleitet: Bauer als Anfangswert für Untersitzungen und dass deine Wahl in der App vorgeht, solange du für die Sitzung nichts eingestellt hast.
**Zurücknehmen:** Die Einstellung auf „gar nicht“ stellen.
**Prüfung:** Trägt, nach drei Einwänden. Es fehlten die Untersitzungen, und die Texte an den Wahlfeldern sagten etwas anderes als die Entscheidung. Beides ist angeglichen.

## 35. Wie heißt das Plugin, und wo liegt es?

**Frage:** In welchem Repo wird gebaut, und wo liegt das Plugin auf dem Rechner, auch bei mehreren Harnessen?
**Entscheidung:** Gebaut wird im vorhandenen Repo dieses Prototyps; das Plugin heißt `rootwork-harness`. Auf dem Rechner liegt es im Harness-Ordner, und jeder Harness trägt sich bei Claude unter einem eigenen Namen ein, der aus seinem Ordner entsteht. Eingeschaltet wird es nur für diesen Ordner und für jedes Projekt, das im Harness eingetragen ist, mit einer Zeile in deren lokaler Claude-Einstellung. Dazu gehört auch das Repo, in dem das Plugin selbst gebaut wird. Damit diese Datei nie auf GitHub landet, nimmt der Harness sie in jedem Projekt, das sie noch nicht ausnimmt, selbst von Git aus. Überall sonst gibt es das Plugin nicht.
- Legt der Harness ein Projekt oder eine Arbeitskopie an, setzt er die Zeile gleich mit.
- Bei jedem Start einer Sitzung, in der das Plugin läuft, setzt er sie in allen bekannten Projekten und ihren Arbeitskopien nach, wo sie fehlt.
- Legt jemand anderes eine Arbeitskopie an, von Hand oder ein Programm (`git worktree add`), setzt sie Git selbst: Der Harness richtet dafür in jedem eingetragenen Projekt einen Hook ein (`post-checkout`), den alle Arbeitskopien teilen.
- Ein zweiter Hook in Git (`pre-push`) prüft das Hochladen auf `main` noch einmal, falls eine Sitzung ohne das Plugin läuft. Kommt der Befehl aus einer Claude-Sitzung, sucht er dein Ja in deren Protokoll wie die Freigabe-Sperre (Frage 38); lädst du selbst in deinem Terminal hoch, hält er dich nicht auf. Ungeschützt bleibt, wer den Hook mit `--no-verify` überspringt oder das Repo woanders neu klont.
Ob das Repo später umbenannt wird, entscheidest du.
**Warum:** Dein Wort vom 24.11.2026: „Es darf nur in dem Harness-Ordner liegen. Das ist der Zweck eines Harness-Ordners.“ Gemessen am 21.12.2026 mit zwei Harnessen und zwei Eintragsnamen: Trägt man beide Plugins für den ganzen Benutzer ein, lädt Claude nur das erste, der zweite Harness liefe ohne Schutz; je Ordner eingeschaltet lädt jede Sitzung genau ihr eigenes. Auch in der Desktop-App lädt ein so eingeschaltetes Plugin mit Hooks und Fensterteil. In den vier Arbeitskopien, die die App selbst angelegt hat, liegt die lokale Einstellung schon. Bei `git worktree add` ruft Git den Hook `post-checkout` in der neuen Arbeitskopie auf, bevor dort etwas startet. Claude merkt sich in seinem eigenen Ordner nur, wo das Plugin liegt; das lässt sich nicht vermeiden.
**Zurücknehmen:** Ein Befehl entfernt die Zeilen, den Eintrag bei Claude, die beiden Hooks des Harness und die Ausnahme in Git; fremde Hooks und Einstellungen bleiben.
**Prüfung:** Trägt, in der fünften Fassung. Eingewandt wurde: Eine Arbeitskopie, die jemand anderes anlegt, hätte das Plugin nicht bekommen, und das Zurücknehmen war unvollständig. Jetzt trägt Git selbst jede neue Arbeitskopie ein; gemessen.

## 36. Was ändert sich am Installer?

**Überholt am 24.12.2026:** Es gilt Änderung E am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Wie installiert er das Plugin, und was bleibt?
**Entscheidung:** Seine Oberfläche und seine Fragen bleiben. Er richtet den alten Harness weiter ein und holt danach zusätzlich das neue Repo und ruft dessen Einrichtung auf. Der neue Harness ist damit da, hält sich aber zurück, bis die Person umstellt (Frage 37). Weg fällt der alte erst, wenn der Installer nichts mehr aus ihm braucht; das ist eine eigene Arbeit und gehört nicht zu diesem Bau. Scheitert der neue Schritt, bleibt alles andere eingerichtet, und das Ende nennt ihn. Die Einrichtung legt die Ordner an, macht das Plugin bei Claude bekannt, schaltet es nur für den Harness-Ordner und seine Projekte ein (Frage 35) und prüft am Ende, dass es wirklich da ist. Der Installer wird dafür einmal geändert, auf einem eigenen Zweig von Rootwork, und erst auf dein Wort ausgeliefert. Er holt das Plugin vom Hauptzweig des Repos `rootwork-harness-mod` auf GitHub; dort muss der fertige Stand also zuerst liegen, und auch dieses Hochladen braucht dein Wort. Danach braucht eine neue Fassung des Harness keinen neuen Installer mehr, weil er immer die neueste holt. Die Einrichtung läuft auch ohne Fenster, damit sie sich prüfen lässt.
**Warum:** Dein Wort vom 16.12.2026: „dieser sollte dann aber regeln wie das plugin installiert wird und gleich alles mit einrichten“. Im Plan steht auch „Schlank“, ein Repo und eine Fassung (Punkt 2); dass das für den Harness selbst gilt und nicht für den Installer, der zu Rootwork gehört und mehr einrichtet, ist von mir abgeleitet. Gemessen: Eintragen, Aktualisieren und Entfernen eines Plugins gehen mit der Claude-Kommandozeile ohne Rückfrage, auch nur für einen Ordner. In der Fassung davor stand „statt des alten Harness“; das ging beim Bau nicht, weil der Installer selbst noch Befehle aus dem alten Harness aufruft, für Konten, Aktualisierung, Karten und den Runner (gelesen in `tools/installer` von Rootwork).
**Zurücknehmen:** Den Zweig nicht ausliefern; der heutige Installer bleibt unberührt.
**Prüfung:** Trägt, in der fünften Fassung. In den ersten drei fehlte, dass zwei Repos betroffen sind und dass das Plugin nur für den eigenen Ordner gilt. Nach dem Bau neu entschieden (zusätzlich statt „statt“) und zweimal neu geprüft; eingewandt wurde, dass der Hauptzweig den Stand erst tragen muss und dass Einschalten je Ordner und Bekanntmachen bei Claude zwei Dinge sind. Beides steht jetzt da, der Bau blieb unverändert.

## 37. Was passiert mit dem alten Harness auf deinem Rechner?

**Frage:** Beide würden in demselben Ordner sperren und erinnern. Wie kommen sie aneinander vorbei?
**Entscheidung:** Solange der alte Harness im Ordner aktiv ist, hält sich das Plugin zurück: Fenster und Leiste laufen, seine Sperren und Regeln schweigen, und das Fenster sagt das. Umgestellt wird mit einem Befehl, den du auslöst. Er übernimmt deine Einstellungen, schaltet die Aufrufe des alten Harness ab und sichert sie vorher; ein zweiter Befehl macht es rückgängig. Gelöscht wird nichts.
**Warum:** Im Plan steht: „Im alten Harness wird nichts gelöscht“ (Punkt 4). Ohne Rücksicht aufeinander käme jede Sperre doppelt. Von mir abgeleitet: der Umstellbefehl.
**Zurücknehmen:** Der Befehl „zurück“ stellt die alten Aufrufe wieder her.
**Prüfung:** Trägt, beim ersten Mal.

## 38. Woran erkennt die Freigabe-Sperre dein Ja?

**Frage:** Die Sperre prüft dein Ja direkt in deiner Nachricht. Was zählt?
**Entscheidung:** Vor einem Push auf `main`, einem Release oder einer Auslieferung liest sie deine letzten Nachrichten dieser Sitzung.
- Es zählt: ein Auftrag von dir, der die Handlung nennt; deine Zustimmung, wenn Claude in seiner letzten Antwort nach genau dieser Handlung gefragt hat, auch mit einem Satz drumherum; deine Wahl im Auswahlfenster zu so einer Frage. Beim Löschen auf GitHub muss der Satz die Sache nennen, die gelöscht wird.
- Es zählt nicht: eine Verneinung, ein Aufschub, ein Nebensatz, ein Bericht, eine Frage, „mache ich selbst“, ein anderes Ziel, eine Nachricht einer anderen Sitzung oder eines Programms.
- Ein Ja gilt einmal und für einen Inhalt; schlägt der Befehl fehl, darf derselbe noch einmal laufen.
Findet sie nichts, hält sie an und sagt Claude, dass er dich fragen soll.
**Warum:** Im Plan steht: „die Freigabe-Sperre prüft das Ja des Owners direkt in seiner Nachricht, ohne Register und Deutungsblock“ (Punkt 14). Im Protokoll der Sitzung tragen deine Nachrichten die Herkunft „Mensch“; Einträge ohne Herkunft zählen nicht. Deine Wahl im Auswahlfenster steht dort an anderer Stelle, als Antwort des Fensters; wie man sie liest, wird aus der alten Arbeitsweg-Sperre übernommen. Von mir abgeleitet: Ein Ja gilt für einen Push.
**Zurücknehmen:** Die Wörter und die Zahl der gelesenen Nachrichten sind einstellbar.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Deine Wahl in einem Auswahlfenster hätte nicht als Ja gezählt. Berichtigt.

## 39. Welche Regeln bekommt Claude bei jeder Nachricht?

**Frage:** Was steht im Regelblock, und wo liegen eigene Regeln und Zusätze eines Harness?
**Entscheidung:** Ein kurzer Block, je Regel ein Satz, ohne Zitate: wie Claude mit dir redet, dass Fragen zuerst beantwortet werden, dass nichts erfunden und nichts ungeprüft fertig gemeldet wird, dass vor dem Eigenbau fertiger Code gesucht wird, wie Karten benutzt werden und was nur mit deinem Ja geht. Er kommt mit dem Plugin und ist damit nach jeder Installation da. Voreingestellt sind höchstens 15 Regeln; die Zahl ist einstellbar, und ist der Block länger, meldet der Harness es, statt etwas wegzulassen. Längere Anleitungen lädt Claude nur, wenn er sie braucht. Eigene Regeln und Werkzeuge eines einzelnen Harness liegen im Ordner `.claude` dieses Harness; das Setup liefert sie nie an andere aus und überschreibt sie nie.
Aus den 28 allgemeinen Regeln von heute wird so der Block:
- Die 16, die immer gelten, werden 13: Je zwei sagen heute fast dasselbe über deine Fragen, über das Selbst-Entscheiden und über Belege.
- Von den 12, die vor einer bestimmten Handlung gelten, werden sechs zu zwei Sätzen im Block: einer zum Löschen und Zurücksetzen, einer zu Aufträgen an andere Agenten.
- Zwei erledigt eine Sperre (Zugangsdaten nie sichern, Speicher vor großen Prozessen prüfen), drei fallen mit den Arbeitspaketen weg, und eine (wie Projektordner heißen) steht in der Anleitung zum Anlegen eines Projekts.
**Warum:** Dein Wort vom 17.12.2026: „allgemein geltende regeln die bei jeder nachricht eignespielt werden brauchen doch kein zitat“. Gezählt am 21.12.2026: Heute kommen bei jeder Nachricht 59 Regeln, 28 aus dem Harness und 31 von dir für diese Werkbank; läuft ein Arbeitspaket oder eine Karte, eine mehr. Deine 31 bleiben, wie sie sind. Von mir abgeleitet: die Grenze von 15 und wie die 28 zusammengehen.
**Zurücknehmen:** Der Block ist eine Textdatei; jede Regel ist eine Zeile.
**Prüfung:** Trägt, in der fünften Fassung. Eingewandt wurde: Zahlen stimmten nicht, und für zwölf Regeln war offen, wie sie rechtzeitig ankommen. Jetzt ist jede der 28 Regeln einzeln zugeordnet.

## 40. Wie sieht eine Karte aus, und was ist mit den alten?

**Frage:** Welches Format hat eine Karte des Harness, und was geschieht mit Karten ohne Problem, Intent, Goal und Scope?
**Entscheidung:** Das Ticketformat von super-board, wie es ist, mit einem Abschnitt „Auftrag“ davor.
- Bei einer Karte für sich stehen dort Problem, Intent, Goal, Scope und deine Worte.
- Bei Tickets im Software-Weg stehen die vier Punkte einmal in der übergeordneten Karte, der Spec; das Ticket trägt deine Worte und den Verweis darauf, wie heute in der Anleitung des Software-Wegs.
- Der Plan ist die Checkliste der Karte. Karten, die in Rootwork angelegt wurden, haben eine andere Form; der Harness liest beide.
- Alte Karten ohne die vier Punkte werden nicht auf einmal umgeschrieben: Nimmt sich jemand eine vor, ergänzt der Planer sie zuerst.
**Warum:** Im Plan steht: super-board ist die Grundlage, „kein eigenes Kartenformat“ daneben (Punkt 24). Gemessen: Rootwork liest beide Formen schon und zeigt die Checkliste; 233 von 242 umgezogenen Karten fehlen die vier Punkte. Dein Wort vom 16.12.2026 zum Anpassen der alten Karten: „Das wird ja erst später gemacht“. Von mir abgeleitet: beim Anfassen ergänzen.
**Zurücknehmen:** Den Planer einmal alle alten Karten durchgehen lassen.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde: Die Aufteilung in Spec und Tickets im Software-Weg wäre verloren gegangen. Sie bleibt jetzt.

## 41. Wie arbeitet der direkte Weg, und fragt noch ein Fenster?

**Überholt am 24.12.2026:** Es gilt Änderung A am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Was tut eine Sitzung auf dem direkten Weg, und bleibt das Auswahlfenster „Arbeitsweg“?
**Entscheidung:** Die Sitzung klärt mit dir, was unklar ist, legt eine Karte mit Plan an, arbeitet die Punkte ab, hakt sie einzeln ab und prüft am Ende jeden Punkt mit Beleg. Fragen beantworten, Planen, Karten anlegen und Git-Pflege brauchen keine Karte, wie heute. Ein Auswahlfenster gibt es nicht mehr: Welcher Weg gilt, steht immer in der Einstellung (Harness, Projekt, Sitzung), und dein Wort im Chat geht vor.
- Ein neuer Harness beginnt mit dem allgemeinen Weg.
- Dein Harness hier behält bei der Umstellung den einfachen Weg, der jetzt „direkt“ heißt, weil du ihn für diese Werkbank gesetzt hast. Umstellen kannst du ihn im Fenster.
**Warum:** Deine Worte zu dem Fenster: „weg 1 2 oder 3 als standard weg für die session damit er nicht bei jeden scheiss fragt“ (08.12.2026) und, statt es zu beantworten, „Einfacher bitte bitte IMMER“ (20.12.2026, zweimal). Für neue Harnesse steht im Plan der allgemeine Weg als Vorgabe (Punkt 29, dein Wort vom 18.12.2026); für diese Werkbank gilt dein Wort vom 04.12.2026: „AB JETZT NUR NOCH DEN EINFACHEN HARNESS WEG BENUTZEN“. Weil immer ein Weg eingestellt ist, gibt es den Fall nicht mehr, für den das Fenster da war. Der Weg bleibt deine Wahl: Kein Agent stellt ihn um. Der Ablauf steht im Plan (Punkt 25).
**Zurücknehmen:** Eine Einstellung „bei neuer Aufgabe fragen“ lässt sich ergänzen.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde zweimal: Die Begründung passte nicht zu deinen Worten. Sie ist neu geschrieben, die Entscheidung blieb.

## 42. Wie arbeitet der allgemeine Weg?

**Überholt am 24.12.2026:** Es gilt Änderung B am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Wer arbeitet das Board ab, wenn es nicht um Code geht?
**Entscheidung:** Eine Orchestrator-Sitzung nimmt Karten, die in „Ready“ liegen, und schickt sie durch dieselben Spalten wie super-board: In Building arbeitet ein Bauer, in QA ein Tester, in Review ein Prüfer. Der Planer arbeitet davor: Er macht aus einem Auftrag oder einer alten Karte eine fertige Karte im Backlog, mit den vier Punkten und dem Plan. Jeder schreibt sein Ergebnis an die Karte oder verlinkt es dort. Findet der Tester oder der Prüfer einen Fehler an der Arbeit, geht die Karte mit dem Befund zurück nach Ready, und der Bauer nimmt sie wieder; findet der Prüfer einen Fehler am Test, geht sie zurück nach QA. Nach drei Runden kommt sie nach Blocked, und du wirst gefragt. Für die Rückgabe gibt es einen eigenen Befehl (`karte zurueck`), der einen Befund verlangt. Er zählt nicht als „nach Ready ziehen“ im Sinn von Frage 4: Dort stellst du ein, wer eine Karte zum ersten Mal freigibt und aus welchen Spalten. Es laufen höchstens drei Karten gleichzeitig und nur, wenn genug Arbeitsspeicher frei ist. Beide Zahlen stehen im Abschnitt „Board“ (Frage 49).
**Warum:** Im Plan steht: „Agenten (Orchestrator, Planer, Bauer, Tester, Prüfer) arbeiten ein Board ab“ (Punkt 25) und „Jede Spalte nutzt den vorhandenen super-board-Skill“ (Punkt 24). Die Rückgabe ist die von super-board: Seine Anleitungen schieben eine Karte bei einem Fehler an der Arbeit nach Ready und bei einem Fehler am Test nach QA, ohne die Einstellung zu fragen. Die drei Skills bekommen Fassungen ohne Code, die du verlangt hast: „ich denke, wir sollten eine No-Code-Fassung unabhängig davon schreiben“. Von mir abgeleitet: drei Karten, drei Runden und der Platz des Planers.
**Zurücknehmen:** Beide Zahlen sind Einstellungen.
**Prüfung:** Trägt, in der vierten Fassung. Eingewandt wurde: Eine zurückgegebene Karte wäre nicht wieder nach Ready gekommen, und der Text widersprach Frage 4. Jetzt gibt es dafür einen eigenen Weg.

## 43. Was wird an den Prüfern repariert?

**Überholt am 24.12.2026:** Es gilt Änderung B am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Du hast vermutet, dass die Prüfer kaputt sind. Stimmt das?
**Entscheidung:** Nicht kaputt, aber an drei Stellen schwach. Darum gelten drei Regeln, für die Fassungen ohne Code und für den Software-Weg:
- Es zählt nur, was der Prüfer selbst beobachtet hat, mit Beleg je Punkt. Punkte, die er sich selbst gibt, zählen nicht.
- Kein Fund verschwindet: Er wird behoben oder steht offen an der Karte. Das gilt auch für den Tester.
- Je Runde prüft genau einer, und ohne Prüfung wird keine Karte fertig.
In den Fassungen ohne Code stehen die Regeln im Text. Im Software-Weg bleibt, wonach super-board testet und prüft, unverändert (welche technischen Korrekturen es bekommt, steht in Frage 45). Die drei Regeln gibt das Plugin dort jedem Agenten beim Start mit. Das gilt für beide Arten, wie super-board läuft: Startet es die Agenten aus der Sitzung heraus, gibt das Plugin dieser Sitzung die Regeln mit; startet es je Karte ein eigenes Claude in einer neuen Arbeitskopie, ist das Plugin dort eingeschaltet (Frage 35) und gibt sie selbst mit.
**Warum:** Dein Wort vom 15.12.2026: „wahrscheinlich sind auch hier die Prüfer kaputt.“ Gemessen an 13 fertigen Läufen: In 4 fanden sie echte Fehler, in 3 nur Kleinigkeiten, in 5 nichts, einmal lief kein Prüfer. Einmal gab sich ein Prüfer 100 von 100 Punkten, obwohl etwas fehlte; zweimal sah der Tester eine Lücke und ließ sie trotzdem durch; einmal schrieben zwei Prüfer gegensätzliche Berichte. Es waren nur Probekarten, darum ist die Messung klein. Gemessen am 21.12.2026: Ein Text, den der Harness beim Start mitgibt, kommt bei einem Agenten an, auch bei einem, den ein Workflow startet; so startet super-board seine Tester und Prüfer im Normalfall. Der zweite Fall wird beim Bau gemessen. Ob die Regeln sie besser machen, ist noch nicht gemessen.
**Zurücknehmen:** Die drei Regeln stehen in einer Datei; sie zu leeren schaltet sie ab.
**Prüfung:** Trägt, in der vierten Fassung. Eingewandt wurde: Die Regeln für Tester und Prüfer wären nur bei einer der zwei Arten angekommen, wie super-board läuft. Jetzt gibt es für beide einen Weg.

## 44. Geht das Planen ohne Code?

**Überholt am 24.12.2026:** Es gilt Änderung B am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Kommt `/to-spec` ohne Code aus?
**Entscheidung:** Nur zum Teil, darum bekommen `/to-spec` und `/to-tickets` Fassungen ohne Code, wie Bauen, Testen und Prüfen auch. Sie behalten Ablauf und Vorlage (Problem, Lösung, Nutzergeschichten, „Nicht dabei“, Karten im Ticketformat) und lassen weg, was Code braucht: das Durchsuchen des Repos, die Teststellen und die technischen Entscheidungen. Der Planer benutzt sie auf dem direkten und dem allgemeinen Weg; für Software bleiben die Originale. Wo die Karten eines Projekts liegen, weiß der Harness aus seinen Einstellungen; die Datei, in der super-board das nachliest, brauchen die beiden Fassungen nicht.
- Auf dem direkten Weg genügt ein Repo auf GitHub, dort ist die Karte ein Issue.
- Auf dem allgemeinen Weg arbeiten Agenten ein Board ab, dafür braucht es zusätzlich das Board.
Fehlt eins von beiden, hält der Planer an und sagt es dir; selbst legt er auf GitHub nichts an. Ein Board richtet der Harness nur auf deinen Klick ein: beim Import, oder im Abschnitt „Board“ mit „Board einrichten“. Diese Zeile kommt dort zu den Feldern aus Frage 4 und 49 dazu und erscheint nur, solange das Projekt kein Board hat. Ein Repo legt der Harness nicht an.
**Warum:** Gemessen: `/to-spec` verlangt einen eingerichteten Ort für die Karten, lässt das Repo durchsuchen und stimmt Teststellen ab. Die letzten beiden Dinge ergeben ohne Code keinen Sinn. Dass alle Karten auf GitHub liegen, steht im Plan (Punkte 8 und 9). Dort ist auch notiert, dass ein Agent die Fassung ohne Code vielleicht von selbst überträgt; eine feste Fassung sorgt dafür, dass er es jedes Mal gleich tut.
Das Einrichten des Boards gehört laut Plan zur Einrichtung (Punkt 3), und der vorgegebene Weg arbeitet ein Board ab (Punkte 25 und 29). Gemessen: Von den 22 Projekten hier haben alle ein Repo auf GitHub, aber im Konto coastcoder gibt es noch kein einziges Board, für elf Projekte. Ohne einen Weg zum Board liefe dort der vorgegebene Weg nicht; für das Repo gibt es kein Problem zu lösen.
Von mir abgeleitet:
- die beiden Fassungen für den Planer. Verlangt hast du die drei für Bauen, Testen und Prüfen (Punkt 26);
- dass der Planer anhält, statt selbst etwas auf GitHub anzulegen;
- die Stelle, an der du das Board einrichtest.
**Zurücknehmen:** Die beiden Fassungen löschen, dann überträgt der Planer frei. Ein eingerichtetes Board löschst du auf GitHub; die Karten bleiben im Repo.
**Prüfung:** Trägt, nach acht Einwänden. Eingewandt wurde vor allem: Der Harness hätte fehlende Repos auf GitHub angelegt, obwohl du das nie verlangt hast. Das ist gestrichen; das Board richtet er nur auf deinen Klick ein.

## 45. Wie kommt super-board in den neuen Harness?

**Überholt am 24.12.2026:** Es gilt Änderung B am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Wird super-board Teil des Plugins, und was ist mit den Ergänzungen zu ponytail?
**Entscheidung:** In zwei Teilen.
- Die Methode kommt mit dem Plugin und ist damit nach jeder Installation da: Ticketformat, Spalten und die Fassungen ohne Code für Planen, Bauen, Testen und Prüfen. Damit arbeiten der direkte und der allgemeine Weg.
- Das volle super-board für Software bringt der Installer mit, in einer festen, geprüften Fassung. In ein Projekt kommt es, sobald dieses den Software-Weg bekommt, beim Import oder wenn du ihn das erste Mal wählst; so geht es auch bei Projekten, die erst nach der Installation dazukommen. Dabei richtet der Harness im Projekt alles ein, was er selbst kann. Drei Dinge braucht er von dir: das Board (er schlägt eins vor), die GitHub-Anmeldung, wenn sie fehlt, und für größere Vorhaben dein Ja, dass er je Karte einen Zweig hochlädt (Frage 32); welche Prüfbefehle das Projekt hat, liest er selbst und zeigt sie dir.
- An der eingerichteten Kopie im Projekt bringt er die technischen Korrekturen des alten Harness an; das Original bleibt unverändert:
  - Arbeitskopien lassen sich unter Windows anlegen (der Wächter vergleicht Pfade sonst falsch).
  - Zwei Rechner an einem Board nehmen sich keine Karte weg: Die Kartenliste nennt die Zuständigen, und nach dem Zugreifen wird nachgesehen, ob ein anderer schneller war.
  - Die Vorprüfung bricht unter Windows bei vielen Karten nicht mehr ab.
  - Die Agenten suchen gezielt nach Zweigen und Karten, und der Prüfer setzt einen Pull Request auf „bereit“, bevor er ihn zusammenführt. Das ändert einen Handgriff, nicht, wonach er prüft.
  - Als Freigabe eines Menschen zählt ein „done“ an einer Karte nicht mehr, wenn es vom Konto eines Agenten kommt.
  - Welche Modelle laufen, kommt aus deinen Einstellungen statt aus der festen Leiter.
  Weg fällt nur die Korrektur zum Bündel je Karte, samt dem Abhaken der Prüftore darin, weil es das Bündel nicht mehr gibt.
- ponytail kommt mit super-board unverändert mit. Die Zusatzregel „vor dem Eigenbau fertigen Code suchen“ steht im Regelblock, weil sie für alle Wege gilt. Der kleine Lesebefehl, der gekennzeichnete Abkürzungen im Code findet, wird beim Einrichten eines Software-Projekts weiter mitgegeben, weil `/super-collect` ihn als Quelle benutzt.
**Warum:** Im Plan steht: super-board ist die Grundlage aller Wege (Punkt 24), es wird über den Installer eingerichtet (Punkt 3), und der Software-Weg ist „das heutige volle super-board mit Code-Kopie“ (Punkt 25). Dass die Kopie je Projekt erst mit dem Software-Weg entsteht und nicht schon bei der Installation, ist von mir abgeleitet: Bei der Installation gibt es die Projekte oft noch nicht. In den Harness-Ordner selbst gehört das volle super-board nicht, denn seine Skripte erwarten ihren Platz im Projekt. Dein Wort vom 24.10.2026: „bitte halte dich auf jeden Fall immer an Superboard als funktionierendes System.“
**Zurücknehmen:** super-board lässt sich jederzeit fest ins Plugin aufnehmen, die Lizenz erlaubt es.
**Prüfung:** Trägt, in der fünften Fassung. Eingewandt wurde: In der Liste der Korrekturen an super-board fehlte eine, und der Installer hätte deiner ersten Wahl vorgegriffen. Beides ist berichtigt.

## 46. Wann meldet sich die Arbeitsweg-Sperre?

**Überholt am 24.12.2026:** Es gilt Änderung C am Ende dieser Datei; der Text hier bleibt als Verlauf stehen.

**Frage:** Sie soll nur Abschließen und Ausliefern anhalten. Was tut sie beim normalen Arbeiten, und was genau hält sie an?
**Entscheidung:** Beim Arbeiten hält sie nie etwas an, sie meldet nur Lücken: Ändert eine Sitzung Dateien ohne Karte, oder fehlen der Karte Plan, Problem, Intent, Goal oder Scope, steht das einmal je Sitzung als Hinweis bei Claude und in der Kachel „Hinweise“. Genauer prüft sie, wenn eine Karte fertig gesetzt oder geschlossen wird und wenn etwas ausgeliefert wird (Zusammenführen, Push auf `main`, Release, Veröffentlichen): Gibt es eine Karte, und ist jeder Planpunkt erledigt? Bei „Hinweis“ sagt sie, was fehlt, und lässt es durch; bei „Sperre“ hält sie an; bei „Aus“ sagt sie nichts.
**Warum:** Im Plan steht: „Prüfungen melden Lücken und halten nur Abschließen und Ausliefern an, nicht die Arbeit“, Vorgabe „Hinweis“ (Punkt 28). Dein Wort vom 09.12.2026: „Ansonsten blockieren wir ja das komplette System, weil alles geblockt wird.“ Von mir abgeleitet: ein Hinweis je Sitzung statt bei jeder Nachricht.
**Zurücknehmen:** Stufe im Fenster ändern.
**Prüfung:** Trägt, in der zweiten Fassung. Eingewandt wurde: Die Sperre hätte beim Arbeiten ganz geschwiegen, du wolltest einen Hinweis auf Lücken. Jetzt meldet sie einmal je Sitzung, was fehlt.

## 47. Woher kommt die Roadmap ohne Rootwork?

**Frage:** Phasen und Abnahmen sind Karten auf GitHub. Was ist mit den 19 Projekten, die ihre Roadmap noch in einer Projektdatei haben?
**Entscheidung:** Ein importiertes Projekt kommt nur aus GitHub. Ein noch nicht importiertes zeigt die Seite bis dahin wie heute aus seiner Projektdatei, mit dem Hinweis „noch nicht importiert“. Mit dem Import ist die Projektdatei erledigt: Sie wird nicht mehr gelesen und nicht mehr gepflegt, bleibt aber liegen. Gebaut wird die Seite mit einem Befehl, veröffentlicht von Claude unter derselben Adresse wie heute.
**Warum:** Dein Wort vom 16.12.2026 ist „Nur GitHub“, und im Plan steht dazu „keine Kopie in der Projektdatei“ (Punkt 8). Solange ein Projekt nicht importiert ist, gibt es seine Phasen und Abnahmen auf GitHub noch gar nicht; seine Projektdatei ist dann keine Kopie, sondern die einzige Stelle. Je Projekt gilt immer genau eine Quelle, nie zwei. Ohne die Übergangszeit verschwände am Tag der Umstellung alles, was du heute auf der Roadmap siehst, und das Umziehen alter Karten hast du auf später gelegt („Das wird ja erst später gemacht“).
**Zurücknehmen:** Eine Einstellung schaltet die Übergangszeit ab; dann steht bei solchen Projekten nur „noch nicht importiert“.
**Prüfung:** Trägt, in der dritten Fassung. Eingewandt wurde: Die Abweichung von „nur GitHub“ war nicht genannt, und offen blieb, was nach dem Import mit der Projektdatei geschieht. Beides steht jetzt da.

## 48. Was tut der Harness, wenn der Arbeitsspeicher knapp ist?

**Frage:** Hinweis oder Halt, und bei welchen Befehlen?
**Entscheidung:** Vor dem Start eines großen Prozesses misst er den freien Speicher. Bleibt nach Abzug dessen, was der Prozess bekanntermaßen braucht, weniger als deine Untergrenze übrig, hält er den Start an und sagt, wie viel fehlt. Claude wartet und versucht es dann noch einmal. Fremde Programme beendet er nie. Die Liste steht in der Einstellungsdatei und ist erweiterbar. Am Anfang enthält sie:
- mit bekanntem Bedarf: ComfyUI (9,8 GB), Ollama-Modelle (die Größe des Modells) und jede Claude-Sitzung, die der Harness selbst im Hintergrund startet (1 GB);
- ohne bekannten Bedarf, also nur mit der Untergrenze: Prüfläufe (`npm test`, `vitest`, `playwright`, `npm run build`), Entwicklungsserver (`vite`, `next dev`, `npm run dev`, `npm run start`) und Videowerkzeuge (`ffmpeg`).
Untersitzungen, die Claude in der App startet, zählen wie die Hintergrundsitzungen (1 GB). Was auf der Liste steht, prüft er in jeder Sitzung, die in diesem Harness oder einem seiner Projekte läuft, auch in einer, die du selbst öffnest; er prüft auch Server, die Claude über die Vorschau der App startet, zum Beispiel ComfyUI. Außerhalb dieser Ordner gibt es den Harness nicht (Frage 35), dort prüft er nichts. Den Start deiner eigenen Sitzung kann er nicht anhalten, weil sie schon läuft, wenn er geladen wird; dann zeigt er in der Kachel, dass es knapp ist.
**Warum:** Dein Wort vom 16.12.2026: „dass wenn große Prozesse angestoßen werden, dass sie nicht den kompletten Rechner zum Abschmieren bringen“; Prüfprozesse nanntest du dabei ausdrücklich, und du meintest große Prozesse „generell“. Ein bloßer Hinweis käme zu spät, weil der Prozess dann schon läuft. Messung, Rechenregel, der Bedarf von ComfyUI und das eine Gigabyte je Hintergrundlauf kommen aus dem alten Harness; zum Bedarf von ComfyUI sagtest du: „NEIN DER IST BEKANNT“. Von mir abgeleitet: welche weiteren Befehle am Anfang auf der Liste stehen.
**Zurücknehmen:** Die Untergrenze in der Kachel senken oder einen Befehl aus der Liste nehmen; eine leere Liste schaltet die Prüfung ab.
**Prüfung:** Trägt, in der sechsten Fassung. Eingewandt wurde: Der Schutz versprach mehr, als er kann. Jetzt steht da, dass er nur in Ordnern des Harness wirkt und eine Sitzung, die du selbst öffnest, nicht aufhalten kann.

## 49. Welche alten Einstellungen fehlen noch im Fenster?

**Frage:** Fehlt außer „Ready“ noch etwas?
**Entscheidung:** Fünf kommen dazu.
- Im Abschnitt „Allgemein“: ab wann an ungesicherte Arbeit erinnert wird (Frage 3) und wie viele Tage vor dem Ablauf einer Anmeldung gewarnt wird (30).
- Im Abschnitt „Board“: wer an neue Karten als Zuständiger kommt, wie viele Karten gleichzeitig laufen und nach wie vielen Runden du gefragt wirst (beides Frage 42).
Beim Zuständigen ist „wer die Karte anlegt“ voreingestellt, also das GitHub-Konto des geltenden Zugangs-Profils; so hat jede Karte genau einen. Nur Karten für super-board bekommen ihn erst beim Zugreifen (Frage 32). Alles Übrige, was der Harness festlegt, steht mit Erklärung in der Einstellungsdatei, und Claude ändert es auf deine Bitte: die Namen von Spalten und Feldern (voreingestellt liest er sie aus dem Board), Arten und Länge der Kartentitel, der Takt der Live-Anzeige, die Übersicht der Zugänge am Anfang einer Sitzung. Weg fallen nur Einstellungen zu Teilen, die nicht mitkommen: Arbeitspakete, altes Dashboard, Sprache, Architekturbilder und der laufende Abgleich zwischen Rootwork und GitHub. Alte Boards aus Rootwork zieht weiter Rootwork selbst auf GitHub um; dafür bleibt der Abgleich dort und im alten Harness, bis das letzte Board umgezogen ist. Im neuen Harness gibt es ihn nicht, weil der nur Karten liest, die schon auf GitHub liegen.
**Warum:** Deine Worte: „alles einstellbar“ (04.11.2026) und gegen zu viele Schalter „fünfmal dasselbe in zehn Unterpunkten“ (30.09.2026). Darum steht im Fenster, was du selbst oft ändern willst, und der Rest in der Datei. Durchgesehen sind die 20 Einstellungen, die die Anleitungen des alten Harness nennen (Liste in der Messdatei). Beim Zuständigen ist heute ein Konto von WEE voreingestellt; für andere Nutzer wäre das falsch. Dein Wort vom 18.12.2026: „Es gibt immer einen Zuständigen“; du sagtest es zur Sicherheitswarnung. Von mir abgeleitet: dass es auch für Karten gilt, welche fünf ins Fenster kommen und „wer die Karte anlegt“.
**Zurücknehmen:** Jede weitere Einstellung lässt sich einzeln ins Fenster holen.
**Prüfung:** Trägt, in der vierten Fassung. Eingewandt wurde: Spaltennamen waren fest eingetragen, und Import und Umzug alter Karten waren verwechselt. Beides ist berichtigt.

## 50. Wie liest eine Sitzung geschützte Daten der Firma?

**Frage:** Der Datenschutz-Wächter sperrt. Bleibt der Auftrag an die Anmeldung der Firma?
**Entscheidung:** Ja. Eine Sitzung ohne Firmenkonto gibt die Lesearbeit mit einem Befehl weiter; er läuft unter der Anmeldung der Firma und gibt nur eine geprüfte Antwort zurück. Der Befehl wird aus dem alten Harness übernommen, mit den Mustern der Prüfung. Für seinen Lauf gelten die Sperren des Plugins, und er bekommt nur die Werkzeuge der einen Quelle. Eine feste Zeitgrenze gibt es nicht, ein langer Lauf darf arbeiten. Beendet wird er nur, wenn er wirklich hängt: eine Weile keine Ausgabe und keine Rechenarbeit; die Weile ist einstellbar. Dann kommt eine klare Meldung. Die Prüfung der Antwort findet E-Mail-Adressen, Telefonnummern, IBAN und Schlüssel und hält die Antwort dann zurück. Kontonummern ohne IBAN, Namen und Anschriften erkennt sie nicht; die sind nur durch die Anweisung an den Lauf ausgeschlossen. Welche Quellen geschützt sind, bleibt in deiner Datei; ohne sie ist nichts geschützt.
**Warum:** Dein Wort vom 26.11.2026: „und das halt alles immer so über die anderen machen lässt. Automatisch.“ Am alten Code nachgelesen: Der Befehl holt sich dort die Sperren aus den Arbeitspaketen, die nicht mitkommen; darum die Sperren des Plugins. Die Beobachtung hängender Läufe liegt auch bei den Arbeitspaketen, besteht aber nur aus zwei Dateien ohne Abhängigkeiten und zieht mit um; ihre Vorgabe von 30 Minuten Stille bleibt. Zu festen Zeitgrenzen sagtest du am 12.11.2026: „Diese komplette Zeitsperre ist kompletter Bullshit auch.“ Die Muster ziehen um: E-Mail, Telefon und IBAN aus der Ontologie-Prüfung (`ontologie/pruefen.mjs`), Schlüssel aus beiden Stellen, die der alte Befehl heute benutzt: der Schlüssel-Suche (`checks/credential-scan.mjs`) und dem Zugangsdaten-Wächter (`zugangsdaten-guard.js`). Von mir abgeleitet: dass dein Wort zur Zeitsperre auch für diesen Lauf gilt.
**Zurücknehmen:** Die Datei mit den Quellen leeren.
**Prüfung:** Trägt, nach sechs Einwänden. Eingewandt wurde unter anderem: Die Quelle der Muster für Schlüssel war falsch genannt, und eine feste Zeitgrenze von zehn Minuten widersprach deinem Wort zu Zeitsperren. Jetzt gibt es keine Gesamtdauer; nur ein Lauf, der wirklich hängt, wird beendet.

# Teil 5: Was seit dem 24.12.2026 anders gilt

Du hast die Arbeitswege, die Sperre und die Leiste neu festgelegt. Die Vorlage für die Wege ist die Grafik „Vier Arbeitswege“, die du am 24.12.2026 mit der anderen Sitzung durchgegangen bist. Sie liegt hier als [Bild](grafik/vier-arbeitswege.png) und als [Seite](grafik/vier-arbeitswege.html), daneben deine ursprüngliche Grafik [„Drei Arbeitswege“](grafik/drei-arbeitswege-original.html), nach der das Plugin zuerst gebaut werden sollte.

## Änderung A: Es gibt vier Wege, und ihr Etikett hängt an der Karte (ersetzt Frage 41, ergänzt Frage 4)

- **Direkt** (`weg:direkt`): Arbeit an einer Karte, die es schon gibt und die freigegeben ist. Kein Nachfragen, keine neue Karte. Die Sitzung oder ein Bauer plant, arbeitet alle Unterpunkte selbst aus und hakt sie an dieser Karte ab. Test, Prüfung und Abschluss laufen so, wie es der Weg der Auftragskarte verlangt. „Direkt“ gibt es als Etikett und in der Startfrage, nicht als Vorgabe für ein Projekt oder den Harness.
- **Einfach** (`weg:einfach`), bisher „direkt“ genannt: du und eine Sitzung, eine Karte mit Checkliste. Dein Auftrag im Chat ist die Freigabe. Die Sitzung testet und prüft selbst, mit Beleg je Punkt.
- **Erweitert** (`weg:erweitert`), bisher „allgemein“ genannt, und **Software** (`weg:software`): Änderung B.
- Das Etikett an der Karte geht vor. Ohne Etikett gilt die Einstellung der Sitzung, dann des Projekts, dann des Harness. Ein neuer Harness beginnt mit „erweitert“.
- Am Anfang einer Sitzung fragt der Harness einmal, was für eine Sitzung es ist: neues Projekt, bestehendes Projekt, Recherche oder direkt an einer Karte. Danach fragt er nicht mehr nach dem Weg.

**Warum:** Deine Worte vom 24.12.2026: „Der direkte Arbeitsweg ist nicht direkt, das ist der einfache Weg … Es muss ja einen Weg geben, mit dem die KI selber arbeiten kann und selber Unterpunkte bearbeitet.“, „das ist doch alles auch über lables steuerbar wenn der wegtyp an der karte hängt!!!!“, „es läuft an den vorhanden karten … ER IST DA UM ARBEIT AN DEN KARTEN SELBT ZU ERLEDIGEN“ und „er fragt mich auch nicht welche art von session das ist (neues projekt, bestehendes projekt, recherche, oder direkt)“.
**Zurücknehmen:** Die Startfrage lässt sich in den Einstellungen abschalten; das Etikett an einer Karte änderst du jederzeit.

## Änderung B: super-board ist die Grundlage aller Wege, mit seinen Originalen (ersetzt die Fragen 42 und 44, teilweise 43 und 45)

- Eigene Fassungen ohne Code für Planen, Zerlegen, Bauen, Testen und Prüfen gibt es nicht mehr. Der erweiterte Weg läuft wie der Software-Weg mit `/super-board run` und den Skills von super-board.
- Karten ohne Code bekommen je Agent einen kurzen Zusatz (`mod/core/software/zusatz/`): keine Code-Kopie, kein Zweig, kein Pull Request, das Ergebnis liegt in den Dateien des Projekts oder an der Karte. Was die Testläufe dazu gezeigt haben, steht in `docs/testlauf-ohne-code.md`.
- Es bleiben die drei Regeln für Tester und Prüfer (Frage 43), die technischen Korrekturen an super-board und ponytail (Frage 45), und dass der Harness nie ein Repo und nur auf deinen Klick ein Board anlegt (Frage 44).
- Eingerichtet wird super-board jetzt auch in Projekten auf dem erweiterten Weg.

**Warum:** Die Festlegung in der Grafik: „super-board ist die Grundlage aller vier Wege. … Wir bauen keinen eigenen Prüfprozess, kein eigenes Kartenformat, keinen eigenen Ablauf. Angepasst wird nur, wo ein Testlauf zeigt, dass ein Skill bei Arbeit ohne Code scheitert, und dann als kurzer Zusatz zum Skill, nie als Neubau.“
**Zurücknehmen:** Die Zusätze sind vier Textdateien; eine leere Datei schaltet ihren Zusatz ab.

## Änderung C: Ohne Karte wird nicht gearbeitet (ersetzt Frage 46)

Die Sperre steht bei einem neuen Harness auf „Sperre“ statt auf „Hinweis“ und hält auch beim Arbeiten an: wer Dateien ändert, ohne an einer Karte zu arbeiten, wer eine Karte an den Kartenbefehlen vorbei schließt und wer ausliefert, solange an der Karte etwas offen ist. Fragen beantworten, Planen, Karten pflegen und Aufräumen in Git bleiben frei. Helfer und Unterpunkte laufen auf der Karte der Sitzung weiter, daraus entsteht keine zweite Karte. Wo keine Karte möglich ist (kein Repo auf GitHub, GitHub nicht erreichbar), sagt die Sperre das und lässt weiterarbeiten.

**Warum:** Deine Worte vom 24.12.2026: „wenn karten nicht erstellt oder gepflegt werden BRICHT DAS GANZE ROOTWORK SYSTEM ZUSAMMEN“ und „wir brauchen EINEN DIREKTEN WEG ZUM ERZWINGEN SONST WERDEN AKRTEN ZUR ARBEIT AN KARTEN ERSTELLT“. Dein älteres Wort „Ansonsten blockieren wir ja das komplette System“ (09.12.2026) gilt weiter: darum hält sie nur an, wo eine Karte möglich ist.
**Zurücknehmen:** Die Stufe stellst du im Fenster um.

## Änderung D: Die Leiste hat zwei flache Zeilen, rechts ausgerichtet (ersetzt Frage 10)

Oben stehen „Harness“, daneben der Hinweis mit seinem Grund, daneben der Knopf „Mod“; darunter der Rest (Sitzungstyp, Weg, Modell, Karte). Wird es eng, fallen ganze Angaben weg, und der Name der Karte bleibt am längsten stehen. Die Knöpfe haben keinen eigenen Rahmen, damit keine Zeile höher ist als ihr Text.

**Warum:** Dein Wort vom 24.12.2026: „die mod topleiste überm chat nimmt viel zu viel platz ein. ich will oben rechts harness daneben hinweis daneben mod darunter den rest“, und vom 25.12.2026 zu den zwei hohen Zeilen, die daraus wurden: „das nimmt immer noch zuviel platz ein“. Danach hatte ich alles in eine Zeile gelegt; das war nicht deine Anordnung, und du schriebst dazu: „man kann absolut NICHTS ABLESEN“ und „ich hatte dir klare regeln zur anordnung gegeben“.
**Zurücknehmen:** Jede Angabe lässt sich einzeln herausnehmen.

## Änderung E: Der Installer richtet nur noch den neuen Harness ein (ersetzt Frage 36)

Kein Schritt holt oder startet noch den alten Harness. Liegt er im gewählten Ordner, stellt der Installer gleich um: Alles, was zum alten gehört, zieht in eine Sicherung um, Projekte und Anmeldungen bleiben, gelöscht wird nichts. Lässt sich der neue Harness nicht einrichten, ist die Einrichtung nicht fertig, und das Ende sagt warum. Gebaut ist das auf einem eigenen Zweig von Rootwork; ausgeliefert wird es erst auf dein Wort.

**Warum:** Dein Wort vom 23.12.2026 auf die Auskunft, dass der Installer zuerst wieder den alten Harness einrichtet: „BEHEBE DAS SOFORT“.
**Zurücknehmen:** Den Zweig nicht ausliefern; der heutige Installer bleibt unberührt.

## Änderung F: Der Harness merkt sich, welcher Commit zu welcher Karte gehört

Laufen mehrere Karten zugleich, geht beim Hochladen nur hinaus, was fertig ist. Dafür merkt sich der Harness nach jedem Commit, an welcher Karte er entstand. Nennt der Betreff eine Karte, an der die Sitzung gearbeitet hat („Suche gebaut (#12)“), zählt diese; so stimmt es auch, wenn erst eingecheckt wird, nachdem schon die nächste begonnen hat. Steckt Angefangenes in dem, was hinausginge, hält er an und nennt den letzten Stand davor. Eine fertige Karte wartet nicht mehr auf eine andere, die noch läuft. Was du selbst im Terminal eincheckst, trägt keinen Vermerk; dann zählt wie bisher, wann die laufende Karte begann.

**Warum:** Ein Prüfer hat gezeigt, dass eine halbe Karte mit einer fertigen auf den Hauptzweig gegangen wäre, sobald ihr Bauer aufgehört hatte.
**Zurücknehmen:** In `mod/core/hook.mjs` den Eintrag mit `guards/outgoing.mjs` entfernen; dann zählt überall wieder der Zeitpunkt.

## Änderung G: In der Live-Ansicht ist jedes Projekt ein Block zum Auf- und Zuklappen

Das Projekt der Sitzung ist oben angeheftet, auch wenn dort gerade niemand arbeitet, und beginnt aufgeklappt. Die anderen folgen nach Namen, beginnen zugeklappt und nennen die Zahl ihrer Karten. Was du klappst, bleibt so, bis die Sitzung endet. Welches Projekt das der Sitzung ist, sagt zuerst die Karte, an der sie arbeitet, dann deine Wahl am Anfang, dann der Ordner, in dem sie steht. Oben heißt: als erstes in der Liste. Beim Rollen wandert es mit, denn auf der Desktop-App kann ein Mod nichts am Rand festhalten.

**Warum:** Dein Wort vom 25.12.2026: „projekte in live ansicht nicht auf und zu klappbar, projekt der session muss immer oben angeheftet sein“. Dass die anderen zugeklappt beginnen und die Karte vor der Wahl zählt, ist von mir: Sonst läge die Karte, an der gerade gearbeitet wird, in einem zugeklappten Block. Bei dir hatte ein einziges anderes Projekt 29 Karten in Arbeit und schob alles nach unten.
**Zurücknehmen:** In `mod/hooks/abschnitt-live.tsx` die Vorgabe `offen` auf wahr stellen; dann beginnt alles aufgeklappt.

## Änderung H: Alle anderen Projekte liegen in einer Karte, und jede Karte einer Sitzung lässt sich aus ihr öffnen

Unter dem Projekt der Sitzung steht eine einzige zugeklappte Karte „Weitere Projekte“. Darin sind alle anderen. Dasselbe gilt überall, wo etwas mit der Zahl der Projekte, Profile oder Sitzungen wächst: Es zeigt die ersten und den Rest auf Knopfdruck, und lange Wahlfelder haben eine Suche.

Eine Sitzung, die nur steuert, hat keine eigene Karte. Sie zeigt jetzt die Karten, an denen ihre Agenten arbeiten, und jede hat ihren Knopf. Geht das Öffnen nicht, steht der Grund direkt unter dem Knopf, und wenn es den Knopf nicht mehr gibt, oben im Fenster. Der gelbe Satz im Fenster ist für dich geschrieben, nicht mehr der Text, den Claude liest.

**Warum:** Deine Worte vom 25.12.2026: „die projekte sollten auch eine aufklappbare karte sein … überprüfe die mod auf solche skalierungs fehler“ und „dieser knopf geht nicht dann taucht die obere meldung auf“. In der Sitzung Oasis waren alle neun Reiter des Browser-Fensters belegt. Der Mod hat das gesagt, aber nur ganz oben im Fenster, wo es niemand sah. Dass er fragt, statt selbst einen Reiter zu schließen, folgt deinem Wort vom 28.11.2026: „Ich möchte nicht, dass du die Tabs schließt.“ Dass ein Projekt schon vor dem Import mit seinen Karten von GitHub erscheint, ist von mir: Bei Oasis lagen dort 108 Karten, und trotzdem stand „noch nicht importiert“ da.
**Zurücknehmen:** Die Karte „Weitere Projekte“ steht in `mod/hooks/abschnitt-live.tsx`, die Grenzen der Listen in `mod/hooks/stil.ts` (`LISTE`).
