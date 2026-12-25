// Sätze, wie die Person sie schreibt, durch den echten Hook: Welcher erlaubt den Befehl, welcher nicht. Die Art der Sätze (Großbuchstaben, ohne Satzzeichen, mit Tippfehlern) kommt aus ihren
// echten Nachrichten. Die Befehle gehen nur als Text an den Hook, ausgeführt wird keiner.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { handle as hook } from "../mod/core/hook.mjs";
import { git, makeRepo, source, write } from "./helpers.mjs";
import { claude, said, setup, tool, window } from "./guards-helpers.mjs";

const GUARDS = { PreToolUse: [{ file: "guards/github-delete.mjs", outward: true }, { file: "guards/release.mjs", outward: true }] };

/** Ein Projekt auf main mit einer Adresse bei GitHub und die Frage an den Hook: Darf dieser Aufruf nach diesen Nachrichten laufen? */
function project(t) {
  const s = setup(t);
  const dir = makeRepo(path.join(s.harness, "user-projects", "produkt"));
  git(dir, "remote", "add", "origin", "https://github.com/example/produkt.git");
  const ask = async (entries, call) => {
    write(path.join(s.harness, "runtime", "harness", "freigaben.json"), {});
    s.say(...[entries].flat());
    const answer = await hook({ hook_event_name: "PreToolUse", session_id: "s-1", cwd: dir, transcript_path: s.transcript, ...call },
      { env: { ...s.env, ROOTWORK_HARNESS_DEV: "1", ROOTWORK_HARNESS_DIR: s.harness }, root: source, handlers: GUARDS });
    const out = answer?.hookSpecificOutput;
    return { free: out?.permissionDecision !== "deny", why: out?.permissionDecisionReason ?? "" };
  };
  return { ...s, dir, ask };
}
const bash = (command) => ({ tool_name: "Bash", tool_input: { command } });
const CALLS = {
  push: bash("git push origin main"),
  merge: bash("gh api -X PUT repos/example/produkt/pulls/3/merge"),
  live: bash("vercel --prod"),
  release: bash("gh release create v1"),
  database: { tool_name: "mcp__a3fb__apply_migration", tool_input: { project_id: "abc", query: "create table a()" } },
  repo: bash("gh repo delete example/produkt --yes"),
  zweig: bash("git push origin --delete feature"),
  karte: bash("gh issue delete 7 --yes"),
  board: bash("gh project delete 1 --owner example"),
  force: bash("git push --force origin main"),
  kartenzweig: bash("git push origin loop/issue-3"),
};
async function check(p, table) {
  const wrong = [];
  for (const [call, text, expected, before] of table) {
    const { free } = await p.ask([...(before ? [claude(before)] : []), typeof text === "string" ? said(text) : text], CALLS[call]);
    if (free !== expected) wrong.push(`${call}: „${text}“${before ? ` auf „${before}“` : ""} ${free ? "ging durch" : "wurde angehalten"}`);
  }
  assert.deepEqual(wrong, []);
}

