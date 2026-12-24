// Was der Mensch in seinen Sitzungen wirklich gesagt hat, aus den Protokollen: Ein Wortlaut an einer Karte zählt nur als sein Auftrag, wenn er dort steht.
import fs from "node:fs";
import { findTranscript, ownerEvents, WORDS } from "../guards/approval.mjs";
import { isFile } from "../lib/files.mjs";
import * as sessions from "../sessions/store.mjs";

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

const flat = (text) => ` ${String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Ob der Mensch diesen Wortlaut geschrieben hat, in dieser Sitzung oder in einer anderen dieses Harness. „…“ und […] stehen für Ausgelassenes. */
export function saidByOwner(ctx, quote) {
  const parts = String(quote ?? "").split(/…|\.{3}|\[[^\]]*\]/u).map(flat).filter((part) => part.trim());
  if (parts.join("").replace(/ /gu, "").length < 6) return false;
  const holds = (texts) => { const all = flat(texts.join(" \n ")); return parts.every((part) => all.includes(part)); };
  if (holds(own(ctx))) return true;
  return sessions.remembered(ctx.harness).filter((record) => record.id !== ctx.session && record.transcript).sort((a, b) => (b.benutzt ?? 0) - (a.benutzt ?? 0)).slice(0, 20)
    .some((record) => holds(spoken(record.transcript)));
}

const NO = new RegExp(`(?<!\\p{L})(?:${WORDS.nein.join("|")}|nichts|ohne|statt)(?!\\p{L})`, "iu");
const sentences = (text) => String(text).split(/[.!?;\n]+/u);

/** Ob der Mensch in dieser Sitzung diese Karte genannt hat, ohne Nein im selben Satz. */
export function namesCard(ctx, nummer) {
  const name = new RegExp(`(?:#|/issues/|(?<!\\p{L})(?:karte|issue|ticket)\\s*(?:nr\\.?|nummer)?\\s*#?)${Number(nummer)}(?!\\d)`, "iu");
  return own(ctx).some((text) => sentences(text).some((sentence) => name.test(sentence) && !NO.test(sentence)));
}

const STEMS = { direkt: "direkte?[nrms]?", einfach: "einfache?[nrms]?", erweitert: "erweiterte?[nrms]?", software: "software" };
const NAMED = Object.entries(STEMS).map(([weg, stem]) => [weg, new RegExp(`(?<!\\p{L})${stem}[\\s-]+(?:harness[\\s-]+)?(?:arbeits)?weg(?!\\p{L})|(?<!\\p{L})(?:arbeits)?weg\\s*(?:[:=]|ist|soll)?\\s*["„]?${stem}(?!\\p{L})`, "iu")]);

/** Der Weg, den der Mensch in dieser Sitzung zuletzt gewählt hat, oder null. */
export function lastWay(ctx) {
  for (const text of own(ctx)) {
    const found = sentences(text).filter((sentence) => !NO.test(sentence)).flatMap((sentence) => NAMED.filter(([, pattern]) => pattern.test(sentence)).map(([weg]) => weg));
    if (found.length) return found.at(-1);
  }
  return null;
}
