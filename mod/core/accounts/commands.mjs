// Bereich `konto`: Stand, Anmeldung und ein Befehl unter einem Konto. Ein Konto je Befehl, nie Umschalten.
// Kein Befehl gibt einen Wert aus: nur Namen, Pfade und Kennungen.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { writeJson } from "../lib/files.mjs";
import { done, HarnessError } from "../lib/result.mjs";
import { forTerminal } from "../lib/root.mjs";
import { assignAccount } from "../profiles/assign.mjs";
import { profileFor } from "../profiles/index.mjs";
import { connectLogin, oldElsewhere, registerTaken } from "../system/connect.mjs";
import { registerAccount } from "../update/claude-accounts.mjs";
import { ablaufSatz, baldigerAblauf } from "./ablauf.mjs";
import { ausAltemHarness, NUR_NOCH_HIER, uebernommen } from "./alter-harness.mjs";
import { anmeldungen, anmeldungFuerProfil, aufErgebnisWarten, standSchreiben, standZeigen } from "./anmeldestand.mjs";
import { anmeldungStarten } from "./anmeldung.mjs";
import { audit, auditText } from "./audit.mjs";
import { bind } from "./bind.mjs";
import { jahresZugangAnlegen, verdecktFragen } from "./claude-jahreszugang.mjs";
import { kennungAus, kontenEinstellungen, kontoEintragSichern, kontoNennen, kontoSlug, lesJsonDatei, liesKontenRegister, schreibeKontenRegister } from "./einstellungen.mjs";
import { belegPruefen, kontoBindung, kontoUmgebung, ghOrdnerSichern, schalterFuerProgramm, standardBeimAnlegen, standardKonto, textAufloesen, variableEntfernen } from "./env.mjs";
import { googleKonten, googleKontenText } from "./google-konten.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "./paths.mjs";
import { pruefen } from "./pruefen.mjs";
import { cliEintrag, clisFuerProgramm, eigeneDatei, liesRegister, mischen } from "./register.mjs";
import { erwartetGhEintragen, herkunftEintragen, STANDARD_CLIS, uebernahmeText, uebernehmen } from "./uebernehmen.mjs";

const liste = (wert) => (typeof wert === "string" ? wert.split(",").map((teil) => teil.trim()).filter(Boolean) : []);
const text = (wert) => (typeof wert === "string" && wert.trim() !== "" ? wert.trim() : null);

/** Register, Einstellungen und Konten eines Harness auf einmal. */
function stand(ctx) {
  const einstellungen = kontenEinstellungen(ctx.harness);
  const kontenDir = kontenWurzel(ctx.harness, einstellungen);
  return { register: liesRegister({ wurzel: ctx.harness }), einstellungen, kontenDir, kontenRegister: liesKontenRegister(kontenDir) };
}
const standard = (ctx, s) => standardKonto(ctx.harness, s).slug;
/** Das mit --konto genannte Konto als Kennung, sonst undefined. */
const genannt = (s, args) => (text(args.konto) ? kontoNennen(s.kontenRegister, args.konto) : undefined);
const ordnerVon = (ctx, s, slug) => kontenOrdner(ctx.harness, slug, { einstellungen: s.einstellungen, register: s.kontenRegister });

/** Der Dienst zu einem Namen: die Kennung eines Dienstes oder eines seiner Programme (gh, claude, workspace-mcp). */
export function dienstUndCli(register, name) {
  const dienst = register.dienste.find((d) => d.id === name) ?? register.dienste.find((d) => d.clis.includes(name));
  if (!dienst) throw new HarnessError(`Den Dienst „${name}“ kennt der Harness nicht. Es gibt: ${register.dienste.map((d) => d.id).join(", ")}. Neu eintragen geht mit: harness konto dienst-eintragen.`, "DIENST_UNBEKANNT");
  return { dienst, cliId: dienst.id === name ? dienst.clis[0] : name };
}

/** Das mit --profil genannte Zugangs-Profil oder null. */
function profilVon(ctx, args) {
  if (!text(args.profil)) return null;
  const profil = ctx.settings.profile.find((p) => p.id === args.profil);
  if (!profil) throw new HarnessError("Dieses Zugangs-Profil gibt es nicht.", "PROFIL_UNBEKANNT");
  return profil;
}

/** Das Konto für einen Dienst: genannt, aus dem genannten oder geltenden Zugangs-Profil, sonst das Standardkonto. */
function kontoFuer(ctx, s, dienstId, args) {
  const profil = profilVon(ctx, args) ?? profileFor(ctx);
  const konto = profil?.dienste?.[dienstId]?.konto;
  return genannt(s, args) ?? (konto ? kontoSlug(konto) : standard(ctx, s));
}

// ---- status und check --------------------------------------------------------------------------------------------------------------