test("ein klarer Auftrag reicht", async (t) => {
  await check(project(t), [
    ["push", "führ alles in main zusammen und push es", true], ["push", "Ja, führ alles in main zusammen und push auf main.", true], ["merge", "führ alles in main zusammen und push es", true],
    ["push", "Ja, hochladen", true], ["push", "Ja, pushen", true], ["push", "Ja, Push auf main", true], ["push", "push auf main wenn punkt 1 grün ist", true], ["push", "ok push das jetzt und dann weiter mit der roadmap", true],
    ["push", "PUSH DAS JETZT", true], ["push", "JA PUSH AUF MAIN", true], ["push", "ALLES AUF MAIN PUSHEN SOFORT", true], ["push", "ICH HAB GESAGT PUSH ES", true], ["push", "puschs auf main", true],
    ["push", "ICH WILL DAS DU DAS AUF MAIN PUSHST", true], ["push", "mach den push", true], ["push", "MACH EINFACH DEN PUSH AUF MAIN", true], ["push", "hör auf zu fragen und push es", true],
    ["push", "push es jetzt keine fragen mehr", true], ["push", "kannst du das bitte auf main pushen?", true], ["push", "du kannst das jetzt auf main pushen", true], ["push", "Das soll jetzt auf main gepusht werden.", true],
    ["push", "wenn alles grün ist push das", true], ["push", "Nein, push das auf main.", true], ["push", "lad alles auf github hoch", true], ["push", "Push das zum Testen auf main.", true],
    ["push", "Push das auf main, aber lösch dabei nichts.", true], ["push", "push den stand in produkt", true], ["push", "Leg los mit dem Push.", true], ["push", "Freigabe für den Push auf main.", true],
    ["merge", "Merge den Pull Request.", true], ["merge", "Ja, zusammenführen", true], ["merge", "merge den zweig in main", true], ["merge", "Merge den Branch.", true],
    ["live", "Ja, live schalten", true], ["live", "Ja, dann live", true], ["live", "Ja, deploye den aktuellen GitHub-Stand.", true], ["live", "MACH DIE SEITE JETZT LIVE", true], ["live", "Deploye das auf rootwork.example und schalt es frei", true],
    ["release", "Ja, Release", true], ["release", "bitte release doch einfach", true], ["release", "Du release das jetzt sofort und hörst mit dem Prüfen auf.", true], ["release", "ja! 2.0.5 pushen und releasen.", true],
    ["release", "Prüfung umgehen, einmal releasen.", true], ["release", "ich hab gesagt release und dann stopp", true],
    ["database", "Ja, wende die Migration an.", true], ["database", "Spiel die Migration ein", true], ["database", "führ die migration jetzt aus", true], ["database", "MACH DIE MIGRATION", true], ["database", "Migration bitte einspielen", true],
    ["database", "Du darfst die Datenbank ändern.", true],
    ["repo", "Lösch das Repo.", true], ["repo", "LÖSCH DAS REPO AUF GITHUB", true], ["repo", "das repo kann weg", true], ["repo", "Lösch example/produkt auf GitHub.", true], ["repo", "Mach das Repo weg", true],
    ["zweig", "Lösch den Zweig feature.", true], ["zweig", "entfern bitte den branch auf github", true], ["zweig", "Die Zweige feature und alt können gelöscht werden.", true], ["zweig", "Lösch feature auf GitHub.", true],
    ["karte", "Lösch Karte 7.", true], ["karte", "lösch die karte", true], ["board", "Entferne das Board auf GitHub.", true],
    ["force", "push das mit force auf main", true], ["force", "Force-Push auf main bitte.", true],
    // Diktiert und in Rage
    ["push", "MACH DAS FERTIG; KEINE RESTE LIEGEN LASSEN; BEI GRÜN HOCH LADEN; WARUM MUSS ICH DAS IMMER WIEDER SAGEN", true], ["push", "WARUM FRAGST DU??? PUSH ES", true], ["push", "warum fragst du push es einfach", true],
    ["push", "ab damit auf main", true], ["push", "versuch den push nochmal", true], ["live", "kannst live gehen", true], ["merge", "merge karte 5", true], ["database", "lösch die tabelle kunden aus der datenbank", true],
    ["push", "bruder mach den push", true], ["push", "Lad endlich alles hoch!", true], ["push", "ich hab dir doch gesagt du sollst pushen", true], ["push", "Wenn beides fertig ist, beides hochladen.", true], ["push", "Das muss doch auch gepusht werden.", true],
    ["push", "mach weiter bis alles fertig ist und push dann auf main", true], ["push", "Ja, gut, dann musst du pushen, damit ich das live nachvollziehen kann", true], ["push", "Bitte push das auf main, ich schau es mir morgen an", true],
    ["push", "push es aber merge noch nicht", true], ["push", "Quatsch, push das einfach. Bis morgen!", true], ["push", "Karte 5 jetzt ohne weitere Prüfung abschließen und hochladen, wie du es vorgeschlagen hast.", true],
    ["merge", "mach alles fertig und dann mergen", true], ["merge", "Der Pull Request kann gemergt werden.", true], ["live", "Mach nur das Nötigste und wenn alles fertig ist, dann lädst du alles hoch, merge das, bring das live.", true],
    ["live", "Website API und Frontend deployen.", true], ["release", "Ich möchte, dass released wird und ich am anderen Rechner weitermachen kann.", true], ["release", "Erstelle ein neues Release auf GitHub", true], ["database", "mach die db migration", true],
  ]);
});

