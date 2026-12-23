import { createHash } from "node:crypto";
import { numbers, sentences, type Finding } from "./checks.ts";

/* The reviewer's answer, read strictly. An agent judges, sentence by
   sentence, whether a claim stands on a fact; that takes a model. What it
   may not do is wave a draft through: every sentence needs an answer, every
   "fact" has to be a real one, and a number has to be in the fact it names.
   An answer that fails this is refused, and the job stays open. */

export interface Fact { fact: string; source: string }
/** a sentence that says something, and the facts it stands on */
export interface Proof { says: string; facts: Fact[] }

/** the text, not the position: after a change in factory.json an old number would point at another fact */
export const factId = (f: Fact) => createHash("sha256").update(norm(f.fact)).digest("hex").slice(0, 6);
const norm = (s: string) => s.trim().replace(/\s+/g, " ");

/** what a reviewer goes through: every sentence with a letter or a digit in it, without list numbers */
export const claimsIn = (text: string) => sentences(text.replace(/^\s*\d{1,2}[.)]\s+/gm, "")).filter((s) => /[\p{L}\p{N}]/u.test(s));

export const REVIEW_ANSWER = [
  "One line per sentence, starting with its number, every sentence once:",
  "1 no claim",
  "2 fact <id>   (from the list of facts; several with commas)",
  "3 open: what is not proven or what a fact contradicts, and what would fix it",
  "One open claim makes the whole sentence open: name each. The sentences before it count as context.",
].join("\n");

export function readReview(answer: string, text: string, facts: Fact[]): { open: Finding[]; proof: Proof[] } {
  const said = claimsIn(text);
  const byId = new Map(facts.map((f) => [factId(f), f]));
  const open: Finding[] = [], proof: Proof[] = [], wrong: string[] = [];
  const seen = new Set<number>();
  for (const line of answer.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("```"))) {
    const m = /^(\d+)\s*[.:)–-]?\s+(.+)$/u.exec(line);
    const n = Number(m?.[1]), s = said[n - 1], v = m?.[2]?.trim() ?? "";
    if (!m || s === undefined) { wrong.push(`“${line.slice(0, 60)}” does not start with a sentence number from 1 to ${said.length}.`); continue; }
    if (seen.has(n)) { wrong.push(`${n} is answered twice.`); continue; }
    seen.add(n);
    const why = /^open\s*[:–-]\s*(.*)$/iu.exec(v);
    if (why) {
      if (why[1]!.length < 8) wrong.push(`${n} is open without a reason. Say what is not proven.`);
      else open.push({ rule: "claim", found: s, says: `“${s}” is not proven: ${why[1]}` });
      continue;
    }
    const ids = /^facts?\s+(.+)$/iu.exec(v)?.[1]!.split(/[\s,.;]+/).filter(Boolean);
    if (!ids && !/^no claim\.?$/iu.test(v)) { wrong.push(`${n}: answer “no claim”, “fact <id>” or “open: <reason>”.`); continue; }
    const unknown = (ids ?? []).filter((x) => !byId.has(x));
    if (unknown.length) { wrong.push(`${n}: there is no fact ${unknown.join(", ")}. The facts are ${[...byId].map(([id, f]) => `${id} (${f.fact})`).join("; ") || "empty"}.`); continue; }
    const on = [...new Set(ids ?? [])].map((x) => byId.get(x)!);
    const ok = new Set(on.flatMap((f) => numbers(f.fact).map((x) => x.key)));
    const stray = numbers(s).filter((x) => !ok.has(x.key)).map((x) => x.raw);
    if (stray.length) { wrong.push(`${n}: ${stray.join(", ")} is ${ids ? "not in the fact you named" : "a claim"}. Name the fact it comes from, or mark it open.`); continue; }
    if (on.length) proof.push({ says: s, facts: on });
  }
  const missing = said.map((_, i) => i + 1).filter((n) => !seen.has(n));
  if (missing.length) wrong.push(`No answer for ${missing.join(", ")}.`);
  if (wrong.length) throw new Error(`This review does not count yet. The job is still yours, hand it in again:\n${wrong.map((w) => `  - ${w}`).join("\n")}`);
  return { open, proof };
}

/** sentences whose fact has changed or is gone since the review */
export function outdated(proof: Proof[], facts: Fact[]): Finding[] {
  const now = new Set(facts.map(factId));
  return proof.flatMap((p) => {
    const gone = p.facts.find((f) => !now.has(factId(f)));
    return gone ? [{ rule: "claim" as const, found: p.says, says: `“${p.says}” stood on “${gone.fact}”, which is no longer in the facts.` }] : [];
  });
}
