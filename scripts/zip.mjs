// Packs an extension's dist folder into <extension>/release/<extension>-<version>.zip for uploading to the stores.
// Usage: node scripts/zip.mjs toolbelt|veer|couplet (the npm scripts *:zip build first).
// manifest.json is at the root of the zip, as the stores require.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const name = process.argv[2];
if (!["toolbelt", "veer", "couplet"].includes(name)) throw new Error("usage: node scripts/zip.mjs toolbelt|veer|couplet");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", name);
const dist = resolve(root, "dist");
const { version } = JSON.parse(fs.readFileSync(resolve(dist, "manifest.json"), "utf8"));
const out = resolve(root, "release", `${name}-${version}.zip`);
fs.mkdirSync(dirname(out), { recursive: true });
fs.rmSync(out, { force: true });
// -X leaves out macOS extra attributes; .DS_Store files are skipped.
execFileSync("zip", ["-qrX", out, ".", "-x", "*.DS_Store"], { cwd: dist });
console.log(`${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