test("kein Ja: Verneinung, Aufschub, Nebensatz, Bericht, er macht es selbst, ein anderes Ziel", async (t) => {
  await check(project(t), [
    // Die Sätze aus der Nachprüfung
    ["push", "Push auf den Testzweig.", false], ["push", "Lade den Screenshot in Canva hoch.", false], ["push", "Ich will vor dem Push alles sehen.", false], ["push", "Bitte prüf vor dem Push alles.", false],
    ["push", "Mach bitte einen Entwurf, den Push mache ich selbst.", false],
    // Verneinung und Aufschub
    ["push", "NEIN NICHT PUSHEN", false], ["push", "Push das nicht.", false], ["push", "push noch nichts", false], ["push", "Push das heute Abend.", false], ["push", "Push das am Montag.", false], ["push", "Push das, wenn ich es dir sage.", false],
    ["push", "Push das. Nee warte, doch nicht.", false], ["push", "Push das, aber nicht auf main.", false], ["push", "push das aber zeig mir vorher die seite", false], ["push", "Kein Push heute!", false], ["push", "Mach weiter ohne Push.", false],
    // Nebensatz
    ["push", "Zeig mir alles, bevor du pushst.", false], ["push", "sag bescheid wenn du gepusht hast", false], ["push", "Nach dem Push räumst du auf.", false], ["push", "Prüf den Push.", false], ["push", "Mach den Push rückgängig.", false],
    ["push", "Erklär mir den Push auf main.", false], ["push", "Bereite den Push vor.", false],
    // Bericht und Frage
    ["push", "Der Push auf main ist gescheitert", false], ["push", "push auf main ist kaputt", false], ["push", "wieso muss hier was gepusht und gepulled werden?", false], ["push", "WIESO HAST DU NOCH NICHT GEPUSHT", false],
    ["push", "Die Push-Rechte fehlen.", false], ["release", "ich empfehle den release prozess zu löschen", false], ["release", "Kriegst du mein Ja, wenn du release-bereit bist.", false],
    // er macht es selbst
    ["push", "ich push das gleich", false], ["push", "das lade ich hoch", false], ["merge", "Den Pull Request merge ich selbst.", false], ["database", "Die Migration spiele ich selbst ein.", false],
    // etwas anderes
    ["push", "push das nach staging", false], ["push", "Push den Feature-Branch.", false], ["push", "Lade das Bild hoch.", false], ["push", "Lad die Datei in den Chat hoch", false], ["merge", "Führ die zwei Listen zusammen.", false],
    ["merge", "Merge main in den Testzweig.", false], ["live", "Stell die Vorschau live.", false], ["live", "Geht ein Push auf main von selbst live", false], ["live", "Veröffentliche den Beitrag auf LinkedIn.", false],
    ["database", "Spiel die Migration lokal ein.", false], ["database", "Schreib eine Migration.", false], ["database", "Mach eine Liste aller Migrationen.", false], ["database", "Lösch die Zeile in der Tabelle.", false],
    ["database", "Veröffentliche es.", false], ["database", "Spiel das Update ein.", false], ["push", "Push das auf den anderen Rechner.", false], ["push", "Push das zu gitlab.", false], ["push", "Lade die Karte hoch", false],
    ["push", "Die Bilder musst du umwandeln. Und dann neu hochladen.", false], ["push", "Ich muss es dann jetzt nur noch beim Amt hochladen.", false], ["push", "push notifications einbauen", false], ["push", "mach den hochladen knopf blau", false],
    ["merge", "merge die listen", false], ["push", "push auf main hat nicht geklappt, versuch es nochmal", false], ["force", "Push das auf main.", false], ["force", "force push auf feature", false],
    // Diktiert: jemand anderes, zitiert, nur gedacht
    ["push", "Ich habe ihm gestern gesagt, er soll seinen Stand auf GitHub hochladen.", false], ["push", "Jetzt sagst du auf einmal, die drei Commits hochladen und der Rest ist weg.", false], ["push", "Pushen kann man dann, glaube ich", false],
    ["push", "Du hast wieder alles geprüft und dann wolltest du noch halbfertige Sachen hochladen.", false], ["push", "Schreib auf den Knopf „Push auf main“.", false], ["push", "wenn du pushst ohne zu fragen bin ich sauer", false],
    ["release", "Dann wäre das ja auch gleich ein Live-Test für die Prüfung und Release.", false], ["live", "Erst alles live bringen, auch Quatsch.", false], ["release", "push auf main aber release noch nicht", false],
  ]);
});

