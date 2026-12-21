// Welche gespeicherten Google-Anmeldungen eines Kontos gehören zum selben Google-Konto, und woher kommen sie? Je Anmeldung wird bei Google mit einem
// frischen Zugriffstoken nach Adresse und Kennung gefragt. Ausgegeben werden nur Adressen, eine Gruppennummer und die Herkunft; die Datei wird nur gelesen.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { istObjekt, istText, kontenEinstellungen, kontoSlug, liesKontenRegister } from "./einstellungen.mjs";
import { standardKonto } from "./env.mjs";
import { GOOGLE_ENDPUNKTE, GOOGLE_TOKEN_STELLEN, gehoertZurAdresse, googleAdresseAus, googleTokenStelle } from "./google-anmeldung.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "./paths.mjs";
import { cliEintrag, liesRegister } from "./register.mjs";
import { UEBERNAHME } from "./uebernehmen.mjs";

/** Fehlerarten je Anmeldung (ohne Wert): netz (Google nicht erreichbar), abgelehnt (Google lehnt die Anmeldung ab, zum Beispiel abgelaufen), unvollstaendig (Datei ohne Erneuerung),
 * unlesbar (keine JSON-Datei), ohne_konto (Google nennt kein Konto). */
export const FEHLERARTEN = Object.freeze(["netz", "abgelehnt", "unvollstaendig", "unlesbar", "ohne_konto"]);

/** Die Token-Stellen von Google, an die eine Anmeldedatei ihr Erneuerungstoken schicken darf (eine Liste, in google-anmeldung.mjs). */
export { GOOGLE_TOKEN_STELLEN };

class KontoFrageFehler extends Error {
  constructor(art, code = null) { super(art); this.art = art; this.code = code; }
}

function istOrdner(ordner) {
  try { return fs.statSync(ordner).isDirectory(); } catch { return false; }
}

async function abfrage(fetcher, adresse, optionen, zeitlimitMs) {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), zeitlimitMs);
  let antwort;
  try { antwort = await fetcher(adresse, { ...optionen, signal: abbruch.signal }); } catch { throw new KontoFrageFehler("netz"); } finally { clearTimeout(uhr); }
  let daten = null;
  try { daten = await antwort.json(); } catch { daten = null; }
  // Von Googles Antwort wird nur die Fehlerkennung weitergegeben (zum Beispiel invalid_grant), nie die Beschreibung oder ein Wert.
  if (!antwort.ok || !istObjekt(daten)) throw new KontoFrageFehler("abgelehnt", istText(daten?.error) && /^[a-z_]{1,40}$/u.test(daten.error) ? daten.error : null);
  return daten;
}

/** Fragt Google nach dem Konto einer Anmeldedatei: { email, kennung }. Wirft KontoFrageFehler (nur die Art, nie ein Wert). */
async function kontoFragen(datei, fetcher, zeitlimitMs) {
  let wert;
  try { wert = JSON.parse(fs.readFileSync(datei, "utf8").replace(/^﻿/u, "")); } catch { throw new KontoFrageFehler("unlesbar"); }
  if (!istObjekt(wert) || !istText(wert.refresh_token) || !istText(wert.client_id) || !istText(wert.client_secret)) throw new KontoFrageFehler("unvollstaendig");
  // Das Erneuerungstoken und das Client-Secret gehen nur an die Token-Stelle von Google: eine andere Adresse in der Datei gilt nicht.
  const tokenUri = googleTokenStelle(wert.token_uri);
  const frisch = await abfrage(fetcher, tokenUri, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: wert.refresh_token, client_id: wert.client_id, client_secret: wert.client_secret }).toString(),
  }, zeitlimitMs);
  if (!istText(frisch.access_token)) throw new KontoFrageFehler("abgelehnt");
  const wer = await abfrage(fetcher, GOOGLE_ENDPUNKTE.userinfo, { headers: { authorization: `Bearer ${frisch.access_token}` } }, zeitlimitMs);
  const email = istText(wer.email) ? wer.email.trim() : "";
  if (!email.includes("@")) throw new KontoFrageFehler("ohne_konto");
  return { email, kennung: istText(wer.sub) ? wer.sub : email.toLowerCase() };
}

/** Die früheren Orte des Connectors auf diesem Rechner (aus UEBERNAHME, „~/“ im Benutzerordner), dazu die Projektordner des Harness unter .secrets (von dort übernimmt `uebernehmen --von`). */
function fruehereOrte(heimat, wurzel) {
  const orte = UEBERNAHME["workspace-mcp"].orte.map((ort) => (ort.startsWith("~/") ? path.join(heimat, ...ort.slice(2).split("/")) : ort));
  const secrets = path.join(wurzel, ".secrets");
  if (istOrdner(secrets)) {
    try { for (const name of fs.readdirSync(secrets).sort()) if (istOrdner(path.join(secrets, name))) orte.push(path.join(secrets, name)); } catch { /* nicht lesbar: nur die Orte im Benutzerordner */ }
  }
  return orte;
}

/** Die Herkunft einer Adresse: festgehalten im Register, sonst abgeleitet aus einem früheren Ort mit einer Anmeldung derselben Adresse, sonst null. */
function herkunftVon(adresse, festgehalten, orte) {
  const treffer = festgehalten.filter((eintrag) => String(eintrag?.adresse ?? "").toLowerCase() === adresse.toLowerCase()).pop();
  if (treffer) return { art: treffer.art, ort: treffer.ort ?? null, zeit: treffer.zeit ?? null };
  for (const ort of orte) {
    if (!istOrdner(ort)) continue;
    let namen = [];
    try { namen = fs.readdirSync(ort); } catch { continue; }
    if (namen.some((name) => gehoertZurAdresse(name, adresse))) return { art: "abgeleitet", ort, zeit: null };
  }
  return null;
}

