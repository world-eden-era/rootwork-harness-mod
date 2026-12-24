// Bereich `profil`: Zugangs-Profile zeigen und ändern. Welches Profil gilt, stellt `harness einstellung setzen profil` um.
import { ablaufSatz } from "../accounts/ablauf.mjs";
import { kennungAus, kontoNennen, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { kontenWurzel } from "../accounts/paths.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { updateOwn } from "../lib/settings.mjs";
import { read } from "../sessions/store.mjs";
import { assignAccount } from "./assign.mjs";
import { profileFor, state } from "./index.mjs";

const text = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
const nameFrom = (words) => text(words.join(" ").replace(/\s+/gu, " "));
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const find = (ctx, id) => {
  const profile = ctx.settings.profile.find((entry) => entry.id === id);
  if (!profile) throw new HarnessError(`Ein Zugangs-Profil mit der Kennung „${id ?? ""}“ gibt es nicht.`, "PROFIL_UNBEKANNT");
  return profile;
};
const change = (ctx, apply) => updateOwn(ctx.harness, (own) => { own.profile = apply(own.profile ?? []); });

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
    ...Object.entries(profile.dienste).map(([service, value]) => `      ${service}: ${value.konto ?? "kein Konto"}, ${value.zustand === "angemeldet" ? "angemeldet" : value.zustand === "laeuftAb" ? ablaufSatz(value.tage) : "nicht angemeldet"}${value.grund ? ` (letzte Anmeldung: ${value.grund})` : ""}`),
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
  await change(ctx, (profiles) => {
    name = freeName(wanted, profiles);
    id = identifier(name, profiles);
    return [...profiles, { id, name, dienste: {} }];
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
    return profiles.map((entry) => (entry.id === id ? { ...entry, name } : entry));
  });
  return done(`Das Profil heißt jetzt „${name}“.`, { id, name });
}

/** Läuft diese Sitzung noch? Beendet, ohne Merker oder lange still heißt nein: Dann hält ihre alte Wahl nichts mehr fest. */
function running(ctx, id) {
  const record = read(ctx.harness, id);
  return id === ctx.session || Boolean(record && !record.ende && record.benutzt > Date.now() - ctx.settings.live.stillMinuten * 60_000);
}

async function loeschen(ctx, args) {
  const profile = find(ctx, args._[0]);
  const { harness, projekte, sitzungen } = ctx.settings;
  const bySession = Object.entries(sitzungen).filter(([, value]) => value.profil === profile.id).map(([id]) => id);
  const used = [
    ...(harness.profil === profile.id ? ["beim ganzen Harness"] : []),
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
  if (account) await assignAccount(ctx.harness, { profile: id, service, account });
  else {
    await change(ctx, (profiles) => profiles.map((entry) => {
      if (entry.id !== id) return entry;
      const before = entry.dienste?.[service];
      return { ...entry, dienste: { ...entry.dienste, [service]: address || !before ? (byAddress ? value : { konto: null }) : before } };
    }));
  }
  return done(`„${profile.name}“: ${catalog.name}${value.konto ? ` mit dem Konto ${value.konto}` : value.adresse ? ` unter ${value.adresse}` : ""}. Laufende Sitzungen übernehmen das ab dem nächsten Start.`, { id, dienst: service, ...value });
}

export const commands = {
  liste: { hilfe: "", run: liste },
  anlegen: { hilfe: "<Name>", run: anlegen },
  umbenennen: { hilfe: "<Kennung> <Name>", run: umbenennen },
  loeschen: { hilfe: "<Kennung>", run: loeschen },
  dienst: { hilfe: "<Kennung> <dienst> [--konto Name | --adresse URL | --entfernen]", run: dienst },
};
