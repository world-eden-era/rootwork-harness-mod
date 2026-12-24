// Gemeinsames der Konten-Tests: ein Harness mit ausgedachten Anmeldungen und ein Aufruf, der neben einem Ersatzserver laufen kann.
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { write } from "./helpers.mjs";

// Ausgedachte Werte: an ihnen wird geprüft, dass nie ein Wert in einer Ausgabe steht.
export const SECRETS = {
  gh: `gho_${"Kk4".repeat(12)}`,
  claude: `sk-ant-oat01-${"Zq9".repeat(12)}`,
  supabase: `sbp_${"a1".repeat(20)}`,
  vercel: `vcp_${"Vv7".repeat(12)}`,
};

/** Legt je Konto Anmeldungen an, wie die CLIs sie ablegen; `vercel` darf Angaben mitgeben, zum Beispiel den Ablauf. */
export function logins(harness, account, { gh = null, claude = false, supabase = false, vercel = false } = {}) {
  const at = (...parts) => path.join(harness, ".accounts", account, ...parts);
  if (gh) {
    write(at("gh", "hosts.yml"), `github.com:\n    git_protocol: https\n    user: ${gh}\n    oauth_token: ${SECRETS.gh}\n`);
    write(at("gh", "config.yml"), "version: \"1\"\n");
  }
  if (claude) write(at("claude", ".credentials.json"), { claudeAiOauth: { accessToken: SECRETS.claude, refreshToken: SECRETS.claude, expiresAt: 4102444800000 } });
  if (supabase) write(at("supabase", "token.env"), `SUPABASE_ACCESS_TOKEN=${SECRETS.supabase}\n`);
  if (vercel) write(at("vercel", "auth.json"), { token: SECRETS.vercel, ...vercel });
}

export const containsSecret = (text) => Object.values(SECRETS).some((secret) => String(text).includes(secret));

/** Der Befehl wie im Fenster, ohne den Testlauf anzuhalten (ein Ersatzserver im selben Prozess antwortet). */
export function cliAsync(h, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(h.plugin, "core", "cli.mjs"), ...args, "--json"], { cwd: h.harness, env: h.env });
    let stdout = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.on("close", (code) => resolve({ ...JSON.parse(stdout), ausgang: code, stdout }));
  });
}

/** Ein Ersatz für GitHub auf 127.0.0.1: Gerätecode, Token und Kontoname. `answers`: was GitHub auf die Fragen nach dem Token der Reihe nach antwortet, bevor es das Token gibt. */
export async function fakeGithub(t, { login = "probe-konto", interval = 5, answers = [], extra = {} } = {}) {
  const server = http.createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      const json = (status, value) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(value)); };
      if (request.url === "/login/device/code") return json(200, { device_code: "GERAET-9876", user_code: "ABCD-1234", verification_uri: `http://127.0.0.1:${server.address().port}/login/device`, expires_in: 900, interval });
      if (request.url === "/login/oauth/access_token" && answers.length) return json(200, { error: answers.shift() });
      if (request.url === "/login/oauth/access_token") return json(200, { access_token: SECRETS.gh, token_type: "bearer", scope: "repo,read:org,workflow,project,gist", ...extra });
      if (request.url === "/user") return json(200, { login, id: 4711 });
      return json(404, {});
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  // Scheitert ein Test, hält der Ersatzserver den Testlauf nicht fest.
  server.unref();
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}
