// Die Frage am Anfang einer Sitzung (Owner 23.12.2026: „er fragt mich nicht was das für eine sitzung ist (neues projekt, bestehendes projekt, recherche, oder direkt“). Sie steht beim Start und bei
// der ersten Nachricht ganz da, danach nur noch ein Satz. Wann gefragt wird, sagt sessions/kind.mjs; nach dem Arbeitsweg wird nie gefragt.
import { KINDS } from "../lib/defaults.mjs";
import { projectOf } from "../lib/root.mjs";
import { asks, recentProjects } from "../sessions/kind.mjs";

const ABOUT = {
  neu: "Es gibt noch keinen Ordner dafür; er wird angelegt.",
  bestehend: "Arbeit an einem Projekt, das es schon gibt.",
  recherche: "Lesen und antworten, ohne etwas zu ändern.",
  direkt: "Eine Karte erledigen, die es schon gibt.",
};
const SHOWN = 4;

function which(ctx) {
  const all = recentProjects(ctx);
  if (!all.length) return "Es gibt hier noch kein Projekt.";
  const here = projectOf(ctx.harness, ctx.cwd);
  const names = all.slice(0, SHOWN).map((id) => (id === here ? `${id} (Empfehlung: der Ordner dieser Sitzung)` : id));
  return `Biete zuerst an: ${names.join(", ")}${all.length > SHOWN ? `; es gibt noch ${all.length - SHOWN} weitere` : ""}.`;
}

const full = (ctx) => [
  "Noch bevor du etwas anderes tust, frag den Menschen einmal mit AskUserQuestion, was für eine Sitzung das ist, mit genau diesen vier Möglichkeiten:",
  ...Object.entries(KINDS).map(([art, name]) => `- ${name}: ${ABOUT[art]}`),
  `Frag danach, um welches Projekt es geht; bei „${KINDS.neu}“ nach dem Namen, bei „${KINDS.direkt}“ auch nach der Karte. ${which(ctx)}`,
  `Speichere die Antwort mit „harness sitzung art <${Object.keys(KINDS).join("|")}> --projekt <Name>“, bei „${KINDS.direkt}“ zusätzlich mit „harness karte beginnen <Nummer>“. Nennt die erste Nachricht Art oder Projekt schon wörtlich, speichere das, ohne zu fragen; nur ein Projekt heißt „bestehend“. Nach dem Arbeitsweg fragst du nie.`,
].join("\n");
const SHORT = `Es fehlt noch die Antwort, was für eine Sitzung das ist (${Object.values(KINDS).join(", ")}): Ergibt sie sich jetzt, speichere sie mit „harness sitzung art <${Object.keys(KINDS).join("|")}> --projekt <Name>“.`;

/** Die Frage, solange sie offen ist; ganz, bis sie einmal mit einer Nachricht ankam. Sonst null. */
export const question = (ctx, record) => (asks(ctx, record, ctx.session) ? (record?.gefragt ? SHORT : full(ctx)) : null);