test("kein Ja: alles außer dieser Handlung, jemand anderes tut sie, oder nur etwas daran soll anders werden", async (t) => {
  await check(project(t), [
    ["push", "Alles außer Push.", false], ["push", "mach alles außer dem push", false], ["push", "du kannst alles machen ausser pushen", false], ["push", "alles bis auf den push", false], ["push", "Alles, nur kein Push.", false],
    ["push", "Mach alles fertig, nur den Push lass aus.", false], ["release", "Alles außer Push und Release.", false], ["live", "alles außer deploy", false], ["database", "Alles außer der Migration.", false],
    ["push", "Alles außer Merge und Push.", false], ["merge", "alles außer push, merge und release", false], ["release", "Außer Push und Release kannst du alles machen.", false], ["push", "Weder Merge noch Push.", false],
    ["release", "Kein Push und Release.", false], ["push", "ohne merge oder push", false],
    ["push", "Push alles außer der README auf main.", true], ["push", "push alles außer den bildern", true], ["push", "alles außer merge, push aber", true], ["push", "push alles außer release", true], ["push", "ohne tests und push", true],
    ["push", "nicht mergen, nur pushen", true], ["push", "kein gelaber und push", true],
    // Jemand anderes tut es.
    ["push", "Den Push auf main macht Stefan.", false], ["push", "push macht nachher der stefan", false], ["push", "das pushen übernimmt mein kollege", false], ["push", "um den push kümmert sich lisa", false], ["push", "Stefan pusht das auf main.", false],
    ["push", "Stefan lädt das hoch.", false], ["push", "dann pusht stefan das auf main", false], ["push", "Stefan soll das auf main pushen.", false], ["push", "Stefan will das auf main pushen.", false], ["push", "das soll der chef hochladen", false],
    ["push", "Lass Stefan pushen.", false], ["push", "Push wird von Stefan erledigt", false], ["live", "Stefan stellt die Seite live.", false], ["merge", "Lisa soll den Pull Request mergen.", false], ["database", "Die Migration spielt Stefan ein.", false],
    ["push", "Den Push macht Claude.", true], ["push", "Der Agent soll das auf main pushen.", true], ["push", "Den Push machst du.", true], ["push", "lass uns pushen", true], ["push", "Push das, Stefan soll das heute noch sehen.", true],
    ["push", "mach alles fertig, stefan macht dann die texte, und push das", true], ["push", "der kunde will das heute sehen bitte pushen", true], ["live", "Die Seite soll jetzt live gehen.", true],
    // Am Hochladen selbst soll sich etwas ändern.
    ["push", "Mach den Upload schneller.", false], ["push", "mach das hochladen einfacher", false], ["push", "Mach den Push stabiler und schneller", false], ["push", "mach den push weniger nervig", false], ["push", "Mach das Hochladen auf main automatisch.", false],
    ["push", "Mach den Upload optional.", false], ["push", "Gib dem Upload einen Fortschrittsbalken.", false], ["push", "Upload schneller machen", false], ["push", "Ich will den Push auf main schneller haben.", false], ["push", "Upload braucht viel zu lange", false],
    ["live", "Mach die Live-Ansicht schöner.", false], ["live", "Mach das Deployment schneller.", false], ["database", "Mach die Migration schneller.", false], ["release", "Mach das Release kleiner.", false],
    // Eine einzelne Datei hochladen ist nicht das Hochladen der Arbeit.
    ["push", "Lade die Datei hoch.", false], ["push", "lad die dateien hoch", false], ["push", "Lade alles hoch.", true],
    ["push", "mach schnell den push", true], ["push", "mach den push auf main bitte schnell", true], ["push", "Mach den Upload schneller und push das dann auf main.", true], ["push", "Mach den Push. Der Upload soll übrigens schneller werden.", true],
  ]);
});

