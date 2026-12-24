// Runs every tests/*.test.mjs, each in a process of its own, and fails if one does. The files are found, not listed: with the
// list `npm test` used to be, a test left off it passed by never running (computed-box.test.mjs, 2026-12-24).
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// A test that also runs another way: its file and the arguments.
const VARIANTS = [["window-attributes.test.mjs", "desktop"]];

const files = readdirSync(join(root, "tests")).filter((name) => name.endsWith(".test.mjs")).sort();
const runs = [...files.map((name) => [name]), ...VARIANTS];
const failed = runs.filter(([name, ...args]) => (
  spawnSync(process.execPath, [join(root, "tests", name), ...args], { cwd: root, stdio: "inherit" }).status !== 0));
for (const run of failed) console.error(`FAILED tests/${run.join(" ")}`);
console.log(`${runs.length - failed.length} of ${runs.length} test runs passed`);
process.exit(failed.length === 0 ? 0 : 1);