function status(ctx, args) {
  const s = stand(ctx);
  const wahl = standardKonto(ctx.harness, s);
  const slugs = new Set(Object.keys(s.kontenRegister.konten));
  if (text(args.konto)) slugs.add(genannt(s, args));
  if (!slugs.size) slugs.add(wahl.slug);
  const konten = {};
  const zeilen = [];
  for (const slug of [...slugs].sort()) {
    const dir = ordnerVon(ctx, s, slug);
    const bindung = kontoBindung(ctx.harness, slug, { fuer: "kind", ...s });
    const clis = Object.entries(s.register.clis).filter(([, cli]) => cli.standardAn || fs.existsSync(cliOrdner(dir, cli))).map(([id, cli]) => {
      const ordner = cliOrdner(dir, cli);
      const beleg = belegPruefen(cli.belegVon ?? id, cli.belegVon ? cliOrdner(dir, s.register.clis[cli.belegVon]) : ordner, { register: s.register });
      return { cli: id, ordner, vorhanden: fs.existsSync(ordner), angemeldet: beleg.angemeldet, gebunden: bindung.gebunden.includes(id) };
    });
    const name = s.kontenRegister.konten[slug]?.name;
    konten[slug] = { ...(name ? { name } : {}), ordner: dir, erwartet: s.kontenRegister.konten[slug]?.erwartet ?? {}, clis };
    zeilen.push(`Konto ${slug}${name ? ` (${name})` : ""}: ${dir}`, ...clis.map((c) => `  ${c.cli.padEnd(14)} ${c.angemeldet === true ? "angemeldet" : c.angemeldet === false ? "keine Anmeldung" : "ohne Nachweis"}${c.gebunden ? ", gebunden" : ""}`));
  }
  const laufend = anmeldungen(ctx.harness);
  const modus = s.kontenRegister.modus ?? s.einstellungen.modus;
  return {
    ...done(`Standardkonto ${wahl.slug} (${wahl.grund}), Modus ${wort(modus)}.`, { modus, standard: wahl.slug, kontenOrdner: s.kontenDir, konten, anmeldungen: laufend }),
    text: [...zeilen, ...laufend.map((a) => `Anmeldung ${a.dienst} (${a.konto}): ${a.stand === "wartet" ? `wartet, ${a.adresse}${a.code ? `, Code ${a.code}` : ""}` : a.satz}`)].join("\n"),
  };
}

function check(ctx, args) {
  const ergebnis = pruefen(ctx.harness, { konto: genannt(stand(ctx), args), strikt: Boolean(args.strikt), env: ctx.env, baseline: Boolean(args.baseline) });
  const zahl = (stufe) => ergebnis.befunde.filter((befund) => befund.stufe === stufe).length;
  return {
    ...done(`${zahl("fehler")} Fehler, ${zahl("warnung")} Warnungen, ${zahl("hinweis")} Hinweise${ergebnis.konto ? ` (Konto ${ergebnis.konto})` : ""}.`, ergebnis),
    text: ergebnis.befunde.map((b) => `${b.stufe.padEnd(8)} ${b.code.padEnd(16)} ${b.text}`).join("\n"),
    ausgang: ergebnis.ok ? 0 : 1,
  };
}

// ---- Anmelden ------------------------------------------------------------------------------------------------------------------------

/** Nur der Ersatzserver eines Tests darf eine andere Adresse sein: sonst ginge das neue Token an einen fremden Rechner. */
function eigeneAdresse(wert) {
  if (wert === undefined) return undefined;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/u.test(String(wert))) throw new HarnessError("Eine andere Adresse als die von GitHub ist nur auf diesem Rechner erlaubt.", "ADRESSE");
  return wert;
}

const amTerminal = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

/** Hält fest, wie eine Anmeldung ausgegangen ist, die ein Mensch am Terminal gemacht hat: `grund` ist der Satz des Fehlschlags, null heißt geklappt. */
function ergebnisFesthalten(ctx, dienst, konto, grund) {
  standSchreiben(ctx.harness, { dienst, konto, seit: new Date().toISOString(), stand: grund ? "fehler" : "fertig", satz: grund ?? "Angemeldet." });
}

async function claudeJahr(ctx, s, slug) {
  const umgebung = kontoUmgebung(ctx.harness, slug, { fuer: "kind", modus: "strikt", ...s, basis: ctx.env, sichern: false });
  const gefunden = programmFinden("claude", umgebung);
  if (!gefunden) throw new HarnessError("Das Programm claude ist nicht installiert.", "PROGRAMM_FEHLT");
  const claude = (argumente, optionen) => spawnSync(...aufruf(gefunden, argumente), { ...optionen, windowsHide: true, shell: gefunden.ueberShell });
  const ergebnis = await jahresZugangAnlegen({ claudeOrdner: cliOrdner(ordnerVon(ctx, s, slug), s.register.clis.claude), umgebung, claude, frage: verdecktFragen, terminal: amTerminal() });
  // Ohne Terminal hat niemand etwas versucht: Das ist kein Fehlschlag, den das Fenster zeigen müsste.
  if (ergebnis.ok || amTerminal()) ergebnisFesthalten(ctx, "claude", slug, ergebnis.grund);
  if (!ergebnis.ok) throw new HarnessError(ergebnis.grund, "JAHRESZUGANG");
  const offen = await registerAccount(ctx, slug);
  return done(["Der Claude-Jahres-Zugang ist abgelegt. Läufe ohne Bedienung benutzen ihn; harness konto check warnt vor dem Ablauf.", offen, (await connectLogin(ctx)).trim()].filter(Boolean).join(" "), { konto: slug });
}

