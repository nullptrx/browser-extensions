// Runs every *.test.mts in this folder with Node (22.18 or later runs TypeScript directly) and stops at the first failure.
// The browser checks in ./browser need a built extension and Chrome for Testing, so they are run by hand (see README.md here).
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
for (const f of readdirSync(here).filter((f) => f.endsWith(".test.mts")).sort()) {
  process.stdout.write(`${f.padEnd(24)} `);
  const out = execFileSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--import", "./scripts/checks/hooks.mjs", join("scripts/checks", f)], { cwd: root, encoding: "utf8" });
  console.log(out.trim().split("\n").pop());
}
