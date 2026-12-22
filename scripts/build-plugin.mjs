#!/usr/bin/env node
/* Build plugin/, the plugin installed from this repository. It carries the
   compiled engine itself, so installing it fetches and launches nothing.
   Written by hand: plugin/README.md, .mcp.json, .claude-plugin/.
   Built here, never edited: plugin/dist, skills, package.json, LICENSE, NOTICE.
   Run `npm run build-plugin` after any change to src/ or skills/. */
import { chmodSync, copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "plugin");
const { version, license } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

for (const d of ["dist", "skills"]) rmSync(join(out, d), { recursive: true, force: true });
mkdirSync(join(out, "dist"), { recursive: true });
for (const f of readdirSync(join(root, "dist"))) if (f.endsWith(".js")) {
  copyFileSync(join(root, "dist", f), join(out, "dist", f));
  chmodSync(join(out, "dist", f), 0o644); // same mode on every machine
}
for (const f of ["LICENSE", "NOTICE"]) copyFileSync(join(root, f), join(out, f));
/* tells Node the files are ES modules, and the engine its version */
writeFileSync(join(out, "package.json"), JSON.stringify({ name: "allbound-motion", version, private: true, type: "module", license }, null, 2) + "\n");

/* the same skills, minus what only fits a project made from the starter */
const swap = (s, from, to, name) => {
  if (!from.test(s)) throw new Error(`${name}: ${from} not found; the skill changed, update build-plugin.mjs`);
  return s.replace(from, () => to);
};
const RUN = `## Running the commands

\`allbound <command>\` below always means:

\`\`\`bash
node "\${CLAUDE_PLUGIN_ROOT}/dist/cli.js" <command>
\`\`\`

Run it in the team's project folder. The plugin brings the engine with it: do not install or download anything, and never run \`npx allbound\`, a name on npm that is not ours.

## Requirements`;
for (const name of readdirSync(join(root, "skills"))) {
  let s = readFileSync(join(root, "skills", name, "SKILL.md"), "utf8");
  s = swap(s, /## Running the commands[^]*?## Requirements/, RUN, name);
  if (name === "allbound-setup")
    s = swap(s, /^1\. If there is no `allbound\.config\.json`:.*$/m, "1. If there is no `allbound.config.json`: `allbound init --site <their-domain>` adds the config, `exports/templates/` with the header row each file expects, empty files in `exports/` and the git rules that keep raw exports out of version control. It leaves existing files as they are.", name);
  mkdirSync(join(out, "skills", name), { recursive: true });
  writeFileSync(join(out, "skills", name, "SKILL.md"), s);
}

/* directory/ is written by hand: text only, no program. It shares version and license. */
for (const dir of [out, join(root, "directory")]) {
  const manifest = join(dir, ".claude-plugin", "plugin.json");
  writeFileSync(manifest, readFileSync(manifest, "utf8").replace(/"version": "[^"]*"/, `"version": "${version}"`));
}
copyFileSync(join(root, "LICENSE"), join(root, "directory", "LICENSE"));
console.log(`plugin ${version} -> plugin/, directory/`);