async function login(ctx, args) {
  const name = args._[0] === "google" ? "google" : args._[0];
  if (!name) throw new HarnessError("Welcher Dienst? Zum Beispiel: harness konto login github.", "DIENST_FEHLT");
  const s = stand(ctx);
  const { dienst, cliId } = dienstUndCli(s.register, name);
  if (dienst.grund) throw new HarnessError(dienst.grund, "NICHT_WAEHLBAR");
  if (dienst.anmelden === "claude") return done(`Die Verbindung zu ${dienst.name} verwaltet Claude selbst: Melde dich in Claude in den Einstellungen bei den Verbindungen an.`, { dienst: dienst.id });
  if (dienst.anmelden === "adresse" && name === dienst.id) return done(`Für ${dienst.name} zählt die Adresse im Zugangs-Profil: harness profil dienst <Profil> ${dienst.id} --adresse <Adresse>.`, { dienst: dienst.id });
  const cli = cliEintrag(s.register, cliId);
  const profil = profilVon(ctx, args);
  const neues = text(args["neues-konto"]);
  if (neues && text(args.konto)) throw new HarnessError("Gib entweder --konto oder --neues-konto an.", "AUFRUF");
  const slug = neues ? kontoAnlegen(ctx, s, neues).slug : kontoFuer(ctx, s, dienst.id, args);
  const konto = ordnerVon(ctx, s, slug);
  const ordner = cliOrdner(konto, cli);
  if (args.jahr) {
    if (cliId !== "claude") throw new HarnessError("Den Jahres-Zugang gibt es nur für Claude.", "AUFRUF");
    return claudeJahr(ctx, s, slug);
  }
  // Wer das Konto selbst nennt, will genau dieses im Profil; sonst bleibt eine Wahl stehen, die dort schon getroffen ist.
  const ausdruecklich = Boolean(neues || text(args.konto));
  const art = cli.anmelden.art;
  if (art !== "geraetecode" && art !== "google") return amTerminalAnmelden(ctx, s, { dienst, cliId, cli, slug, konto, ordner, profil, ausdruecklich });
  const erwartet = liste(s.kontenRegister.konten?.[slug]?.erwartet?.[cliId]).filter((a) => a.includes("@"));
  const adresse = text(args["google-adresse"]) ?? (erwartet.length === 1 ? erwartet[0] : null);
  const auftrag = art === "geraetecode"
    ? { githubUrl: eigeneAdresse(args["github-url"]), apiUrl: eigeneAdresse(args["api-url"]), erwartetLogin: text(args["erwartet-login"]), ersetzen: Boolean(args.ersetzen) }
    : { google: cli.google, adresse, erlaubt: adresse ? [] : erwartet, teilrechte: Boolean(args.teilrechte) };
  const erster = await anmeldungStarten({ harness: ctx.harness, person: ctx.person, dienst: dienst.id, konto: slug, ordner, art, profil: profil?.id, profilErsetzen: ausdruecklich, ...auftrag });
  const angaben = standZeigen(erster);
  if (erster.stand === "fertig") return done(erster.satz, angaben);
  const weg = erster.code
    ? `Öffne ${erster.adresse} und gib den Code ${erster.code} ein.`
    : `${erster.lief ? "Der Browser ist schon offen." : "Der Browser öffnet sich."} Falls nicht, öffne ${erster.adresse} und wähle im Google-Fenster „Alle auswählen“.`;
  const uhr = new Date(erster.bis).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const danach = `Der Harness wartet bis ${uhr} Uhr; sobald du im Browser zugestimmt hast, gilt die Anmeldung für das Konto ${slug}${profil ? ` und im Profil „${profil.name}“` : ""}.`;
  const befehl = `harness konto warten ${dienst.id} --konto ${slug}`;
  return { ...done(`${dienst.name} ist noch nicht angemeldet. ${weg} ${danach}`, { ...angaben, warten: befehl }), text: `Auf das Ergebnis warten: ${befehl}` };
}

/** Ein Dienst, den ein Mensch selbst im Terminal anmeldet: Das Konto kommt gleich ins Profil, die Anmeldung zählt, sobald sie im Ordner liegt. */
async function amTerminalAnmelden(ctx, s, { dienst, cliId, cli, slug, konto, ordner, profil, ausdruecklich }) {
  const eingetragen = profil ? await assignAccount(ctx.harness, { profile: profil.id, service: dienst.id, account: slug, onlyEmpty: !ausdruecklich }) : null;
  const imProfil = eingetragen ? ` Im Profil „${eingetragen}“ steht das Konto schon.` : "";
  const angemeldet = belegPruefen(cliId, ordner, { register: s.register }).angemeldet === true;
  const ablauf = angemeldet ? baldigerAblauf(cliId, ordner, { register: s.register, einstellungen: s.einstellungen, kontoEintrag: s.kontenRegister.konten[slug] }) : null;
  if (ablauf?.jahr) {
    if (ctx.person && amTerminal()) return claudeJahr(ctx, s, slug);
    const zeile = forTerminal(`harness konto login claude --konto ${slug} --jahr`);
    return { ...done(`Der Jahres-Zugang von Claude im Konto ${slug} ${ablaufSatz(ablauf.tage)}. Erneuern geht nur in deinem eigenen Terminal, weil Claude dort den neuen Zugang zeigt. Gib dort ein:`, { dienst: dienst.id, konto: slug, stand: "terminal", zeilen: [zeile] }), text: zeile };
  }
  const zeilen = cli.anmelden.zeilen.map((zeile) => forTerminal(textAufloesen(zeile, { ordner, konto, slug, wurzel: ctx.harness })));
  if (!zeilen.length) return done(`Für ${dienst.name} gibt es nichts anzumelden.`, { dienst: dienst.id, konto: slug, zeilen });
  return { ...done(`${dienst.name} meldest du selbst im Terminal an (Konto ${slug}).${imProfil}`, { dienst: dienst.id, konto: slug, stand: "terminal", zeilen }), text: zeilen.join("\n") };
}

