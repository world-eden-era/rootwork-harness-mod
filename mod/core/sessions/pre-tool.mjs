// Vor einem Kartenbefehl eines Agenten. Der Befehl selbst sieht nur die Sitzung, nicht, welcher ihrer Agenten ihn gibt; das weiß nur der Hook (gemessen am 24.12.2026: `agent_id`).
// Darum setzt er es davor. Daran hängt, dass jeder Agent seine eigene Karte hat und keiner seine eigene Arbeit testet oder prüft. Selbst setzen darf es niemand (guards/settings.mjs).
const CARDS = /(?:^|[\s"'/\\&;|(])(?:harness(?:\.cmd)?|cli\.mjs)["']?\s+(?:--\S+\s+(?:[^-\s]\S*\s+)?)*(?:karte|sitzung)\b/iu;
const clean = (value) => String(value).replace(/[^\w:.@-]/gu, "");

export function handle(input, ctx) {
  const command = input.tool_input?.command;
  if (!ctx.agent || typeof command !== "string" || !CARDS.test(command) || /^\s*(?:using\s|param\s*\()/iu.test(command)) return null;
  const values = [["ROOTWORK_HARNESS_AGENT", clean(ctx.agent)], ...(ctx.agentType ? [["ROOTWORK_HARNESS_AGENT_TYP", clean(ctx.agentType)]] : [])];
  const before = values.map(([name, value]) => (input.tool_name === "PowerShell" ? `$env:${name} = '${value}'; ` : `export ${name}='${value}'; `)).join("");
  return { updatedInput: { ...input.tool_input, command: `${before}${command}` } };
}
