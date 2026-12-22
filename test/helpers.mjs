import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export function exampleProject() {
  const dir = mkdtempSync(join(tmpdir(), "allbound-test-"));
  cpSync(new URL("../examples/b2b-saas/", import.meta.url), dir, { recursive: true, filter: (f) => !f.endsWith(".allbound") }); // state a local demo run left behind
  return join(dir, "allbound.config.json");
}
export const Q2_COST = { question: "Why did cost rise in Q2 by channel?", measure: "Cost.amount", by: ["channel"], where: [{ field: "date", gte: "2026-04-01" }, { field: "date", lt: "2026-07-01" }] };