/** Wartet auf das Ergebnis der laufenden Anmeldung; gelungen ist der Befehl nur, wenn sie geklappt hat. */
async function warten(ctx, args) {
  const s = stand(ctx);
  if (!args._[0]) throw new HarnessError("Welcher Dienst? Zum Beispiel: harness konto warten github.", "DIENST_FEHLT");
  const { dienst } = dienstUndCli(s.register, args._[0]);
  const profil = profilVon(ctx, args);
  // Nach einer Anmeldung für ein Profil steht das Konto dort erst, wenn sie geklappt hat: Bis dahin sagt es die Anmeldung selbst.
  const fuerProfil = profil && !text(args.konto) ? anmeldungFuerProfil(ctx.harness, dienst.id, profil.id) : null;
  const slug = fuerProfil && (fuerProfil.stand === "wartet" || !profil.dienste?.[dienst.id]?.konto) ? fuerProfil.konto : kontoFuer(ctx, s, dienst.id, args);
  const ergebnis = await aufErgebnisWarten(ctx.harness, dienst.id, slug);
  if (!ergebnis) throw new HarnessError(`Für ${dienst.name} läuft im Konto ${slug} keine Anmeldung. Starte sie mit: harness konto login ${dienst.id} --konto ${slug}.`, "KEINE_ANMELDUNG");
  if (ergebnis.stand !== "fertig") throw new HarnessError(ergebnis.satz, "ANMELDUNG", ergebnis);
  return done(ergebnis.satz, ergebnis);
}

// ---- run -----------------------------------------------------------------------------------------------------------------------------

const STARTBAR = /\.(?:exe|cmd|bat|com)$/iu;

/** Findet ein Programm im PATH: { datei, ueberShell } (.cmd und .bat laufen unter Windows über cmd.exe) oder null. */
export function programmFinden(name, env, plattform = process.platform) {
  const schluessel = Object.keys(env).find((n) => n.toUpperCase() === "PATH") ?? "PATH";
  const ordner = String(env[schluessel] ?? "").split(plattform === "win32" ? ";" : ":").filter(Boolean);
  const kandidaten = path.isAbsolute(name) || /[\\/]/u.test(name) ? [name] : ordner.map((o) => path.join(o, name));
  for (const kandidat of kandidaten) {
    // npm legt neben vercel.cmd ein Skript `vercel` für Linux ab, das Windows nicht starten kann: ohne Endung zählt dort nicht.
    for (const endung of plattform === "win32" && !STARTBAR.test(kandidat) ? [".exe", ".cmd", ".bat", ".com"] : [""]) {
      const datei = kandidat + endung;
      try { if (fs.statSync(datei).isFile()) return { datei, ueberShell: plattform === "win32" && /\.(?:cmd|bat)$/iu.test(datei) }; } catch { /* der nächste */ }
    }
  }
  return null;
}

