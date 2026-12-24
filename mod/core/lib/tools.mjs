// Werkzeuge, die dasselbe tun wie die Befehlszeile oder ein Dateiwerkzeug von Claude: das Terminal der App und der Desktop Commander. Die Sperren sehen sie als das, was sie tun;
// sonst liefe derselbe Befehl dort an allen vorbei.
const COMMANDER = "^mcp__desktop[_-]commander__";
const SAME = [
  [/^mcp__terminal__run_in_terminal$/iu, "PowerShell", ({ command }) => ({ command })],
  [new RegExp(`${COMMANDER}(?:start_process|execute_command)$`, "iu"), "PowerShell", ({ command }) => ({ command })],
  [new RegExp(`${COMMANDER}interact_with_process$`, "iu"), "PowerShell", ({ input }) => ({ command: input })],
  [new RegExp(`${COMMANDER}write_(?:file|pdf)$`, "iu"), "Write", ({ path, content }) => ({ file_path: path, content })],
  [new RegExp(`${COMMANDER}edit_block$`, "iu"), "Edit", (given) => given],
  [new RegExp(`${COMMANDER}move_file$`, "iu"), "PowerShell", ({ source, destination }) => ({ command: `Move-Item "${source}" "${destination}"` })],
  [new RegExp(`${COMMANDER}read_file$`, "iu"), "Read", ({ path }) => ({ file_path: path })],
  [new RegExp(`${COMMANDER}read_multiple_files$`, "iu"), "PowerShell", ({ paths = [] }) => ({ command: paths.map((file) => `Get-Content "${file}"`).join("; ") })],
];

/** Der Aufruf in der Form, die die Sperren kennen: { name, input, cwd }. `cwd` ist null, wenn das Werkzeug keinen eigenen Ordner nennt. */
export function knownTool(name, input) {
  const same = SAME.find(([pattern]) => pattern.test(name ?? ""));
  return same ? { name: same[1], input: same[2](input ?? {}), cwd: typeof input?.cwd === "string" ? input.cwd : null } : { name, input, cwd: null };
}