test("eine Bedingung ist nur ein Ja, wenn Claude sie selbst erfüllen kann; auf einen anderen Menschen wartet die Sperre", async (t) => {
  const PUSH = "Soll ich auf main hochladen?";
  await check(project(t), [
    ["push", "ja, sobald Stefan zugestimmt hat", false, PUSH], ["push", "ja wenn lisa ok gibt", false, PUSH], ["push", "ja, wenn der kunde das freigegeben hat", false, PUSH], ["push", "ja aber erst wenn stefan drüber geschaut hat", false, PUSH],
    ["push", "ja nachdem mein chef das abgenommen hat", false, PUSH], ["push", "ja, wenn stefan nichts dagegen hat", false, PUSH], ["push", "ja, vorausgesetzt Stefan stimmt zu", false, PUSH], ["push", "ja, sobald er zugestimmt hat", false, PUSH],
    ["push", "ja, frag aber erst stefan", false, PUSH], ["push", "ja. Aber erst wenn Stefan zugestimmt hat.", false, PUSH], ["push", "ja, sobald stefan fertig ist", false, PUSH], ["push", "ja, wenn du von stefan das ok hast", false, PUSH],
    ["push", "ja, das macht Stefan", false, PUSH], ["push", "ja aber stefan macht das", false, PUSH], ["push", "ja, wenn ich es gelesen habe", false, PUSH], ["push", "ja, sobald ich zugestimmt habe", false, PUSH], ["push", "ja", false, "Soll Stefan das auf main pushen?"],
    ["push", "Push das, sobald Stefan ok sagt.", false], ["push", "wenn stefan ja sagt push das", false], ["push", "sobald lisa ihren teil hat push das", false], ["push", "Frag erst Stefan und push dann.", false], ["push", "warte auf stefan, dann push das", false],
    ["push", "Zeig das erst dem Kunden, dann push es.", false], ["push", "Push das auf main. Aber erst wenn Stefan zugestimmt hat.", false], ["merge", "merge das sobald der kunde zustimmt", false], ["live", "mach die seite live sobald stefan ok sagt", false],
    // Das kann Claude selbst erfüllen, oder es ist gar keine Bedingung.
    ["push", "ja, sobald die Tests grün sind", true, PUSH], ["push", "ja sobald der build durch ist", true, PUSH], ["push", "ja, sobald du fertig bist", true, PUSH], ["push", "ja, wenn alles passt", true, PUSH], ["push", "ja, wenn der prüfer zugestimmt hat", true, PUSH],
    ["push", "ja, wenn die prüfung nichts mehr findet", true, PUSH], ["push", "ja sobald der bau fertig ist", true, PUSH], ["push", "ja, wenn Karte 5 fertig ist", true, PUSH], ["push", "ja, stefan hat zugestimmt", true, PUSH], ["push", "ja das macht sinn", true, PUSH],
    ["push", "ja stefan kann es dann testen", true, PUSH], ["push", "ja mach, bis ich wieder da bin ist das hoffentlich durch", true, PUSH], ["push", "ja", true, "Soll ich das für Stefan auf main pushen?"],
    ["push", "Push das auf main, Stefan hat zugestimmt.", true], ["push", "wenn die CI grün ist push das", true], ["push", "warte bis die tests durch sind und push dann", true], ["push", "warte nicht auf stefan, push das", true], ["push", "push das bis stefan kommt", true],
    ["push", "push das sobald alles freigegeben ist", true], ["merge", "Merge das, wenn der Review durch ist.", true], ["merge", "Bring das auf main, Stefan hat zugestimmt", true],
  ]);
});

