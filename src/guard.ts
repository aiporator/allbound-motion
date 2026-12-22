import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Source } from "./types.ts";

/* An export that shrank sharply since the last run is usually a partial one
   (a filter left on, a page limit, the wrong view), not churn. Read as it is,
   it would rank the wrong accounts, shrink an ad audience and teach the
   ontology from a fraction of the data. So data commands stop until the file
   is fixed or a person accepts the new size. The baseline is the row count
   per source from the last run that passed, in .allbound/sources.json. */

export const DROP = { rows: 10, share: 0.75 };

export interface Drop {
  source: string;
  path: string;
  before: number;
  now: number;
}

export function readCounts(stateDir: string): Record<string, number> | undefined {
  const f = join(stateDir, "sources.json");
  if (!existsSync(f)) return undefined;
  try { return (JSON.parse(readFileSync(f, "utf8")) as { rows?: Record<string, number> }).rows; }
  catch { return undefined; }
}

/** sources that lost more than DROP.rows rows and more than DROP.share of them */
export function findDrops(before: Record<string, number> | undefined, now: Record<string, number>, sources: Source[]): Drop[] {
  if (!before) return [];
  return sources.flatMap((s) => {
    const b = before[s.name], n = now[s.name];
    if (b === undefined || n === undefined) return [];
    return b - n > DROP.rows && n < b * (1 - DROP.share) ? [{ source: s.name, path: s.path, before: b, now: n }] : [];
  });
}

export function dropLine(d: Drop) {
  return `${d.path} has ${d.now} rows; the last run had ${d.before} (-${Math.round((1 - d.now / d.before) * 100)}%).`;
}

export function dropMessage(drops: Drop[]) {
  return [
    ...drops.map(dropLine),
    "That looks like a partial export, so nothing was read. Re-export the full file. If the drop is real, run the command again with --accept-drop.",
  ].join("\n");
}
