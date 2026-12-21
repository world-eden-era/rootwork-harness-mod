#!/usr/bin/env node
// Richtet den Harness in einem Ordner ein: `node install.mjs [install|status|doctor|update|uninstall] --target <Harness> [--json]`. Alles Weitere steht in mod/core/update/install.mjs.
import { runCli } from "./mod/core/update/install.mjs";

await runCli(process.argv.slice(2));
