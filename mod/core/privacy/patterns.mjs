// Die Muster des Harness für Schlüssel und Personendaten, an einer Stelle: die Zugangsdaten-Sperre, die Prüfung der Antwort eines Lese-Auftrags
// und alles, was Text nach außen gibt. Keine Funktion gibt je einen gefundenen Wert zurück, nur Arten oder Zeilennummern.
// Kopiert aus dem alten Harness: checks/credential-scan.mjs, .claude/zugangsdaten-guard.js, harness-core/ontologie/pruefen.mjs.

// ---- Schlüssel, zeilenweise (Schreiben in eine Datei) ----------------------------------------------------------------------------

const Q = "[\"']";
const KEY_RE = new RegExp([
  "sk-ant-[A-Za-z0-9_-]{20,}", "sk-proj-[A-Za-z0-9_-]{20,}", "sk-[A-Za-z0-9]{24,}", "AKIA[0-9A-Z]{16}", "ASIA[0-9A-Z]{16}", "gh[pousr]_[A-Za-z0-9]{30,}",
  "github_pat_[A-Za-z0-9_]{30,}", "xox[baprs]-[A-Za-z0-9-]{12,}", "AIza[A-Za-z0-9_-]{35}", "sbp_[a-f0-9]{40}", "r8_[A-Za-z0-9]{35,}", "hf_[A-Za-z0-9]{30,}",
  "-----BEGIN [A-Z ]*PRIVATE KEY-----",
  "(?:api[_-]?key|secret|token|password|passwd|bearer)[A-Za-z_]*" + Q + "?\\s*[:=]\\s*" + Q + "[A-Za-z0-9_/+=.-]{24,}" + Q,
].join("|"), "iu");
// Eine Zeile, die aus der Umgebung liest, ist das richtige Muster, kein Fund.
const SAFE_RE = /process\.env|import\.meta\.env|Deno\.env|os\.environ|getenv|ENV\[|System\.getenv|secrets\.|vars\.|\$\{?[A-Z][A-Z0-9_]*\}?|%[A-Z][A-Z0-9_]*%/u;
// Offensichtliche Platzhalter: Vorlagen und Dokumente sind absichtlich voll davon.
const FAKE_RE = /your[-_]|my[-_]key|xxxx|<[A-Za-z_]|\.\.\.|placeholder|example|sample|template|changeme|change[-_]me|dummy|fake|redacted|REPLACE|TODO|\*\*\*\*/iu;

/** Die Nummern der Zeilen, in denen wohl ein echter Schlüssel steht (höchstens fünf). */
export function keyHits(text) {
  const hits = [];
  const lines = String(text).split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/u);
  for (let index = 0; index < lines.length && hits.length < 5; index += 1) {
    if (KEY_RE.test(lines[index]) && !SAFE_RE.test(lines[index]) && !FAKE_RE.test(lines[index])) hits.push(index + 1);
  }
  return hits;
}

// ---- Schlüssel, nach Art (ganzer Text) -------------------------------------------------------------------------------------------

const PLACEHOLDER = /^(?:x{4,}|\*{4,}|your|example|placeholder|changeme|dummy|sample|redacted)/iu;
// Ein Wert sieht nach Geheimnis aus, wenn er Buchstaben und Ziffern mischt und kein offensichtlicher Platzhalter ist.
const looksSecret = (value) => /\d/u.test(value) && /[A-Za-z]/u.test(value) && !PLACEHOLDER.test(value);

function jwtRole(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return typeof payload?.role === "string" ? payload.role : null;
  } catch { return null; }
}