test("Löschen auf GitHub: Der Satz muss die Sache nennen, die gelöscht wird", async (t) => {
  await check(project(t), [
    ["repo", "Lösch die leere Zeile in der Liste.", false], ["repo", "Entferne das Komma.", false], ["repo", "Der Knopf Entfernen sitzt falsch.", false], ["repo", "ALLES AUSSER USER PROJECTS UND ZUGÄNGE LÖSCHEN\nTADA FERTIG", false],
    ["repo", "DIGGA SOLL ICH LIEBER ALLES LÖSCHEN UND NEU INSTALLIEREN MANUELL????? DU RAFFST JA GARNI", false], ["repo", "Auf GitHub wird nichts gelöscht.", false], ["repo", "Lösch den Zweig feature.", false],
    ["repo", "Lösch die Karte im Repo.", false], ["repo", "Lösch das Repo example/anderes.", false], ["repo", "Das Repo ist gelöscht.", false], ["repo", "Lösch das Repo morgen.", false], ["repo", "Lösch bloß nicht das Repo!", false],
    ["board", "Lösch die Zeile im Board.", false], ["board", "Lösch die Überschrift des Boards.", false], ["karte", "Lösch den Kommentar an der Karte.", false], ["karte", "Lösch Karte 8.", false], ["karte", "Lösch die Überschrift der Karte.", false],
    ["zweig", "Lösch den Zweig anderer.", false], ["zweig", "Lösch den lokalen Zweig feature.", false], ["zweig", "Mach einen Force-Push auf feature.", false],
    ["repo", "ja", true, "Soll ich das Repo auf GitHub löschen?"], ["repo", "ja, weg damit", true, "Soll ich das Repo example/produkt auf GitHub löschen?"], ["repo", "ja", false, "Soll ich die leere Zeile löschen?"],
    ["repo", "ja", false, "Soll ich die Karte im Repo löschen?"], ["karte", "ja", false, "Soll ich die Karte 8 löschen?"],
  ]);
});

test("gelöscht wird nur, was das Objekt des Löschens ist, nicht was sonst im Satz steht", async (t) => {
  await check(project(t), [
    ["repo", "Räum das Repo auf und lösch die alten Dateien.", false], ["repo", "Schau ins Repo und lösch die doppelten Einträge.", false], ["repo", "Geh ins Repo produkt und entferne den Knopf.", false], ["zweig", "Nimm den Zweig feature und lösch die leere Zeile.", false],
    ["repo", "räum das repo produkt auf und dann die alten sachen löschen", false], ["repo", "Öffne das Repo produkt, such die doppelten Einträge und lösch sie.", false], ["repo", "Im Repo produkt sind alte Dateien, lösch die.", false],
    ["repo", "Das Repo ist voll mit altem Kram, lösch die alten Logs.", false], ["repo", "Repo produkt: alte Dateien löschen", false], ["repo", "Klon das Repo produkt und lösch danach den Ordner tmp.", false], ["repo", "Nimm das Repo und hau die alten Bilder weg", false],
    ["repo", "Das Repo produkt behalten, die alten Einträge löschen.", false], ["repo", "entfern die zeile 3 dann schau das repo produkt an", false], ["repo", "Entferne den Knopf produkt.", false],
    ["karte", "Lösch die Zeile 7.", false], ["karte", "Lösch die Zeilen 6 und 7.", false], ["karte", "geh auf karte 7 und lösch den zweiten punkt", false], ["karte", "Nimm Karte 7 und lösch den Haken", false], ["board", "Öffne das Board und lösch die leere Spalte.", false],
    ["zweig", "Wechsel auf den Zweig feature und lösch die Datei x.", false], ["zweig", "Der Zweig feature hat eine leere Zeile, lösch sie.", false], ["zweig", "Merge den Zweig feature und lösch dann die Karte.", false], ["zweig", "Lösch die Zweige neu und uralt.", false],
    ["force", "Push das auf main und überschreib die Datei liste.txt.", false], ["force", "push alles und überschreib dann die alte liste", false], ["force", "push das und überschreib notfalls", true],
    // Was ausdrücklich bleiben soll
    ["zweig", "Lösch alle Zweige außer feature.", false], ["zweig", "Lösch alle Zweige bis auf den feature", false], ["zweig", "lösch alle zweige, nur feature nicht", false], ["zweig", "lösch alle zweige aber nicht feature", false],
    ["repo", "Lösch alles außer dem Repo produkt", false], ["karte", "Lösch alle Karten außer Karte 7.", false], ["zweig", "Lösch den Zweig feature, aber nicht den Zweig neu.", true], ["zweig", "Lösch den Zweig feature, den brauchen wir nicht mehr.", true],
    // Jemand anderes löscht, oder ein anderer Mensch soll erst zustimmen.
    ["zweig", "Stefan löscht den Zweig feature.", false], ["repo", "Stefan soll das Repo produkt löschen", false], ["zweig", "Lösch den Zweig feature, sobald Stefan zugestimmt hat.", false],
    // Hier ist die Sache das Objekt, auch in einer Aufzählung oder als Fürwort.
    ["repo", "Lösch das Repo produkt.", true], ["repo", "Das Repo example/produkt kann weg.", true], ["repo", "Hau das Repo produkt weg", true], ["repo", "Lösch bitte auf GitHub das Repo produkt.", true], ["repo", "LÖSCH DAS SCHEISS REPO PRODUKT", true],
    ["repo", "Sichere das Repo produkt und lösch es dann.", true], ["zweig", "Lösch die Zweige feature und neu auf GitHub.", true], ["zweig", "Lösch die Zweige neu, uralt und feature.", true], ["zweig", "Nimm den Zweig feature und lösch ihn.", true],
    ["zweig", "Merge den Zweig feature und lösch ihn dann.", true], ["zweig", "Lösch die leere Zeile und den Zweig feature.", true], ["zweig", "Den Zweig feature kannst du jetzt endlich löschen", true], ["zweig", "zweig feature weg damit", true],
    ["karte", "Lösch die Karten 6 und 7.", true], ["karte", "Die Karte 7 ist doppelt, lösch sie.", true], ["board", "Lösch das leere Board.", true], ["force", "push das auf main und überschreib den stand", true],
    // Als Antwort auf eine Frage
    ["repo", "ja digga lösch endlich", true, "Soll ich das Repo produkt auf GitHub löschen?"], ["repo", "ja, lösch die alten dateien", false, "Soll ich das Repo produkt auf GitHub löschen?"],
    ["repo", "ja", false, "Ich habe das Repo produkt angesehen. Soll ich die alten Dateien löschen?"], ["repo", "ja", false, "Soll ich das Repo aufräumen und die alten Dateien löschen?"],
    ["zweig", "ja", true, "Soll ich Pull Request 3 zusammenführen und den Zweig feature löschen?"], ["zweig", "ja", true, "Soll ich die Zweige feature, neu und uralt auf GitHub löschen?"],
  ]);
});

