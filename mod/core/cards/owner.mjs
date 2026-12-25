// Was der Mensch in seinen Sitzungen wirklich gesagt hat, aus den Protokollen: Ein Wortlaut an einer Karte zählt nur als sein Auftrag, wenn er dort steht.
import fs from "node:fs";
import { findTranscript, ownerEvents, WORDS } from "../guards/approval.mjs";
import { isFile } from "../lib/files.mjs";
import * as sessions from "../sessions/store.mjs";
import { isOrder } from "./order.mjs";

const known = new Map();
/** Die Äußerungen eines Protokolls, die neueste zuerst: seine Nachrichten und seine Antworten im Auswahlfenster. */
function spoken(file) {
  if (!file || !isFile(file)) return [];
  const { size } = fs.statSync(file);
  if (known.get(file)?.size !== size) {
    const texts = ownerEvents(fs.readFileSync(file, "utf8"), Infinity)
      .map((event) => (event.window ? event.questions.map((question) => [event.answers[question.question] ?? "", event.notes[question.question]?.notes ?? ""].flat().join(" ")).join("\n") : event.text));
    known.set(file, { size, texts });
  }
  return known.get(file).texts;
}
const own = (ctx) => (ctx.session ? spoken(sessions.read(ctx.harness, ctx.session)?.transcript ?? findTranscript(ctx, ctx.session)) : []);

/** So viele Zeichen braucht ein Wortlaut, damit er sich im Gespräch wiederfinden lässt. */
const LEAST = 6;
/** Wie viele der letzten Sätze des Menschen ein Hinweis nennt, und wie lang jeder höchstens ist. */
const SHOWN = 3;
const LONG = 160;
const flat = (text) => ` ${String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Ob der Mensch diesen Wortlaut geschrieben hat, in dieser Sitzung oder in einer anderen dieses Harness. „…“ und […] stehen für Ausgelassenes. */
export function saidByOwner(ctx, quote) {
  const parts = String(quote ?? "").split(/…|\.{3}|\[[^\]]*\]/u).map(flat).filter((part) => part.trim());
  if (parts.join("").replace(/ /gu, "").length < LEAST) return false;
  const holds = (texts) => { const all = flat(texts.join(" \n ")); return parts.every((part) => all.includes(part)); };
  if (holds(own(ctx))) return true;
  return sessions.remembered(ctx.harness).filter((record) => record.id !== ctx.session && record.transcript).sort((a, b) => (b.benutzt ?? 0) - (a.benutzt ?? 0)).slice(0, 20)
    .some((record) => holds(spoken(record.transcript)));
}

/** Ein Satz so, wie er in einen Befehl passt: in einer Zeile, ohne Zeichen, die eine Shell deutet, und ein langer mit „…“ gekürzt; `saidByOwner` findet ihn wieder. */
const quotable = (text) => {
  const line = text.replace(/["„“”`$\\\s]+/gu, " ").trim();
  const start = line.length > LONG ? new RegExp(`^.{1,${LONG}}(?=\\s)`, "u").exec(line)?.[0] : null;
  return start ? `${start} …` : line;
};
/** Wie ein Wortlaut an die Karte kommt, der zählt; genannt werden die letzten Sätze des Menschen aus dieser Sitzung, damit ihn niemand noch einmal fragen muss. */
export function howToQuote(ctx, nummer) {
  const recent = [...new Set(own(ctx).filter((text) => isOrder(text) && flat(text).replace(/ /gu, "").length >= LEAST).map(quotable))].slice(0, SHOWN);
  const command = `„harness karte ergaenzen ${nummer} --zitat "<Wortlaut>"“`;
  return recent.length ? `Trag den Satz, mit dem er sie beauftragt hat, mit ${command} nach. Zuletzt schrieb er hier: ${recent.map((text) => `„${text}“`).join(" | ")}. Passt keiner davon, frag ihn.` : `Trag seinen Wortlaut mit ${command} nach oder frag ihn.`;
}

const NO = new RegExp(`(?<!\\p{L})(?:${WORDS.nein.join("|")}|nichts|ohne|statt)(?!\\p{L})`, "iu");
const sentences = (text) => String(text).split(/[.!?;\n]+/u);