/**
 * Die Google-Anmeldungen eines Kontos mit der Adresse, die Google heute nennt, der Gruppe je Google-Konto und der Herkunft.
 * `optionen`: { konto (Vorgabe: das Standardkonto), fetch, heimat, zeitlimitMs (je Abfrage, Vorgabe 15 s) }.
 * Rückgabe { konto, ordner, anmeldungen: [{ adresse, heute, gruppe, gleichWie: [Adresse], herkunft: { art, ort, zeit } | null, fehler: null | Fehlerart, googleFehler: null | Kennung von Google }], ok }.
 */
export async function googleKonten(wurzel, optionen = {}) {
  // accounts-erlaubt: lesen: sucht an früheren Orten dieses Rechners nur, ob dort eine Anmeldung derselben Adresse liegt (Herkunft „abgeleitet“); liest keinen Wert und schreibt dort nichts
  const { fetch: fetcher = globalThis.fetch, heimat = os.homedir(), zeitlimitMs = 15_000 } = optionen;
  const register = liesRegister();
  const einstellungen = kontenEinstellungen(wurzel);
  const kontenRegister = liesKontenRegister(kontenWurzel(wurzel, einstellungen));
  const slug = kontoSlug(optionen.konto ?? standardKonto(wurzel, { einstellungen, kontenRegister, register }).slug);
  const ordner = cliOrdner(kontenOrdner(wurzel, slug, { einstellungen, register: kontenRegister }), cliEintrag(register, "workspace-mcp"));
  const dateien = istOrdner(ordner) ? fs.readdirSync(ordner).filter((name) => /^[^@]+@.+\.json$/iu.test(name)).sort() : [];
  const festgehalten = Array.isArray(kontenRegister.konten?.[slug]?.herkunft?.["workspace-mcp"]) ? kontenRegister.konten[slug].herkunft["workspace-mcp"] : [];
  const orte = fruehereOrte(heimat, wurzel);
  const roh = [];
  for (const name of dateien) {
    const adresse = googleAdresseAus(name);
    const eintrag = { adresse, heute: null, gruppe: null, gleichWie: [], herkunft: herkunftVon(adresse, festgehalten, orte), fehler: null, googleFehler: null };
    let kennung = null;
    try {
      const konto = await kontoFragen(path.join(ordner, name), fetcher, zeitlimitMs);
      eintrag.heute = konto.email;
      kennung = konto.kennung;
    } catch (fehler) {
      eintrag.fehler = fehler instanceof KontoFrageFehler ? fehler.art : "netz";
      eintrag.googleFehler = fehler instanceof KontoFrageFehler ? fehler.code : null;
    }
    roh.push({ eintrag, kennung });
  }
  const gruppen = new Map();
  for (const { eintrag, kennung } of roh) {
    if (kennung === null) continue;
    if (!gruppen.has(kennung)) gruppen.set(kennung, gruppen.size + 1);
    eintrag.gruppe = gruppen.get(kennung);
  }
  const anmeldungen = roh.map(({ eintrag }) => eintrag);
  for (const eintrag of anmeldungen) {
    if (eintrag.gruppe !== null) eintrag.gleichWie = anmeldungen.filter((andere) => andere !== eintrag && andere.gruppe === eintrag.gruppe).map((andere) => andere.adresse);
  }
  return { konto: slug, ordner, anmeldungen, ok: anmeldungen.every((eintrag) => eintrag.fehler === null) };
}

const FEHLERTEXT = Object.freeze({
  netz: "Google nicht erreichbar",
  abgelehnt: "Google lehnt die Anmeldung ab (abgelaufen oder zurückgezogen)",
  unvollstaendig: "die Datei kann sich nicht erneuern",
  unlesbar: "die Datei ist nicht lesbar",
  ohne_konto: "Google nennt kein Konto",
});

/** Der Bericht für Menschen: Adressen, Herkunft und gleiche Konten, nie ein Wert. */
export function googleKontenText(erg) {
  const zeilen = [`Google-Anmeldungen im Konto ${erg.konto} (${erg.ordner}):`];
  if (!erg.anmeldungen.length) zeilen.push("  keine");
  for (const eintrag of erg.anmeldungen) {
    const teile = [`  ${eintrag.adresse}`];
    if (eintrag.fehler) teile.push(`Google: ${FEHLERTEXT[eintrag.fehler] ?? eintrag.fehler}${eintrag.googleFehler ? `, Kennung ${eintrag.googleFehler}` : ""}`);
    else if (eintrag.heute && eintrag.heute.toLowerCase() !== eintrag.adresse.toLowerCase()) teile.push(`Google führt das Konto heute als ${eintrag.heute}`);
    if (eintrag.gleichWie.length) teile.push(`dasselbe Google-Konto wie ${eintrag.gleichWie.join(", ")}`);
    const h = eintrag.herkunft;
    if (!h) teile.push("Herkunft unbekannt");
    else if (h.art === "angemeldet") teile.push(`im Harness angemeldet${h.zeit ? ` (${h.zeit.slice(0, 10)})` : ""}`);
    else if (h.art === "abgeleitet") teile.push(`liegt auch in ${h.ort} (von dort übernommen, abgeleitet)`);
    else teile.push(`übernommen aus ${h.ort}${h.zeit ? ` (${h.zeit.slice(0, 10)})` : ""}`);
    zeilen.push(teile.join("; "));
  }
  return zeilen.join("\n");
}