const SECRETS = [
  { regex: /client_secret["']?\s*[:=]\s*["']?([A-Za-z0-9_-]{16,})/giu, kind: "client_secret", accept: (m) => looksSecret(m[1]) },
  { regex: /refresh_token["']?\s*[:=]\s*["']?([A-Za-z0-9_\-./+=]{20,})/giu, kind: "refresh_token", accept: (m) => looksSecret(m[1]) && !/^[A-Za-z_]+(?:\.[A-Za-z_]+)+$/u.test(m[1]) },
  { regex: /\bBearer\s+([A-Za-z0-9._~+/-]{20,}=*)/gu, kind: "bearer", accept: (m) => looksSecret(m[1]) },
  // Kopfzeile und ein echter Rumpf; die Kopfzeile allein in einer Zeichenkette ist kein Schlüssel.
  { regex: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\\]{0,6}[A-Za-z0-9+/=\s\\]{40,}/gu, kind: "private-key" },
  // sk-: nicht mitten in einem Wort oder Pfad (Sprachdateien „sk-SK-…“, „task-…“).
  { regex: /(?<![\w./\\-])sk-(?![A-Z]{2}-)[A-Za-z0-9][A-Za-z0-9_-]{19,}/gu, kind: "sk-key", accept: (m) => looksSecret(m[0]) },
  { regex: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/gu, kind: "github-token" },
  { regex: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/gu, kind: "google-api-key" },
  { regex: /\bya29\.[0-9A-Za-z_-]{20,}/gu, kind: "google-access-token" },
  { regex: /service_role(?:_key)?["']?\s*[:=]\s*["']?([A-Za-z0-9._-]{20,})/giu, kind: "service_role", accept: (m) => looksSecret(m[1]) },
  // JWT: die Rolle im Inhalt entscheidet; anon-Schlüssel sind öffentlich gedacht und kein Fund.
  { regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/gu, kind: "jwt", classify: (m) => (jwtRole(m[0]) === "anon" ? null : jwtRole(m[0]) === "service_role" ? "service_role" : "jwt") },
  // Benutzer und Kennwort oder ein Token in einer Adresse.
  { regex: /\bhttps?:\/\/([^\s/:@"'<>]{1,200})(?::([^\s/@"'<>]{1,200}))?@[A-Za-z0-9.-]+/gu, kind: "url-credentials", accept: (m) => (m[2] ? m[2].length >= 8 && looksSecret(m[2]) : m[1].length >= 20 && looksSecret(m[1])) },
];

/** Die Arten der Schlüssel im Text. */
export function secretKinds(text) {
  const kinds = new Set();
  for (const pattern of SECRETS) {
    for (const match of String(text).matchAll(pattern.regex)) {
      const kind = pattern.classify ? pattern.classify(match) : !pattern.accept || pattern.accept(match) ? pattern.kind : null;
      if (kind) kinds.add(kind);
    }
  }
  return [...kinds];
}

// ---- Personendaten: IBAN, E-Mail-Adresse, Telefonnummer --------------------------------------------------------------------------

const RESERVED_DOMAINS = ["example.com", "example.org", "example.net"];
const RESERVED_ENDINGS = ["example", "invalid", "test", "localhost"];

function ibanSum(raw) {
  if (!/^[A-Za-z]{2}\d{2}[A-Za-z0-9]{11,30}$/u.test(raw)) return false;
  let rest = 0;
  for (const char of (raw.slice(4) + raw.slice(0, 4)).toUpperCase()) {
    for (const digit of char >= "A" && char <= "Z" ? String(char.charCodeAt(0) - 55) : char) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

// Eine IBAN beginnt mit zwei Buchstaben und zwei Ziffern, auch in Vierergruppen; erst die Prüfsumme Mod 97 macht aus dem Treffer eine IBAN.
function ibanSpans(input) {
  const spans = [];
  const start = /(?<![\p{L}\p{N}])[A-Za-z]{2}\d{2}/gu;
  let hit;
  while ((hit = start.exec(input)) !== null) {
    let position = hit.index;
    let collected = "";
    for (let group = 0; group < 12; group += 1) {
      const word = /^[A-Za-z0-9]+/u.exec(input.slice(position));
      if (!word) break;
      collected += word[0];
      position += word[0].length;
      if (collected.length > 34) break;
      if (collected.length >= 15 && ibanSum(collected)) {
        spans.push({ start: hit.index, end: position });
        start.lastIndex = position;
        break;
      }
      if (input[position] === " " || input[position] === "\u00a0") position += 1;
      else break;
    }
  }
  return spans;
}

// Adressen an den reservierten Testdomänen (RFC 2606 und 6761) sind keine echten Adressen.
function reserved(domain) {
  const name = domain.toLowerCase();
  return RESERVED_DOMAINS.some((d) => name === d || name.endsWith(`.${d}`)) || RESERVED_ENDINGS.some((e) => name.endsWith(`.${e}`));
}

const mailSpans = (input) => [...input.matchAll(/[\p{L}\p{N}._%+-]+@([\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+)/gu)]
  .map((hit) => ({ start: hit.index, end: hit.index + hit[0].length, reserved: reserved(hit[1]) }));

const mask = (input, spans) => spans.reduce((text, span) => text.slice(0, span.start) + " ".repeat(span.end - span.start) + text.slice(span.end), input);

// Telefonnummern international oder national mit mindestens 8 Ziffern; Daten (01.10.2026, 2026-10-17) werden vorher ausgeblendet.
const PHONES = [
  /(?<![\p{L}\p{N}_+])\+\d(?:[ .\/-]?\(?\d\)?){7,}(?![\p{L}\p{N}_])/gu,
  /(?<![\p{L}\p{N}_.+\/-])\(?0\d{1,4}\)?(?:[ .\/-]?\d){6,}(?![\p{L}\p{N}_])/gu,
];

function hasPhone(input) {
  const text = input.replace(/(?<![\p{L}\p{N}])\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})(?![\p{L}\p{N}])/gu, " ").replace(/(?<![\p{L}\p{N}])\d{4}-\d{2}-\d{2}(?![\p{L}\p{N}])/gu, " ");
  return PHONES.some((pattern) => [...text.matchAll(pattern)].some((hit) => (hit[0].match(/\d/gu) ?? []).length >= 8));
}

/** Die Arten der Personendaten im Text: „IBAN“, „E-Mail-Adresse“, „Telefonnummer“. */
export function personalData(text) {
  const raw = typeof text === "string" ? text : "";
  const ibans = ibanSpans(raw);
  const mails = mailSpans(raw);
  const kinds = [];
  if (ibans.length) kinds.push("IBAN");
  if (mails.some((mail) => !mail.reserved)) kinds.push("E-Mail-Adresse");
  if (hasPhone(mask(raw, [...ibans, ...mails]))) kinds.push("Telefonnummer");
  return kinds;
}
