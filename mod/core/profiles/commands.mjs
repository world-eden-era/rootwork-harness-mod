// Bereich `profil`: Zugangs-Profile zeigen und ändern. Welches Profil gilt, stellt `harness einstellung setzen profil` um.
import { ablaufSatz } from "../accounts/ablauf.mjs";
import { kennungAus, kontoNennen, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { kontenWurzel } from "../accounts/paths.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { readOwn, updateOwn } from "../lib/settings.mjs";
import { all } from "../sessions/store.mjs";
import { accountsOf } from "../system/accounts.mjs";
import { assignAccount } from "./assign.mjs";
import { profileFor, state } from "./index.mjs";
import { harnessPurpose, nameProfiles, ZWECKE } from "./names.mjs";

const text = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
const nameFrom = (words) => text(words.join(" ").replace(/\s+/gu, " "));
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const find = (ctx, id) => {
  const profile = ctx.settings.profile.find((entry) => entry.id === id);
  if (!profile) throw new HarnessError(`Ein Zugangs-Profil mit der Kennung „${id ?? ""}“ gibt es nicht.`, "PROFIL_UNBEKANNT");
  return profile;
};
const change = (ctx, apply) => updateOwn(ctx.harness, (own) => { own.profile = apply(own.profile ?? []); });

/** Berichtigt die Namen, die der Harness vergeben hat (names.mjs). Lassen sich die Konten nicht lesen, bleibt alles, wie es ist. */
async function rename(ctx) {
  let accounts;
  try { accounts = accountsOf(ctx.harness); } catch { return; }
  const found = { konten: accounts.konten, main: accounts.konten.find((account) => account.slug === accounts.haupt) ?? null, purpose: harnessPurpose(ctx.harness) };
  await change(ctx, (profiles) => { const next = structuredClone(profiles); nameProfiles(next, found); return next; });
}

/** Die Kennung aus dem Namen: klein, ohne Umlaute und Leerzeichen, bei Gleichheit mit Zahl. */
function identifier(name, profiles) {
  const base = kennungAus(name, "profil", 30);
  let id = base;
  for (let n = 2; profiles.some((entry) => entry.id === id); n += 1) id = `${base}-${n}`;
  return id;
}

function liste(ctx) {
  const all = state(ctx);
  const active = profileFor(ctx)?.id ?? null;
  const lines = all.profile.flatMap((profile) => [
    `${profile.id === active ? "* " : "  "}${profile.name} (${profile.id})`,
    ...(profile.zweckOffen ? [`      Firma oder privat? harness profil zweck ${profile.id} <firma|privat>`] : []),
    ...Object.entries(profile.dienste).map(([service, value]) => `      ${service}: ${value.konto ?? "kein Konto"}${value.wem === undefined ? "" : value.wem ? `, gehört ${value.wem}` : ", wem es gehört, lässt sich nicht feststellen"}, ${value.zustand === "angemeldet" ? "angemeldet" : value.zustand === "laeuftAb" ? ablaufSatz(value.tage) : "nicht angemeldet"}${value.grund ? ` (letzte Anmeldung: ${value.grund})` : ""}`),
  ]);
  return { ...done(all.profile.length ? `${all.profile.length} Zugangs-Profile.` : "Es gibt noch kein Zugangs-Profil.", { ...all, gilt: active }), text: lines.join("\n") };
}

/** Ein Name, den noch kein Profil trägt: „Profil 3“ wird zu „Profil 4“, „Firma“ zu „Firma 2“. Das Fenster zählt nur die Profile; nach einem Löschen gäbe es seinen Namen schon. */
function freeName(wanted, profiles) {
  const [, stem, number] = /^(.*?)(?: (\d{1,6}))?$/u.exec(wanted);
  let name = wanted;
  for (let n = number ? Number(number) + 1 : 2; profiles.some((entry) => sameName(entry.name, name)); n += 1) name = `${stem} ${n}`;
  return name;
}

async function anlegen(ctx, args) {
  const wanted = nameFrom(args._);
  if (!wanted) throw new HarnessError("Wie soll das Profil heißen? Zum Beispiel: harness profil anlegen Firma.", "AUFRUF");
  let id; let name;
  // „Neues Profil N“ (Fenster) und der Name eines Kontos („Profil daraus anlegen“) sind keine eigenen Namen: Die darf der Harness berichtigen.
  let konten = [];
  try { konten = accountsOf(ctx.harness).konten.map((account) => account.slug); } catch { /* dann gilt der Name als selbst gewählt */ }
  const selbst = !/^Neues Profil \d{1,6}$/u.test(wanted) && !konten.includes(wanted);
  await change(ctx, (profiles) => {
    name = freeName(wanted, profiles);
    id = identifier(name, profiles);
    return [...profiles, { id, name, dienste: {}, ...(selbst ? { selbstBenannt: true } : {}) }];
  });
  return done(`Das Zugangs-Profil „${name}“ ist angelegt${name === wanted ? "" : `, weil es „${wanted}“ schon gibt`}.`, { id, name });
}

async function umbenennen(ctx, args) {
  const [id, ...rest] = args._;
  const name = nameFrom(rest);
  find(ctx, id);
  if (!name) throw new HarnessError("Der neue Name fehlt.", "AUFRUF");
  await change(ctx, (profiles) => {
    if (profiles.some((entry) => entry.id !== id && sameName(entry.name, name))) throw new HarnessError(`Ein Zugangs-Profil „${name}“ gibt es schon. Nimm einen anderen Namen.`, "PROFIL_NAME_DOPPELT");
    return profiles.map((entry) => (entry.id === id ? { ...entry, name, selbstBenannt: true, zweckOffen: undefined } : entry));
  });
  return done(`Das Profil heißt jetzt „${name}“.`, { id, name });
}

/** Läuft diese Sitzung noch? Wenn nicht, hält ihre alte Wahl nichts mehr fest. */
const running = (ctx, id) => id === ctx.session || all(ctx.harness).some((record) => record.id === id && !record.ende);

async function loeschen(ctx, args) {
  const profile = find(ctx, args._[0]);
  const { harness, projekte, sitzungen } = ctx.settings;
  const bySession = Object.entries(sitzungen).filter(([, value]) => value.profil === profile.id).map(([id]) => id);
  const used = [
    ...(harness.profil === profile.id ? ["auf der Ebene Profil für alles ohne eigene Wahl"] : []),
    ...Object.entries(projekte).filter(([, value]) => value.profil === profile.id).map(([id]) => `im Projekt ${id}`),
    ...bySession.filter((id) => running(ctx, id)).map((id) => `in der laufenden Sitzung ${id}`),
  ];
  if (used.length) throw new HarnessError(`„${profile.name}“ ist noch gewählt: ${used.join(", ")}. Wähle dort zuerst ein anderes Profil.`, "PROFIL_GEWAEHLT");
  await updateOwn(ctx.harness, (own) => {
    own.profile = (own.profile ?? []).filter((entry) => entry.id !== profile.id);
    for (const id of bySession) if (own.sitzungen?.[id]?.profil === profile.id) delete own.sitzungen[id].profil;
  });
  return done(`Das Zugangs-Profil „${profile.name}“ ist gelöscht. Die Anmeldungen bleiben.`, { id: profile.id });
}

async function dienst(ctx, args) {
  const [id, service] = args._;
  const profile = find(ctx, id);
  const catalog = liesRegister({ wurzel: ctx.harness }).dienste.find((entry) => entry.id === service);
  if (!catalog) throw new HarnessError(`Den Dienst „${service ?? ""}“ kennt der Harness nicht.`, "DIENST_UNBEKANNT");
  if (args.entfernen) {
    await change(ctx, (profiles) => profiles.map((entry) => (entry.id === id ? { ...entry, dienste: Object.fromEntries(Object.entries(entry.dienste ?? {}).filter(([key]) => key !== service)) } : entry)));
    return done(`${catalog.name} ist nicht mehr Teil von „${profile.name}“.`, { id, dienst: service });
  }
  if (catalog.grund) throw new HarnessError(catalog.grund, "NICHT_WAEHLBAR");
  const byAddress = catalog.anmelden === "adresse";
  if (byAddress && args.konto) throw new HarnessError(`Bei ${catalog.name} zählt die Adresse, nicht ein Konto: --adresse <Adresse>.`, "AUFRUF");
  if (!byAddress && args.adresse) throw new HarnessError(`Eine Adresse gibt es nur bei Rootwork; ${catalog.name} bekommt ein Konto: --konto <Name>.`, "AUFRUF");
  const address = text(args.adresse);
  if (address && !/^https?:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/u.test(address)) throw new HarnessError("Gib eine Web-Adresse ohne Anmeldedaten an, zum Beispiel https://firma.example.", "ADRESSE");
  const account = text(args.konto) ? kontoNennen(liesKontenRegister(kontenWurzel(ctx.harness)), args.konto) : null;
  const value = byAddress ? (address ? { adresse: address } : {}) : account ? { konto: account } : {};
  if (account) {
    await assignAccount(ctx.harness, { profile: id, service, account });
    await rename(ctx);
  } else {
    await change(ctx, (profiles) => profiles.map((entry) => {
      if (entry.id !== id) return entry;
      const before = entry.dienste?.[service];
      return { ...entry, dienste: { ...entry.dienste, [service]: address || !before ? (byAddress ? value : { konto: null }) : before } };
    }));
  }
  return done(`„${profile.name}“: ${catalog.name}${value.konto ? ` mit dem Konto ${value.konto}` : value.adresse ? ` unter ${value.adresse}` : ""}. Laufende Sitzungen übernehmen das ab dem nächsten Start.`, { id, dienst: service, ...value });
}

/** Die Antwort auf „Firma oder privat?“: Sie steht am Profil, und ein vom Harness vergebener Name folgt ihr. */
async function zweck(ctx, args) {
  const [id, given] = args._;
  find(ctx, id);
  const art = String(given ?? "").toLowerCase();
  if (!ZWECKE[art]) throw new HarnessError("Gib „firma“ oder „privat“ an: harness profil zweck <Kennung> <firma|privat>.", "AUFRUF");
  await change(ctx, (profiles) => profiles.map((entry) => (entry.id === id ? { ...entry, zweck: art, zweckOffen: undefined } : entry)));
  await rename(ctx);
  const name = readOwn(ctx.harness).profile.find((entry) => entry.id === id).name;
  return done(`Gemerkt: „${name}“ ist ${art === "firma" ? "für die Firma" : "privat"}.`, { id, zweck: art, name });
}

export const commands = {
  liste: { hilfe: "", run: liste },
  zeigen: { hilfe: "", run: liste },
  zweck: { hilfe: "<Kennung> <firma|privat>", run: zweck },
  anlegen: { hilfe: "<Name>", run: anlegen },
  umbenennen: { hilfe: "<Kennung> <Name>", run: umbenennen },
  loeschen: { hilfe: "<Kennung>", run: loeschen },
  dienst: { hilfe: "<Kennung> <dienst> [--konto Name | --adresse URL | --entfernen]", run: dienst },
};
