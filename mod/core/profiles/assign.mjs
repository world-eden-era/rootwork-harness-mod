// Ein Konto bei einem Dienst eines Zugangs-Profils eintragen: von Hand (`harness profil dienst`) oder nach einer Anmeldung, die für dieses Profil gestartet wurde.
import { kontenEinstellungen, liesKontenRegister } from "../accounts/einstellungen.mjs";
import { gitconfigSchreiben } from "../accounts/git.mjs";
import { cliOrdner, kontenOrdner, kontenWurzel } from "../accounts/paths.mjs";
import { liesRegister } from "../accounts/register.mjs";
import { updateOwn } from "../lib/settings.mjs";

/** Der Git-Name eines Kontos gehört zum GitHub-Konto: fehlt seine gitconfig, wird sie aus accounts.json erzeugt. */
export function writeGitconfig(harness, account) {
  const einstellungen = kontenEinstellungen(harness);
  const register = liesKontenRegister(kontenWurzel(harness, einstellungen));
  const identity = register.konten[account]?.git;
  if (identity?.name && identity?.email) gitconfigSchreiben(cliOrdner(kontenOrdner(harness, account, { einstellungen, register }), liesRegister().clis.git), identity);
}

/**
 * Trägt das Konto beim Dienst im Profil ein. `onlyEmpty` lässt eine Wahl stehen, die inzwischen jemand getroffen hat. Gibt den Namen des Profils zurück oder null,
 * wenn es das Profil nicht mehr gibt oder dort schon ein anderes Konto steht.
 */
export async function assignAccount(harness, { profile: id, service, account, onlyEmpty = false }) {
  let name = null;
  await updateOwn(harness, (own) => {
    own.profile = (own.profile ?? []).map((entry) => {
      const chosen = entry.dienste?.[service]?.konto;
      if (entry.id !== id || (onlyEmpty && chosen && chosen !== account)) return entry;
      name = entry.name;
      return { ...entry, dienste: { ...entry.dienste, [service]: { ...entry.dienste?.[service], konto: account } } };
    });
  });
  if (name && service === "github") writeGitconfig(harness, account);
  return name;
}