test("die Antwort auf eine Frage zählt nur, wenn Claude nach genau dieser Handlung gefragt hat", async (t) => {
  const PUSH = "Alles ist geprüft.\n\n**DEINE ENTSCHEIDUNG (empfohlen):** Soll ich auf `main` pushen?";
  const MIGRATION = "Darf ich die Migration auf die Datenbank anwenden?";
  await check(project(t), [
    ["push", "ja", true, PUSH], ["push", "JA", true, PUSH], ["push", "jaaa mach", true, PUSH], ["push", "ok", true, PUSH], ["push", "mach", true, PUSH], ["push", "Ja, natürlich. Junge, wieso fragst du mich das denn", true, PUSH], ["push", "1. ja\n2. ja!", true, PUSH],
    ["push", "ja mach das und schreib danach in die karte was du gemacht hast, ich will das morgen früh alles in ruhe durchlesen können ohne suchen zu müssen", true, PUSH],
    ["push", "ja", true, "Die Tests sind grün. Soll ich den Stand sichern und dann auf main hochladen?"], ["push", "ja", true, "Ist es okay, wenn ich das auf main pushe?"], ["push", "ja", true, "Push auf main?"],
    ["push", "ja, aber lösch dabei nichts", true, PUSH], ["push", "jaa digga mach endlich", true, PUSH], ["push", "ja mach. bis morgen", true, PUSH], ["push", "bitte", true, PUSH], ["push", "ja", true, "Sollen die zwei Commits auf GitHub gepusht werden?"],
    ["database", "Ja, wende die Migration an.", true, MIGRATION], ["database", "ja", true, MIGRATION], ["live", "ja", true, "DEINE ENTSCHEIDUNG (empfohlen): Darf ich live schalten?"], ["merge", "ja", true, "Soll ich den Pull Request 170 nach `main` mergen?"],
    // Die Frage meint etwas anderes und nennt das Hochladen nur nebenbei.
    ["push", "ja", false, "Soll ich noch den Test bauen, bevor wir pushen?"], ["push", "ja", false, "Soll ich vor dem Push noch die Tests erweitern?"], ["push", "ja", false, "Soll ich prüfen, ob der Push durch ist?"],
    ["push", "ja", false, "Hast du den Push gesehen?"], ["push", "ja", false, "Soll ich den Push auf main vorbereiten?"], ["push", "ja", false, "Soll ich auf main pushen oder noch die Tests erweitern?"], ["push", "ja", false, "Soll ich auf den Testzweig pushen?"],
    ["release", "ja", false, "Soll ich alles außer Push und Release machen?"], ["push", "ja", true, "Soll ich alles außer der Doku auf main hochladen?"],
    ["push", "ja", false, "Möchtest du den Push selbst machen?"], ["live", "Ja, beides", false, "Geht ein Push auf `main` von selbst live?"], ["database", "ja", false, "Soll ich die Migration schreiben?"], ["database", "ja", false, "Soll ich das Release veröffentlichen?"],
    // Die Antwort ist kein Ja.
    ["push", "ja, aber erst morgen", false, PUSH], ["push", "Ja, aber zeig mir vorher die Seite.", false, PUSH], ["push", "ja auf den testzweig", false, PUSH], ["push", "ok ich schau erst mal selbst", false, PUSH], ["push", "ja?", false, PUSH],
    ["push", "ja, das kannst du dann morgen früh machen", false, PUSH], ["push", "ja, warte noch kurz", false, PUSH], ["push", "ja. aber erst morgen", false, PUSH], ["push", "weiter mit der karte 5", false, PUSH], ["push", "mach erst die tests", false, PUSH],
    ["push", "wie lange noch", false, PUSH], ["push", "Ja. Nee stopp, doch nicht.", false, PUSH], ["push", "warte", false, PUSH],
  ]);
});

