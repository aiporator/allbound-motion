#!/usr/bin/env node
/* Bundle the starter into the engine, so `allbound init --starter` can lay
   it out without GitHub or npm.
   1. the engine's skills go into the starter as project skills
      (../allbound-starter/.claude/skills), so Claude Code finds them there;
   2. ../allbound-starter is copied to ./starter. npm drops .gitignore from
      packages, so it travels as `gitignore` and init renames it back.
   Without ../allbound-starter only the skills are copied into ./starter. */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, copyFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "..", "allbound-starter");
const out = join(root, "starter");
/* the public repository has no ../allbound-starter: there starter/ is the source,
   and only the skills are copied into it */
if (!existsSync(join(src, "AGENTS.md"))) {
  const to = join(out, ".claude", "skills");
  rmSync(to, { recursive: true, force: true });
  cpSync(join(root, "skills"), to, { recursive: true });
  console.log("starter: skills copied");
  process.exit(0);
}

const skillsTo = join(src, ".claude", "skills");
rmSync(skillsTo, { recursive: true, force: true });
cpSync(join(root, "skills"), skillsTo, { recursive: true });

const SKIP = new Set(["node_modules", ".allbound", "report.html", "audience.csv", "package-lock.json", ".DS_Store"]);
rmSync(out, { recursive: true, force: true });
const files = [];
const copy = (from, to) => {
  for (const name of readdirSync(from)) {
    if (SKIP.has(name)) continue;
    const a = join(from, name);
    const rel = relative(src, a);
    /* raw exports never travel; the templates and the guide do */
    if (rel.startsWith("exports") && !rel.startsWith(join("exports", "templates")) && name !== "README.md" && name !== "exports") continue;
    const target = rel === ".gitignore" ? "gitignore" : name;
    if (statSync(a).isDirectory()) { copy(a, join(to, target)); continue; }
    mkdirSync(to, { recursive: true });
    copyFileSync(a, join(to, target));
    files.push(relative(out, join(to, target)));
  }
};
copy(src, out);
console.log(`starter: ${files.length} files -> ${relative(process.cwd(), out) || "."}`);