// „Ist Karte 5 schon fertig?“, „Zeig mir Karte 5“: Wer nach einer Karte fragt, gibt sie nicht frei. „Kannst du Karte 5 machen?“ ist eine Bitte.
const ASKS = /^\s*(?:(?:und|ok|okay|hey|also|sag mal|sag|ach|ja)[\s,]+)*(?:(?:ist|sind|war|was|wer|wen|worum|warum|wieso|weshalb|wie|wo|wohin|woran|wann|welche[nrs]?|gibt|hat|läuft|liegt|steht|wurde|geht)(?!\p{L})|(?:zeig|öffne|lies|erklär|beschreib|nenn)e?(?:\s+(?:mir|uns|mal|bitte|doch|kurz|die))*\s+(?:karte|issue|ticket|#)[^\p{L}]*$)/iu;
const REQUESTS = /(?<!\p{L})(?:bitte|kannst|könntest|könnt|könnten|können|magst|würdest|willst|wollen|machst|baust|fängst|beginnst|startest|nimmst|erledigst|sollst|sollten|sollen)(?!\p{L})|(?:,|(?<!\p{L})und)\s+(?:dann |danach )?(?:mach|bau|erledig|beginn|start|beheb|fang)\p{L}*/iu;
const onlyAsks = (sentence) => ASKS.test(sentence) && !REQUESTS.test(sentence.replace(/^\s*(?:zeig|öffne|lies|erklär|beschreib|nenn)e?(?:\s+(?:mir|uns|mal|bitte|doch|kurz))*/iu, ""));

const cardName = (nummer) => new RegExp(`(?:#|/issues/|(?<!\\p{L})(?:karte|issue|ticket)\\s*(?:nr\\.?|nummer)?\\s*#?)${Number(nummer)}(?!\\d)`, "iu");
const DROPS = /(?<!\p{L})(?:hat sich (?:\p{L}+ )?erledigt|überflüssig|hinfällig|unnötig|verwirf|verwerfen|streiche?n?|gestrichen|ohne ergebnis|brauch\p{L}* (?:(?:wir|ich|man|die|jetzt|doch) )*nicht(?: mehr)?(?=\s*$)|nicht (?:mehr )?(?:nötig|notwendig|gebraucht))(?!\p{L})/iu;
/** Ob der Mensch in dieser Sitzung diese Karte verworfen hat: mit einer Absage oder mit einem Auftrag, der sie nennt; eine Frage nach ihr genügt nicht. */
export function dropsCard(ctx, nummer) {
  const name = cardName(nummer);
  return own(ctx).some((text) => sentences(text).some((sentence) => name.test(sentence) && !onlyAsks(sentence) && (DROPS.test(sentence) || (!NO.test(sentence) && isOrder(sentence)))));
}

/** Ob der Mensch in dieser Sitzung diese Karte genannt hat, ohne Nein im selben Satz und nicht nur in einer Frage nach ihr. */
export function namesCard(ctx, nummer) {
  const name = cardName(nummer);
  return own(ctx).some((text) => sentences(text).some((sentence) => name.test(sentence) && !NO.test(sentence) && !onlyAsks(sentence) && isOrder(sentence)));
}

const STEMS = { direkt: "direkte?[nrms]?", einfach: "einfache?[nrms]?", erweitert: "erweiterte?[nrms]?", software: "software" };
const NAMED = Object.entries(STEMS).map(([weg, stem]) => [weg, new RegExp(`(?<!\\p{L})${stem}[\\s-]+(?:harness[\\s-]+)?(?:arbeits)?weg(?!\\p{L})|(?<!\\p{L})(?:arbeits)?weg\\s*(?:[:=]|ist|soll)?\\s*["„]?${stem}(?!\\p{L})`, "iu")]);

const DIRECT = /(?<!\p{L})direkt(?:e[nrms]?)?(?!\p{L})/iu;
const ABOUT = /(?<!\p{L})(?:karten?|issue|ticket|sitzung|session|modus|(?:arbeits)?weg)(?!\p{L})|#\d/iu;
/** Ob der Mensch in dieser Sitzung „Direkt“ gewählt hat: im Auswahlfenster, als kurze Antwort oder in einem Satz über Karte, Weg oder Sitzung; „mach das direkt“ allein ist keine Wahl. */
export const choseDirect = (ctx) => own(ctx).some((text) => sentences(text).some((sentence) => {
  const words = sentence.match(/\p{L}+/gu) ?? [];
  return DIRECT.test(sentence) && !NO.test(sentence) && !words.some((word) => word.toLowerCase() === "oder") && (words.length < 3 || ABOUT.test(sentence));
}));

/** Der Weg, den der Mensch in dieser Sitzung zuletzt gewählt hat, oder null. */
export function lastWay(ctx) {
  for (const text of own(ctx)) {
    const found = sentences(text).filter((sentence) => !NO.test(sentence)).flatMap((sentence) => NAMED.filter(([, pattern]) => pattern.test(sentence)).map(([weg]) => weg));
    if (found.length) return found.at(-1);
  }
  return null;
}