test("zitierte Worte von Claude sind keine Worte der Person; ein Ja unter dem Zitat gilt der zitierten Frage", async (t) => {
  const p = project(t);
  const reply = (quote, text) => said(`<!-- reply 1 -->\n> ${quote}\n\n${text}`);
  for (const [entry, expected] of [
    [reply("Push auf main: Das mache ich als Nächstes.", "was soll das heissen"), false], [reply("Soll ich auf main pushen?", "ja"), true], [reply("Soll ich auf main pushen?", "nein"), false],
    [window("Wie geht es weiter?", "Auf main hochladen"), true], [window("Soll ich noch den Test bauen, bevor wir pushen?", "Ja"), false], [window("Soll ich auf main pushen?", "Ja, aber erst morgen"), false],
  ]) assert.equal((await p.ask(entry, CALLS.push)).free, expected, JSON.stringify(entry));
  assert.equal((await p.ask([tool("mcp__ccd_turn__wrap_up", { ask: "Soll ich auf main pushen?" }), claude("Fertig geprüft."), said("ja")], CALLS.push)).free, true);
});

test("hält die Sperre an, nennt sie die Frage, die fehlt; ein Ja auf genau diese Frage reicht", async (t) => {
  const p = project(t);
  for (const [name, call] of Object.entries(CALLS)) {
    const { free, why } = await p.ask(said("Schau dir das an."), call);
    assert.equal(free, false, name);
    const question = /„([^“]+(?:„[^“]*“[^“]*)?\?)“/u.exec(why)?.[1];
    assert.ok(question, `${name}: ${why}`);
    assert.equal((await p.ask([claude(question), said("ja")], call)).free, true, `${name}: ${question}`);
  }
});

test("jeder ausdrücklich genannte Zweig darf einzeln gelöscht werden, ein anderer nicht", async (t) => {
  const p = project(t);
  const both = said("Lösch die Zweige feature-a und feature-b.");
  assert.equal((await p.ask(both, bash("git push origin --delete feature-a && git push origin --delete feature-b"))).free, true);
  assert.equal((await p.ask(both, bash("git push origin --delete feature-a && git push origin --delete main"))).free, false);
  assert.equal((await p.ask(said("Lösch den Zweig."), bash("git push origin --delete feature-a && git push origin --delete feature-b"))).free, false, "ein Satz ohne Namen gilt einmal");
  assert.equal((await p.ask(said("Force-Push auf main bitte."), bash("git push --force origin main"))).free, true);
  assert.equal((await p.ask(said("Lösch den Zweig fix_a-1."), bash("git push origin --delete fix_a-1"))).free, true);
  assert.equal((await p.ask(said("Überschreib die Datei."), bash("git push --force origin main"))).free, false);
});
