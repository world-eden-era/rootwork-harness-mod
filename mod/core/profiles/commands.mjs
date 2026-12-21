// Bereich `profil`: Zugangs-Profile zeigen und ändern. Welches Profil gilt, stellt `harness einstellung setzen profil` um.
import { gitconfigSchreiben } from "../accounts/git.mjs";
import { kontoSlug, kontenEinstellungen, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "../accounts/paths.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { updateOwn } from "../lib/settings.mjs";
import { profileFor, state } from "./index.mjs";

const text = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
const find = (ctx, id) => {
  const profile = ctx.settings.profile.find((entry) => entry.id === id);
  if (!profile) throw new HarnessError(`Ein Zugangs-Profil mit der Kennung „${id ?? ""}“ gibt es nicht.`, "PROFIL_UNBEKANNT");
  return profile;
};
const change = (ctx, apply) => updateOwn(ctx.harness, (own) => { own.profile = apply(own.profile ?? []); });

/** Die Kennung aus dem Namen: klein, ohne Umlaute und Leerzeichen, bei Gleichheit mit Zahl. */
function identifier(name, profiles) {
  const base = name.toLowerCase().replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss").replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "").slice(0, 30) || "profil";
  let id = base;
  for (let n = 2; profiles.some((entry) => entry.id === id); n += 1) id = `${base}-${n}`;
  return id;
}

function liste(ctx) {
  const all = state(ctx);
  const active = profileFor(ctx)?.id ?? null;
  const lines = all.profile.flatMap((profile) => [
    `${profile.id === active ? "* " : "  "}${profile.name} (${profile.id})`,
    ...Object.entries(profile.dienste).map(([service, value]) => `      ${service}: ${value.konto ?? "kein Konto"}, ${value.zustand === "angemeldet" ? "angemeldet" : value.zustand === "laeuftAb" ? "läuft ab" : "nicht angemeldet"}`),
  ]);
  return { ...done(all.profile.length ? `${all.profile.length} Zugangs-Profile.` : "Es gibt noch kein Zugangs-Profil.", { ...all, gilt: active }), text: lines.join("\n") };
}

function anlegen(ctx, args) {
  const name = text(args._.join(" "));
  if (!name) throw new HarnessError("Wie soll das Profil heißen? Zum Beispiel: harness profil anlegen Firma.", "AUFRUF");
  const id = identifier(name, ctx.settings.profile);
  change(ctx, (profiles) => [...profiles, { id, name, dienste: {} }]);
  return done(`Das Zugangs-Profil „${name}“ ist angelegt.`, { id, name });
}

function umbenennen(ctx, args) {
  const [id, ...rest] = args._;
  const name = text(rest.join(" "));
  find(ctx, id);
  if (!name) throw new HarnessError("Der neue Name fehlt.", "AUFRUF");
  change(ctx, (profiles) => profiles.map((entry) => (entry.id === id ? { ...entry, name } : entry)));
  return done(`Das Profil heißt jetzt „${name}“.`, { id, name });
}

function loeschen(ctx, args) {
  const profile = find(ctx, args._[0]);
  const { harness, projekte, sitzungen } = ctx.settings;
  const used = [
    ...(harness.profil === profile.id ? ["beim ganzen Harness"] : []),
    ...Object.entries(projekte).filter(([, value]) => value.profil === profile.id).map(([id]) => `im Projekt ${id}`),
    ...Object.entries(sitzungen).filter(([, value]) => value.profil === profile.id).map(([id]) => `in der Sitzung ${id}`),
  ];
  if (used.length) throw new HarnessError(`„${profile.name}“ ist noch gewählt: ${used.join(", ")}. Wähle dort zuerst ein anderes Profil.`, "PROFIL_GEWAEHLT");
  change(ctx, (profiles) => profiles.filter((entry) => entry.id !== profile.id));
  return done(`Das Zugangs-Profil „${profile.name}“ ist gelöscht. Die Anmeldungen bleiben.`, { id: profile.id });
}

/** Der Git-Name eines Kontos gehört zum GitHub-Konto: fehlt seine gitconfig, wird sie aus accounts.json erzeugt. */
function writeGitconfig(ctx, account) {
  const einstellungen = kontenEinstellungen(ctx.harness);
  const register = liesKontenRegister(kontenWurzel(ctx.harness, einstellungen));
  const identity = register.konten[account]?.git;
  if (identity?.name && identity?.email) gitconfigSchreiben(cliOrdner(kontenOrdner(ctx.harness, account, { einstellungen, register }), liesRegister().clis.git), identity);
}

function dienst(ctx, args) {
  const [id, service] = args._;
  const profile = find(ctx, id);
  const catalog = liesRegister({ wurzel: ctx.harness }).dienste.find((entry) => entry.id === service);
  if (!catalog) throw new HarnessError(`Den Dienst „${service ?? ""}“ kennt der Harness nicht.`, "DIENST_UNBEKANNT");
  if (args.entfernen) {
    change(ctx, (profiles) => profiles.map((entry) => (entry.id === id ? { ...entry, dienste: Object.fromEntries(Object.entries(entry.dienste ?? {}).filter(([key]) => key !== service)) } : entry)));
    return done(`${catalog.name} ist nicht mehr Teil von „${profile.name}“.`, { id, dienst: service });
  }
  if (catalog.grund) throw new HarnessError(catalog.grund, "NICHT_WAEHLBAR");
  const byAddress = catalog.anmelden === "adresse";
  if (byAddress && args.konto) throw new HarnessError(`Bei ${catalog.name} zählt die Adresse, nicht ein Konto: --adresse <Adresse>.`, "AUFRUF");
  if (!byAddress && args.adresse) throw new HarnessError(`Eine Adresse gibt es nur bei Rootwork; ${catalog.name} bekommt ein Konto: --konto <Name>.`, "AUFRUF");
  const address = text(args.adresse);
  if (address && !/^https?:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/u.test(address)) throw new HarnessError("Gib eine Web-Adresse ohne Anmeldedaten an, zum Beispiel https://firma.example.", "ADRESSE");
  const account = text(args.konto) ? kontoSlug(args.konto) : null;
  const value = byAddress ? (address ? { adresse: address } : {}) : account ? { konto: account } : {};
  change(ctx, (profiles) => profiles.map((entry) => {
    if (entry.id !== id) return entry;
    const before = entry.dienste?.[service];
    return { ...entry, dienste: { ...entry.dienste, [service]: Object.keys(value).length || !before ? (byAddress ? value : { konto: null, ...value }) : before } };
  }));
  if (service === "github" && account) writeGitconfig(ctx, account);
  return done(`„${profile.name}“: ${catalog.name}${value.konto ? ` mit dem Konto ${value.konto}` : value.adresse ? ` unter ${value.adresse}` : ""}. Laufende Sitzungen übernehmen das ab dem nächsten Start.`, { id, dienst: service, ...value });
}

export const commands = {
  liste: { hilfe: "", run: liste },
  anlegen: { hilfe: "<Name>", run: anlegen },
  umbenennen: { hilfe: "<Kennung> <Name>", run: umbenennen },
  loeschen: { hilfe: "<Kennung>", run: loeschen },
  dienst: { hilfe: "<Kennung> <dienst> [--konto Name | --adresse URL | --entfernen]", run: dienst },
};