const cmdArgument = (wert) => (/[\s"&|<>^()!]/u.test(wert) || wert === "" ? `"${wert.replaceAll("\"", "\\\"")}"` : wert);
const aufruf = (gefunden, argumente) => (gefunden.ueberShell ? [cmdArgument(gefunden.datei), argumente.map(cmdArgument)] : [gefunden.datei, argumente]);

/** Befehle, die nie gestartet werden, weil sie den Windows-Tresor anfassen. Rückgabe ein Satz oder null. */
export function verbotenerBefehl(programm, argumente) {
  const name = path.basename(String(programm)).replace(/\.(?:exe|cmd|bat)$/iu, "").toLowerCase();
  if (name === "gh" && argumente[0] === "auth" && ["login", "logout", "switch", "refresh", "setup-git"].includes(argumente[1])) {
    return `gh auth ${argumente[1]} startet der Harness nie, weil es den Windows-Tresor anfasst. GitHub meldest du an mit: harness konto login github --konto <Name>.`;
  }
  if (name === "supabase" && argumente[0] === "login") return "supabase login startet der Harness nie, weil es in den Windows-Tresor schreibt. Den Weg zeigt: harness konto login supabase --konto <Name>.";
  return null;
}

async function run(ctx, args) {
  const befehl = args.rest;
  if (!befehl.length) throw new HarnessError("Der Befehl fehlt. Zum Beispiel: harness konto run --konto wee -- gh api user.", "AUFRUF");
  const verboten = verbotenerBefehl(befehl[0], befehl.slice(1));
  if (verboten) throw new HarnessError(verboten, "VERBOTEN");
  const s = stand(ctx);
  const clis = clisFuerProgramm(s.register, befehl[0]);
  const dienst = s.register.dienste.find((d) => d.clis.includes(clis[0]))?.id;
  const slug = kontoFuer(ctx, s, dienst, args);
  const kontoDir = ordnerVon(ctx, s, slug);
  if (!args["ohne-beleg"] && !args.anmelden) {
    const fehlen = clis.filter((id) => {
      const cli = s.register.clis[id];
      if (cli.bindung === "keine" || (id === "git" && s.kontenRegister.konten?.[slug]?.git?.name)) return false;
      return belegPruefen(cli.belegVon ?? id, cliOrdner(kontoDir, cli.belegVon ? s.register.clis[cli.belegVon] : cli), { register: s.register }).angemeldet === false;
    });
    if (fehlen.length) {
      throw new HarnessError(`Im Konto ${slug} fehlt die Anmeldung für ${fehlen.join(" und ")}, darum startet der Befehl nicht (sonst gälte still eine andere). Anmelden: harness konto login ${fehlen[0]} --konto ${slug}; legt der Befehl sie selbst an, gib --anmelden an.`, "NICHT_ANGEMELDET");
    }
  }
  // Den Claude-Jahres-Zugang bekommen nur Aufrufe ohne Bedienung: mit ihm gibt es keine Fernsteuerung und keine claude.ai-Verbindungen.
  const ohneBedienung = befehl.slice(1).some((a) => a === "-p" || a === "--print");
  const tokenFuer = clis.filter((id) => !s.register.clis[id].tokendatei?.nurOhneBedienung || ohneBedienung);
  const optionen = { fuer: "kind", modus: "strikt", ...s, basis: ctx.env, tokenFuer, sichern: false };
  const umgebung = kontoUmgebung(ctx.harness, slug, optionen);
  const bindung = kontoBindung(ctx.harness, slug, optionen);
  // Ein ausgeschaltetes Programm ist nicht gebunden; sein fremder Zugang aus der Umgebung gilt hier trotzdem nicht.
  for (const id of clis.filter((cli) => !bindung.gebunden.includes(cli))) for (const variable of s.register.clis[id].entfernen ?? []) if (!s.einstellungen.behalte.includes(variable)) variableEntfernen(umgebung, variable);
  if (bindung.gebunden.includes("gh")) ghOrdnerSichern(cliOrdner(kontoDir, s.register.clis.gh), { immer: true });
  const argumente = befehl.slice(1);
  for (const id of clis) {
    const schalter = schalterFuerProgramm(bindung, id);
    if (schalter.length && !argumente.includes(schalter[0])) argumente.push(...schalter);
  }
  const gefunden = programmFinden(befehl[0], umgebung);
  if (!gefunden) throw new HarnessError(`Das Programm ${befehl[0]} ist nicht installiert oder nicht im Suchpfad.`, "PROGRAMM_FEHLT");
  const lauf = spawnSync(...aufruf(gefunden, argumente), { env: umgebung, cwd: ctx.cwd, stdio: "inherit", windowsHide: true, shell: gefunden.ueberShell });
  if (lauf.error) throw new HarnessError(`${befehl[0]} ließ sich nicht starten (${lauf.error.code ?? lauf.error.message}).`, "PROGRAMM_FEHLT");
  let offen = "";
  if (args.anmelden && dienst) {
    const geklappt = lauf.status === 0;
    if (!geklappt) ergebnisFesthalten(ctx, dienst, slug, `Die Anmeldung mit ${path.parse(befehl[0]).name} wurde nicht abgeschlossen.`);
    else if (belegPruefen(clis[0], cliOrdner(kontoDir, s.register.clis[clis[0]]), { register: s.register }).angemeldet === true) {
      ergebnisFesthalten(ctx, dienst, slug, null);
      // Ein neues Claude-Konto braucht das Plugin, sonst liefen seine Sitzungen ohne den Harness.
      const plugin = clis[0] === "claude" ? await registerAccount(ctx, slug) : null;
      offen = [plugin, (await connectLogin(ctx)).trim()].filter(Boolean).join(" ");
    }
  }
  return { ok: true, satz: offen, ausgang: lauf.status ?? (lauf.signal ? 1 : 0) };
}

// ---- bind, env, Konten ---------------------------------------------------------------------------------------------------------------

// Die Codes bleiben in den Daten; gelesen werden Wörter.
const WORTE = Object.freeze({ unveraendert: "unverändert", uebersprungen: "übersprungen", uebergang: "Übergang" });
const wort = (code) => WORTE[code] ?? code;

function binden(ctx, args) {
  // `--mcp` trägt nur die Server ein; die Sitzungen bleiben bei ihrem Konto.
  const ergebnis = bind(ctx.harness, { konto: genannt(stand(ctx), args), alle: Boolean(args.alle), mcp: Boolean(args.mcp), umstellen: !args.mcp, strikt: Boolean(args.strikt), dryRun: Boolean(args["dry-run"]), env: ctx.env });
  const zeilen = [...ergebnis.aktionen.map((a) => `${wort(a.art).padEnd(13)} ${a.ziel}: ${a.text}`), ...ergebnis.probleme.map((p) => `Problem: ${p}`)].join("\n");
  if (!ergebnis.ok) throw new HarnessError(`Nicht gebunden: ${ergebnis.probleme.join("; ")}`, "BIND", ergebnis);
  const satz = ergebnis.gebunden !== ergebnis.konto
    ? `Die Server für das Konto ${ergebnis.konto} sind eingetragen; die Sitzungen bleiben beim Konto ${ergebnis.gebunden}.`
    : `Das Konto ${ergebnis.konto} ist gebunden${args["dry-run"] ? " (nur geplant)" : ""}.`;
  return { ...done(satz, ergebnis), text: zeilen };
}

function umgebungZeigen(ctx, args) {
  const shell = args.shell;
  const fuer = args.fuer ?? "kind";
  if (!["ps1", "sh", "json"].includes(shell) || !["kind", "settings"].includes(fuer)) throw new HarnessError("Gib --shell ps1, sh oder json an (und höchstens --fuer kind oder settings).", "AUFRUF");
  const s = stand(ctx);
  const slug = genannt(s, args) ?? standard(ctx, s);
  const bindung = kontoBindung(ctx.harness, slug, { fuer, ...s });
  const daten = { konto: slug, modus: bindung.modus, gesetzt: bindung.gesetzt, entfernt: bindung.entfernt };
  if (shell === "json") return done(JSON.stringify(daten), daten);
  const sh = (w) => `'${String(w).replaceAll("'", "'\\''")}'`;
  const ps = (w) => `'${String(w).replaceAll("'", "''")}'`;
  const zeilen = [
    ...Object.entries(bindung.gesetzt).map(([n, w]) => (shell === "ps1" ? `$env:${n} = ${ps(w)}` : `export ${n}=${sh(w)}`)),
    ...bindung.entfernt.map((n) => (shell === "ps1" ? `Remove-Item Env:${n} -ErrorAction SilentlyContinue` : `unset ${n}`)),
  ];
  return done(zeilen.join("\n"), daten);
}

const KONTO_ANGABEN = ["art", "git-name", "git-email", "erwartet", "benutzt", "standard", "modus"];

/**
 * Trägt ein Konto ein. Der Name darf normale Eingabe sein („Zweites GitHub“); daraus wird die Kennung. Ein Konto, in dem schon jemand angemeldet ist, wird nur mit
 * ausdrücklichen Angaben ergänzt, sonst landete eine zweite Anmeldung in einem fremden Konto. `aendern(eintrag, register)` ergänzt den Eintrag vor dem Schreiben.
 */
function kontoAnlegen(ctx, s, name, { ergaenzen = false, aendern = () => {} } = {}) {
  let slug;
  try { slug = kontoNennen(s.kontenRegister, name); } catch { slug = kennungAus(name, "konto"); }
  const dir = ordnerVon(ctx, s, slug);
  const benutzt = Object.entries(s.register.clis).some(([id, cli]) => id !== "git" && belegPruefen(id, cliOrdner(dir, cli), { register: s.register }).angemeldet === true);
  if (benutzt && !ergaenzen) throw new HarnessError(`Das Konto ${slug} gibt es schon, und dort ist schon jemand angemeldet. Nimm für ein weiteres Konto einen anderen Namen.`, "KONTO_VORHANDEN", { konto: slug });
  const neu = kontoEintragSichern(s.kontenRegister, slug, standardBeimAnlegen(ctx.harness, slug, s));
  const eintrag = neu.konten[slug];
  if (name !== slug) eintrag.name ??= name;
  aendern(eintrag, neu);
  schreibeKontenRegister(s.kontenDir, neu);
  return { slug, eintrag };
}

function anlegen(ctx, args) {
  const name = text(args._.join(" "));
  if (!name) throw new HarnessError("Wie soll das Konto heißen? Zum Beispiel: harness konto anlegen Firma.", "AUFRUF");
  const s = stand(ctx);
  const { slug, eintrag } = kontoAnlegen(ctx, s, name, { ergaenzen: KONTO_ANGABEN.some((angabe) => args[angabe]), aendern: (ziel, register) => angabenEintragen(s, args, ziel, register) });
  return done(`Das Konto ${slug} ist eingetragen.`, { konto: slug, eintrag });
}

function angabenEintragen(s, args, eintrag, neu) {
  if (text(args.art)) eintrag.art = text(args.art);
  if (text(args["git-name"]) || text(args["git-email"])) eintrag.git = { ...eintrag.git, ...(text(args["git-name"]) ? { name: text(args["git-name"]) } : {}), ...(text(args["git-email"]) ? { email: text(args["git-email"]) } : {}) };
  for (const paar of liste(args.erwartet)) {
    const [cli, ...name] = paar.split("=");
    if (!cli || !name.length) throw new HarnessError("--erwartet erwartet cli=Name, zum Beispiel gh=mein-konto.", "AUFRUF");
    cliEintrag(s.register, cli);
    eintrag.erwartet = { ...eintrag.erwartet, [cli]: name.join("=") };
  }
  if (text(args.benutzt)) { eintrag.benutzt = liste(args.benutzt); for (const id of eintrag.benutzt) cliEintrag(s.register, id); }
  if (args.standard) neu.standard = Object.keys(neu.konten).find((slug) => neu.konten[slug] === eintrag);
  if (text(args.modus)) neu.modus = text(args.modus);
}

/** Sucht zuerst im alten Harness: Dort steht an jeder Anmeldung, zu welchem Konto sie gehört. Was er nicht hat, kommt von den früheren Orten des Rechners; eine genannte Quelle gilt allein. */
async function uebernehmenBefehl(ctx, args) {
  const von = {};
  for (const eintrag of liste(args.von)) {
    const trenner = eintrag.indexOf("=");
    if (trenner < 1 || trenner === eintrag.length - 1) throw new HarnessError("--von erwartet cli=Ordner.", "AUFRUF");
    von[eintrag.slice(0, trenner)] = eintrag.slice(trenner + 1);
  }
  const s = stand(ctx);
  const clis = liste(args.clis);
  const dryRun = Boolean(args["dry-run"]);
  const wahl = standardKonto(ctx.harness, s);
  const alt = Object.keys(von).length || args["google-adresse"] || args["aus-tresor"] ? null : oldElsewhere(ctx.harness);
  const berichte = alt ? ausAltemHarness(ctx.harness, alt.ordner, { konto: genannt(s, args), clis, dryRun }) : [];
  const konto = genannt(s, args) ?? (wahl.vorgabe && berichte.length ? berichte[0].konto : wahl.slug);
  const eigener = berichte.find((bericht) => bericht.konto === konto);
  const gefunden = (eigener?.ergebnisse ?? []).filter((eintrag) => eintrag.status !== "offen").map((eintrag) => eintrag.cli);
  const rest = (clis.length ? clis : STANDARD_CLIS).filter((id) => !gefunden.includes(id));
  const frueher = rest.length ? vonFrueherenOrten(ctx, { konto, clis: rest, von, googleAdressen: liste(args["google-adresse"]), dryRun, ausTresor: Boolean(args["aus-tresor"]), env: ctx.env }) : null;

  const haupt = { ...(frueher ?? eigener), ergebnisse: [...(eigener?.ergebnisse ?? []), ...(frueher?.ergebnisse ?? [])], ok: (eigener?.ok ?? true) && (frueher?.ok ?? true) };
  const weitere = berichte.filter((bericht) => bericht !== eigener);
  const neu = [haupt, ...weitere].filter((bericht) => uebernommen(bericht).length);
  await registerTaken(ctx, neu);
  const satz = [uebernahmeText(haupt, weitere), berichte.some((bericht) => uebernommen(bericht).length) ? NUR_NOCH_HIER : null, neu.length ? (await connectLogin(ctx)).trim() : null];
  return { ...done(satz.filter(Boolean).join("\n"), { ...haupt, weitere }), ausgang: [haupt, ...weitere].every((bericht) => bericht.ok) ? 0 : 1 };
}

function vonFrueherenOrten(ctx, optionen) {
  const s = stand(ctx);
  // Vorher gefragt: Danach hätte auch das übernommene Konto eine Anmeldung.
  const bisher = standardBeimAnlegen(ctx.harness, optionen.konto, s);
  const ergebnis = uebernehmen(ctx.harness, optionen);
  if (ergebnis.dryRun) return ergebnis;
  const mitGh = erwartetGhEintragen(liesKontenRegister(s.kontenDir), ergebnis, bisher);
  const neu = herkunftEintragen(mitGh ?? liesKontenRegister(s.kontenDir), ergebnis) ?? mitGh;
  if (neu) schreibeKontenRegister(s.kontenDir, neu);
  return ergebnis;
}

async function googleKontenBefehl(ctx, args) {
  const ergebnis = await googleKonten(ctx.harness, { konto: genannt(stand(ctx), args) });
  return { ...done(googleKontenText(ergebnis), ergebnis), ausgang: ergebnis.ok ? 0 : 1 };
}

function auditBefehl(ctx) {
  const ergebnis = audit({ env: ctx.env, wurzel: ctx.harness });
  return done(auditText(ergebnis), ergebnis);
}

// ---- eigene Dienste ------------------------------------------------------------------------------------------------------------------

// Variablen, die ein eigener Dienst nie setzen darf: sie würden das Programm selbst oder andere Anmeldungen umbiegen.
const GESPERRT = /^(PATH|PATHEXT|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|SYSTEMROOT|COMSPEC|NODE_OPTIONS|NODE_PATH|PSMODULEPATH)$|^(CLAUDE|ANTHROPIC|GIT|GH|ROOTWORK|NPM_CONFIG)_/iu;

function dienstEintragen(ctx, args) {
  const id = String(args._[0] ?? "");
  const name = text(args.name);
  if (!/^[a-z][a-z0-9-]{0,30}$/u.test(id) || !name) throw new HarnessError("Gib eine Kennung aus Kleinbuchstaben und einen Namen an: harness konto dienst-eintragen <kennung> --name <Name>.", "AUFRUF");
  const basis = liesRegister({ wurzel: ctx.harness });
  if (basis.clis[id] || basis.dienste.some((d) => d.id === id)) throw new HarnessError(`Den Dienst „${id}“ gibt es schon.`, "DIENST_DOPPELT");
  const ordnerVariable = text(args["ordner-variable"]);
  const tokenVariable = text(args["token-variable"]);
  const beleg = text(args.beleg);
  if ([ordnerVariable, tokenVariable, args.claude].filter(Boolean).length !== 1) throw new HarnessError("Gib genau eines an: --ordner-variable NAME (mit --beleg Datei), --token-variable NAME oder --claude.", "AUFRUF");
  const variable = ordnerVariable ?? tokenVariable;
  if (variable) {
    const vergeben = Object.values(basis.clis).some((cli) => Object.hasOwn(cli.env ?? {}, variable) || cli.tokendatei?.variable === variable);
    if (!/^[A-Z][A-Z0-9_]*$/u.test(variable) || GESPERRT.test(variable) || vergeben) throw new HarnessError(`Die Variable ${variable} darf ein eigener Dienst nicht setzen.`, "VARIABLE_GESPERRT");
  }
  if (ordnerVariable && !beleg) throw new HarnessError("Nenne mit --beleg die Datei, an der man die Anmeldung im Ordner erkennt.", "AUFRUF");
  const programm = text(args.programm) ?? id;
  const anleitung = text(args.anleitung) ?? (tokenVariable
    ? `Lege das Token in {ordner}${path.sep}token.env als Zeile ${tokenVariable}=<Token> ab; schreibe es nicht in den Chat.`
    : `harness konto run --konto {slug} --anmelden -- ${programm} <Anmeldebefehl>`);
  const cli = args.claude ? null : {
    titel: name, unterordner: id, programme: [programm], standardAn: true, anmelden: { art: tokenVariable ? "datei" : "anleitung", zeilen: [anleitung] },
    ...(tokenVariable
      ? { bindung: "tokendatei", fuer: ["kind"], tokendatei: { datei: "token.env", variable: tokenVariable }, beleg: { art: "muster", datei: "token.env", muster: [`^\\s*${tokenVariable}\\s*=\\s*\\S`] }, entfernen: [tokenVariable] }
      : { bindung: "env", fuer: ["settings", "kind"], env: { [ordnerVariable]: "{ordner}" }, beleg: { art: "datei", dateien: [path.basename(beleg)] } }),
  };
  const datei = eigeneDatei(ctx.harness);
  const eigen = lesJsonDatei(datei).wert ?? { clis: {}, dienste: [] };
  const neu = { ...eigen, clis: { ...eigen.clis, ...(cli ? { [id]: cli } : {}) }, dienste: [...(eigen.dienste ?? []), { id, name, clis: cli ? [id] : [], anmelden: cli ? "anleitung" : "claude" }] };
  mischen(liesRegister(), neu, datei);
  writeJson(datei, neu);
  return done(`${name} ist eingetragen und kann jetzt in einem Zugangs-Profil gewählt werden.`, { dienst: id });
}

export const commands = {
  status: { hilfe: "[--konto Name]", run: status },
  check: { hilfe: "[--konto Name] [--strikt] [--baseline]", run: check },
  login: {
    hilfe: "<dienst> [--konto Name | --neues-konto Name] [--profil Kennung] [--jahr] [--ersetzen] [--erwartet-login Name] [--google-adresse Adresse] [--teilrechte] [--github-url Adresse] [--api-url Adresse]"
      + "  (--jahr: der Zugang für Läufe ohne Bedienung, nur Claude; die beiden letzten Adressen nur für Tests auf diesem Rechner)",
    run: login,
  },
  warten: { hilfe: "<dienst> [--konto Name | --profil Kennung]  (bis die laufende Anmeldung fertig ist; gelungen nur, wenn sie geklappt hat)", run: warten },
  run: { hilfe: "[--konto Name] [--anmelden] [--ohne-beleg] -- <Befehl …>", run },
  bind: { hilfe: "[--konto Name] [--alle] [--mcp] [--strikt] [--dry-run]", run: binden },
  uebernehmen: { hilfe: "[--konto Name] [--clis a,b] [--von cli=Ordner] [--google-adresse Adresse] [--aus-tresor] [--dry-run]", run: uebernehmenBefehl },
  anlegen: { hilfe: "<Name> [--art Art] [--git-name N --git-email E] [--erwartet gh=Name] [--benutzt a,b] [--standard] [--modus strikt]", run: anlegen },
  env: { hilfe: "--shell ps1|sh|json [--konto Name] [--fuer kind|settings]", run: umgebungZeigen },
  "google-konten": { hilfe: "[--konto Name]", run: googleKontenBefehl },
  audit: { hilfe: "", run: auditBefehl },
  "dienst-eintragen": { hilfe: "<kennung> --name Name (--ordner-variable V --beleg Datei | --token-variable V | --claude) [--programm P] [--anleitung Text]", run: dienstEintragen },
};
