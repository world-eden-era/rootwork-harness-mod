#!/usr/bin/env node
// Ein gh, das nur auf diesem Rechner arbeitet: Stand in GH_STANDIN/state.json, Git in einem Bare-Repo, nichts geht ins Netz.
// Gebaut wird es mit build.mjs, eine Welt dazu mit world.mjs; siehe README.md.
import { main } from "./lib/main.mjs";

const { exit, stdout, stderr } = main(process.argv.slice(2));
if (stdout) process.stdout.write(stdout);
if (stderr) process.stderr.write(stderr);
process.exitCode = exit;
