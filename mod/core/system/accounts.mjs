// Welche Konten dieser Harness hat und wo jedes angemeldet ist; Anschließen und Selbstprüfung benutzen dasselbe. Gelesen werden nur Belege und Kontonamen, nie ein Zugang.
import fs from "node:fs";
import { kontenEinstellungen, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { ghBenutzerLesen, standardKonto } from "../accounts/env.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "../accounts/paths.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { serviceState } from "../profiles/index.mjs";
import { ownCommand, point } from "./words.mjs";

const SLUG = /^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])?$/u;

/**
 * { konten: [{ slug, agent, dienste, abgelaufen, github, git }], haupt, dienste, kontenDir, kontenRegister, register, folder(slug) }. `agent`: das Konto ist für Agenten da (Art „agent“ oder Name „agent“);
 * `dienste`: wo es angemeldet ist; `abgelaufen`: davon je Dienst, dessen Anmeldung nicht mehr gilt, der Zusatz für „konto login“; `github`: sein Anmeldename dort; `git`: Name und E-Mail aus dem Konten-Register; `haupt`: das Konto, mit dem Sitzungen arbeiten sollen, oder null.
 * Wirft, wenn das Konten-Register beschädigt ist.
 */
export function accountsOf(harness, named = null) {
  const einstellungen = kontenEinstellungen(harness);
  const kontenDir = kontenWurzel(harness, einstellungen);
  const kontenRegister = liesKontenRegister(kontenDir);
  const register = liesRegister({ wurzel: harness });
  const folder = (slug) => kontenOrdner(harness, slug, { einstellungen, register: kontenRegister });
  const a = { einstellungen, kontenDir, kontenRegister, register, folder };
  const dienste = register.dienste.filter((service) => !service.grund && ["harness", "anleitung"].includes(service.anmelden));
  const slugs = new Set(Object.keys(kontenRegister.konten));
  try { for (const entry of fs.readdirSync(kontenDir, { withFileTypes: true })) if (entry.isDirectory() && SLUG.test(entry.name)) slugs.add(entry.name); } catch { /* noch kein Konten-Ordner */ }
  const konten = [...slugs].sort((x, y) => x.localeCompare(y, "en")).map((slug) => {
    const own = kontenRegister.konten[slug] ?? {};
    const states = dienste.map((service) => [service.id, serviceState(a, service, slug)]).filter(([, found]) => found.zustand !== "fehlt");
    const services = states.map(([id]) => id);
    const abgelaufen = Object.fromEntries(states.filter(([, found]) => found.tage < 0).map(([id, found]) => [id, found.jahr ? ["--jahr"] : []]));
    return { slug, agent: own.art === "agent" || slug === "agent", dienste: services, abgelaufen, github: services.includes("github") ? ghBenutzerLesen(cliOrdner(folder(slug), register.clis.gh)) : null, git: own.git ?? {} };
  });
  const open = (slug) => konten.find((account) => account.slug === slug && account.dienste.length);
  const human = (slug) => { const found = open(slug); return found && !found.agent ? found : undefined; };
  // Ein genanntes oder schon gebundenes Konto ist eine Wahl und bleibt; von selbst wird nie das Konto eines Agenten genommen.
  const main = open(named) ?? open(kontenRegister.bindung?.konto) ?? human(standardKonto(harness, a).slug) ?? konten.find((account) => human(account.slug));
  return { ...a, konten, dienste, haupt: main?.slug ?? null };
}

/** Je Dienst ein Punkt, für den das Zugangs-Profil ein Konto nennt, in dem niemand angemeldet oder die Anmeldung abgelaufen ist; `only` fragt nur nach diesem Konto. Selbstprüfung und „konto check“ sagen damit dasselbe. */
export function missingLogins(harness, accounts, profile, only = null) {
  const wanted = accounts.dienste.map((service) => ({ service, slug: profile?.dienste?.[service.id]?.konto })).filter(({ slug }) => slug && (!only || slug === only));
  return wanted.flatMap(({ service, slug }) => {
    const account = accounts.konten.find((entry) => entry.slug === slug);
    const extra = account?.abgelaufen[service.id];
    if (account?.dienste.includes(service.id) && !extra) return [];
    const what = extra ? `Die Anmeldung bei ${service.name} im Konto ${slug} ist abgelaufen. Das Zugangs-Profil „${profile.name}“ arbeitet mit ihr.` : `Das Zugangs-Profil „${profile.name}“ nennt für ${service.name} das Konto ${slug}; dort ist niemand angemeldet.`;
    return [point(`profil-${service.id}`, "fehler", what, ownCommand(harness, ["konto", "login", service.id, "--konto", slug, ...(extra ?? [])]))];
  });
}
