// Die mitgelieferte Vorlage der Roadmap-Seite trägt keine echten Namen, Anschriften oder Mailtexte. Der Test nennt die ersetzten Werte nicht: Er vergleicht Prüfsummen.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BLOCK_ANFANG, BLOCK_ENDE } from "../mod/core/roadmap/page.mjs";

const vorlage = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mod", "core", "roadmap", "template.html"), "utf8");
const summe = (wort) => createHash("sha256").update(wort).digest("hex").slice(0, 16);

// Als Wort irgendwo in der Datei.
const WORTE = new Set(["cc9a3b9502e3c8b0", "83bd4c2091b691d4", "503819d02c9f6445", "2318776eed9ae62e", "324e4caff03569e7", "3e6958a7720967df", "03c1a56574610ba3", "77c5ed57fbb79d91", "a92e9142130d3b63", "3a1930de84915c40", "603d833df9fef155", "2f0134a6f05bc85d", "889bf0864f563834", "a872315103a8f618", "86e91695dfbdaaf7", "f0fed7e963cebc7c", "b1e7983b914a53d8", "7f26478e850211ab", "ab70e8a91550f6dd", "e43306c5ca7bcaf8"]);
// Nur als eigener Wert in Anführungszeichen; als Programmname dürfen diese Buchstaben vorkommen.
const WERTE = new Set(["030d756286e59f22", "ab70e8a91550f6dd", "6700869c8ff7480e", "1534cf2af76ecd84", "96f67a8600b06f3e", "eef039444ec32273", "e935ee7a957112d1"]);

test("Die ersetzten Namen, Orte und Adressen kommen nicht mehr vor", () => {
  const text = vorlage.replace(/base64,[A-Za-z0-9+/=]+/gu, "");
  const worte = new Set();
  for (const [wort] of text.matchAll(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu)) for (const teil of [wort, ...wort.split("-")]) worte.add(teil);
  const zitiert = new Set([...text.matchAll(/["'`]([\p{L}\p{N}_-]{2,20})["'`]/gu)].map((found) => found[1]));
  assert.ok(worte.size > 1000, "die Vorlage wurde nicht gelesen");
  assert.deepEqual([...worte].map(summe).filter((s) => WORTE.has(s)), []);
  assert.deepEqual([...zitiert].map(summe).filter((s) => WERTE.has(s)), []);
});

test("An den ersetzten Stellen stehen die ausgedachten Werte", () => {
  const a = vorlage.indexOf(BLOCK_ANFANG) + BLOCK_ANFANG.length;
  const daten = JSON.parse(vorlage.slice(a, vorlage.indexOf(BLOCK_ENDE, a)));
  assert.deepEqual(daten.PROJEKTE.map((projekt) => projekt.ID), ["garten"]);
  assert.deepEqual(daten.PROJEKTE[0].PERSONEN.map((person) => person.name), ["Mara Lindner", "Tom Berger"]);
  // Auch der fest eingebaute Stand im Programm ist das Beispiel.
  assert.ok(vorlage.includes('Vtn="Beispiel: Nachbarschaftsgarten anlegen"'));
  for (const ersatz of ["Tom Berger & Mara Lindner", "Musterweg", "Musterstadt", "Grüne Welle gUG", "beispiel-verein.example"]) assert.ok(vorlage.includes(ersatz), ersatz);
});
