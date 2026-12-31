// Zugangs-Profile: eine benannte Liste, die je Dienst sagt, welches Konto gilt. Die Anmeldungen bleiben in den Konten-Ordnern, niemand meldet sich neu an.
// profile: [{ id, name, dienste: { github: { konto }, rootwork: { adresse } } }]; welches Profil gilt, steht als `profil` auf der Ebene Profil, am Projekt oder an der Sitzung.
import fs from "node:fs";
import path from "node:path";
import { baldigerAblauf } from "../accounts/ablauf.mjs";
import { anmeldungFuerProfil, grund, standLesen } from "../accounts/anmeldestand.mjs";
import { kontenEinstellungen, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { belegPruefen, ghBenutzerLesen, ghOrdnerSichern, kontoUmgebung, standardKonto, variableEntfernen, wertAufloesen } from "../accounts/env.mjs";
import { googleAdresseAus } from "../accounts/google-anmeldung.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "../accounts/paths.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { effective } from "../lib/settings.mjs";

const SLUG = /^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/u;

/** Das geltende Zugangs-Profil (Sitzung vor Projekt vor der Wahl auf der Ebene Profil) oder null. */
export function profileFor(ctx, target = { sitzung: ctx.session, projekt: ctx.project }) {
  const id = effective(ctx.settings, target, "profil").wert;
  return ctx.settings.profile.find((profile) => profile.id === id) ?? null;
}

function accounts(ctx) {
  const einstellungen = kontenEinstellungen(ctx.harness);
  const kontenDir = kontenWurzel(ctx.harness, einstellungen);
  const kontenRegister = liesKontenRegister(kontenDir);
  const register = liesRegister({ wurzel: ctx.harness });
  const folder = (slug) => kontenOrdner(ctx.harness, slug, { einstellungen, register: kontenRegister });
  return { einstellungen, kontenDir, kontenRegister, register, folder };
}

/**
 * Die Variablen der Konten, die ein Profil nennt: { set: { NAME: Pfad }, unset: [NAME] }. Nur Pfade, nie ein Token. `unset` sind die fremden Zugänge aus der Umgebung
 * (zum Beispiel GH_TOKEN): Sie schlügen das gewählte Konto.
 * `fuer` "settings" gilt für eine Sitzung: dort wird Claude nie auf ein anderes Konto gestellt. `fuer` "kind" gilt für Programme, die der Harness selbst startet.
 */
export function profileVariables(ctx, profile, fuer) {
  const set = {}; const unset = new Set();
  if (!profile) return { set, unset: [] };
  const { einstellungen, register, folder } = accounts(ctx);
  for (const [service, { konto } = {}] of Object.entries(profile.dienste ?? {})) {
    if (!konto) continue;
    const account = folder(konto);
    for (const id of register.dienste.find((d) => d.id === service)?.clis ?? []) {
      const cli = register.clis[id];
      // Ein fremder Zugang muss weg, auch wo der Harness dem Programm keinen Ordner nennt: Sonst gälte er still statt des Kontos im Profil.
      for (const name of [...(cli.entfernen ?? []), cli.tokendatei?.variable]) if (name && !einstellungen.behalte.includes(name)) unset.add(name);
      if (cli.bindung === "keine" || (cli.ziel ?? "settings") !== "settings" || !cli.fuer.includes(fuer)) continue;
      const folderOfCli = cliOrdner(account, cli);
      // Ohne Git-Identität im Konto bliebe Git ohne Namen und E-Mail: dann gilt für Git weiter das Standardkonto.
      if (id === "git" && belegPruefen(id, folderOfCli, { register }).angemeldet !== true) continue;
      if (id === "gh" && fuer === "kind") ghOrdnerSichern(folderOfCli);
      for (const [name, template] of Object.entries(cli.env ?? {})) set[name] = wertAufloesen(template, { ordner: folderOfCli, konto: account, slug: konto, wurzel: path.resolve(ctx.harness) });
    }
  }
  return { set, unset: [...unset] };
}

/** Die Umgebung für ein Programm, das der Harness startet: das Standardkonto, darüber die Konten des Profils. */
export function environment(ctx, profile = profileFor(ctx)) {
  const env = kontoUmgebung(ctx.harness, null, { basis: ctx.env });
  const { set, unset } = profileVariables(ctx, profile, "kind");
  for (const name of unset) variableEntfernen(env, name);
  for (const [name, value] of Object.entries(set)) { variableEntfernen(env, name); env[name] = value; }
  return env;
}

/** Die eigene Umgebung ohne die fremden Zugänge, die ein Konto des Profils schlügen: für Hilfsprogramme des Harness, die selbst keine Anmeldung brauchen. */
export function ownEnvironment(ctx, profile = profileFor(ctx)) {
  const env = { ...ctx.env };
  for (const name of profileVariables(ctx, profile, "kind").unset) variableEntfernen(env, name);
  return env;
}

/** Alle Konten: die eingetragenen und jeder Ordner im Konten-Ordner, das Standardkonto zuerst. */
function slugs(ctx, a) {
  const found = new Set(Object.keys(a.kontenRegister.konten));
  try { for (const entry of fs.readdirSync(a.kontenDir, { withFileTypes: true })) if (entry.isDirectory() && SLUG.test(entry.name)) found.add(entry.name); } catch { /* noch kein Konten-Ordner */ }
  const main = standardKonto(ctx.harness, a).slug;
  found.add(main);
  return { main, all: [...found].sort((x, y) => (x === main ? -1 : y === main ? 1 : x.localeCompare(y, "en"))) };
}

/** Die Programme, deren Nachweis eine Anmeldung ist. Git gehört nicht dazu: Name und E-Mail in der gitconfig melden niemanden bei GitHub an. */
const loginClis = (service) => service.clis.filter((id) => id !== "git");

/** Wer bei einem Dienst in diesem Konto angemeldet ist: { zustand, name, tage (nur bei laeuftAb; unter 0: abgelaufen), jahr (nur beim Jahres-Zugang von Claude) }. Geprüft wird nur, ob der Nachweis da ist. */
export function serviceState(a, service, slug) {
  if (service.anmelden === "claude") return { zustand: "fehlt" };
  const account = a.folder(slug);
  for (const id of loginClis(service)) {
    const cli = a.register.clis[id];
    const folderOfCli = cliOrdner(account, cli);
    if (cli.beleg.art === "keine" || belegPruefen(id, folderOfCli, { register: a.register }).angemeldet !== true) continue;
    let name = id === "gh" ? ghBenutzerLesen(folderOfCli) : null;
    if (cli.google) { try { name = fs.readdirSync(folderOfCli).filter((f) => /^[^@\\/]+@[^@\\/]+\.json$/u.test(f)).map(googleAdresseAus).sort().join(", ") || null; } catch { name = null; } }
    const ends = baldigerAblauf(id, folderOfCli, { register: a.register, einstellungen: a.einstellungen, kontoEintrag: a.kontenRegister.konten[slug] });
    return ends ? { zustand: "laeuftAb", name, tage: ends.tage, ...(ends.jahr ? { jahr: true } : {}) } : { zustand: "angemeldet", name };
  }
  return { zustand: "fehlt" };
}

const ADDRESS_OF_PERSON = /^[^\s@\\/]+@[^\s@\\/]+$/u;

/**
 * Wem die Anmeldung gehört, soweit es schon auf diesem Rechner steht, sonst null: bei GitHub der Anmeldename, bei Google die Adresse, bei Claude die Adresse aus .claude.json.
 * Gelesen wird nur dieser Name, nie ein Schlüssel oder Token, und nichts aus dem Netz.
 */
export function whoIs(a, service, slug) {
  const found = serviceState(a, service, slug);
  if (found.zustand === "fehlt" || found.name) return found.name ?? null;
  const folderOf = (id) => cliOrdner(a.folder(slug), a.register.clis[id]);
  try {
    if (service.id === "claude") {
      const email = JSON.parse(fs.readFileSync(path.join(folderOf("claude"), ".claude.json"), "utf8"))?.oauthAccount?.emailAddress;
      return typeof email === "string" && ADDRESS_OF_PERSON.test(email) ? email : null;
    }
    if (service.id === "google") return fs.readdirSync(path.join(folderOf("gcloud"), "legacy_credentials")).filter((name) => ADDRESS_OF_PERSON.test(name)).sort().join(", ") || null;
  } catch { /* nichts Lesbares: nicht feststellbar */ }
  return null;
}

/** Je Konto die Dienste, bei denen es angemeldet ist, als Text: [{ slug, dienste: ["GitHub (name)"] }]. `wem`: hinter jedem Dienst, wem die Anmeldung gehört (für das Fenster, nicht für Sitzungen). */
export function loggedIn(ctx, { wem = false } = {}) {
  const a = accounts(ctx);
  const checked = a.register.dienste.filter((service) => !service.grund && ["harness", "anleitung"].includes(service.anmelden));
  return slugs(ctx, a).all.map((slug) => ({
    slug,
    dienste: checked.map((service) => [service, serviceState(a, service, slug)]).filter(([, value]) => value.zustand !== "fehlt")
      .map(([service, value]) => { const name = wem ? whoIs(a, service, slug) ?? "Konto nicht feststellbar" : value.name; return name ? `${service.name} (${name})` : service.name; }),
  })).filter((entry) => entry.dienste.length);
}

/** Profile und Dienste in der Form, die das Fenster zeigt; nie ein Wert, nur Kontonamen, Kennungen und Zustände. */
export function state(ctx) {
  const a = accounts(ctx);
  const { main, all } = slugs(ctx, a);
  const serviceById = new Map(a.register.dienste.map((service) => [service.id, service]));
  // Warum die letzte Anmeldung gescheitert ist: die beim gewählten Konto oder, wenn das Profil noch keines nennt, die für dieses Profil gestartete.
  const reason = (service, konto, profile, zustand) => grund(konto ? standLesen(ctx.harness, service.id, konto) : anmeldungFuerProfil(ctx.harness, service.id, profile),
    konto ? loginClis(service).map((id) => [id, cliOrdner(a.folder(konto), a.register.clis[id])]) : [], a.register, { profil: profile, gesund: zustand === "angemeldet" });
  const entry = (id, value = {}, profile) => {
    const service = serviceById.get(id);
    if (service?.anmelden === "adresse") return { konto: value.adresse ?? null, zustand: value.adresse ? "angemeldet" : "fehlt", anmelden: "adresse", ...(value.adresse ? { wem: null } : {}) };
    const konto = value.konto ?? null;
    if (!service) return { konto, zustand: "fehlt", anmelden: null, grund: null };
    const { zustand, tage } = konto ? serviceState(a, service, konto) : { zustand: "fehlt" };
    return { konto, zustand, anmelden: service.anmelden, grund: reason(service, konto, profile, zustand), ...(tage === undefined ? {} : { tage }), ...(zustand === "fehlt" ? {} : { wem: whoIs(a, service, konto) }) };
  };
  const selectable = a.register.dienste.filter((service) => !service.grund);
  return {
    profile: ctx.settings.profile.map((profile) => ({ id: profile.id, name: profile.name, ...(profile.zweckOffen ? { zweckOffen: true } : {}), dienste: Object.fromEntries(Object.entries(profile.dienste ?? {}).map(([id, value]) => [id, entry(id, value, profile.id)])) })),
    zugaenge: selectable.map((service) => {
      const names = service.anmelden === "harness" ? Object.fromEntries(all.map((slug) => [slug, serviceState(a, service, slug).name]).filter(([, name]) => name)) : {};
      return { id: service.id, name: service.name, anmelden: service.anmelden, konten: ["adresse", "claude"].includes(service.anmelden) ? [] : all, namen: names };
    }),
    nichtWaehlbar: a.register.dienste.filter((service) => service.grund).map(({ id, name, grund }) => ({ id, name, grund })),
    standard: main,
  };
}
