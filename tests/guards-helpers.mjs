// Helfer der Sperren-Tests: ein nachgebautes Sitzungsprotokoll und der ctx, den der Hook den Modulen gibt.
import { readSettings } from "../mod/core/lib/settings.mjs";
import path from "node:path";
import { makeHarness, source, write } from "./helpers.mjs";

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`;

export const said = (text, kind = "human") => ({ type: "user", uuid: uuid(), origin: { kind }, message: { role: "user", content: text } });
export const queued = (text) => ({ type: "attachment", uuid: uuid(), attachment: { type: "queued_command", origin: { kind: "human" }, prompt: text } });
export const claude = (text) => ({ type: "assistant", uuid: uuid(), message: { role: "assistant", content: [{ type: "text", text }] } });
export const tool = (name, input, id = `call-${uuid()}`) => ({ type: "assistant", uuid: uuid(), message: { role: "assistant", content: [{ type: "tool_use", id, name, input }] } });
export const result = (content, id) => ({ type: "user", uuid: uuid(), message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content }] } });
/** Die Frage im Auswahlfenster und die Wahl darauf. */
export const window = (question, answer, { name = "AskUserQuestion", header = "Frage" } = {}) => {
  const id = `call-${uuid()}`;
  return [tool(name, { questions: [{ question, header }] }, id), { ...result("beantwortet", id), toolUseResult: { questions: [{ question, header }], answers: { [question]: answer } } }];
};

export const protocol = (file, ...entries) => write(file, `${entries.flat().map((entry) => JSON.stringify(entry)).join("\n")}\n`);

/** Ein Wegwerf-Harness, sein ctx und ein leeres Protokoll. */
export function setup(t, { settings = {} } = {}) {
  const made = makeHarness(t, { settings });
  const transcript = path.join(made.base, "s-1.jsonl");
  const ctx = { harness: made.harness, cwd: made.harness, env: made.env, settings: readSettings(made.harness), pluginRoot: source, session: "s-1" };
  protocol(transcript, said("Schau dir bitte den Stand an."));
  const call = (command, extra = {}) => ({ tool_name: "Bash", tool_input: { command }, transcript_path: transcript, ...extra });
  return { ...made, ctx, transcript, call, say: (...entries) => protocol(transcript, ...entries) };
}
