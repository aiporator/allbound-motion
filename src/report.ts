import type { Audit, Insight } from "./audit.ts";
import { missingLabel } from "./audit.ts";

/* A one-file HTML report of the audit: the score, coverage per process,
   the story with its charts, the decision map, the dashboard blueprint
   and what to add next. No scripts, no external requests; it opens
   offline and prints cleanly. */

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fmt = (n: number) => n.toLocaleString("en");

function bars(i: Insight): string {
  const rows = i.chart ?? [];
  if (!rows.length) return "";
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  const h = 30, w = 560, lw = 150;
  const out = rows.map((r, k) => {
    const bw = Math.max(2, (Math.abs(r.value) / max) * (w - lw - 120));
    const y = k * h;
    const neg = r.value < 0;
    return `<g transform="translate(0 ${y})"><text x="0" y="19" class="l">${esc(r.label)}</text><rect x="${lw}" y="6" width="${bw.toFixed(1)}" height="16" rx="3" class="${neg ? "b n" : k === 0 ? "b a" : "b"}"/><text x="${(lw + bw + 8).toFixed(1)}" y="19" class="v">${r.value ? fmt(r.value) : "–"}${r.note ? ` <tspan class="m">${esc(r.note)}</tspan>` : ""}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 ${w} ${rows.length * h}" role="img" aria-label="${esc(i.unit ?? "")}">${out}</svg>`;
}

export function renderReport(a: Audit, { title = "Allbound audit" } = {}): string {
  const chip = (s: string) => `<span class="chip ${s}">${s}</span>`;
  const proc = a.processes.map((p) => `<div class="proc"><span>${esc(p.label)}</span><i><b style="width:${p.score}%"></b></i><em>${p.score}%</em><small>${p.ready} of ${p.total} decision${p.total === 1 ? "" : "s"} ready</small></div>`).join("");
  const story = a.insights.map((i, k) => `<article class="ins"><span class="n">0${k + 1}</span><h3>${esc(i.headline)}</h3><p>${esc(i.detail)}</p>${bars(i)}${i.unit ? `<small class="u">${esc(i.unit)}</small>` : ""}</article>`).join("");
  const map = a.decisions.map((d) => `<tr><td>${chip(d.status)}</td><td><b>${esc(d.decision)}</b><small>${esc(d.owner)} · ${d.cadence}</small></td><td>${esc(d.panel)}</td><td>${d.missing.length ? d.missing.map((m) => `<code>${esc(missingLabel(m))}</code>`).join(" ") : "<span class=ok>all data present</span>"}</td></tr>`).join("");
  const dash = a.decisions.map((d) => `<div class="panel ${d.status}"><span>${esc(d.chart)}</span><b>${esc(d.panel)}</b><small>${d.status === "ready" ? "can be built today" : d.status === "partial" ? "partly possible" : "blocked by missing data"}</small></div>`).join("");
  const next = a.next.map((u) => `<li><code>${esc(u.label)}</code><span>unlocks ${u.unlocks.length} decision${u.unlocks.length > 1 ? "s" : ""}: ${u.unlocks.map(esc).join(" · ")}</span></li>`).join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
:root{--ink:#0a0a0a;--paper:#f4f3ef;--red:#e60012;--green:#34e6a8;--mute:#6b6b6b;--line:#dedcd5}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 "Inter Tight",Inter,system-ui,-apple-system,sans-serif}
.w{max-width:1120px;margin:0 auto;padding:56px 28px 80px}
header{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;border-bottom:1.5px solid var(--ink);padding-bottom:22px}
h1{margin:0;font-size:56px;line-height:.92;letter-spacing:-.05em;font-weight:850;text-transform:uppercase}h1 em{font-family:Georgia,serif;font-weight:400;letter-spacing:-.02em}
.meta{text-align:right;font-size:12px;color:var(--mute)}.score{font-size:64px;font-weight:800;letter-spacing:-.05em;line-height:1}.score small{font-size:16px;color:var(--mute);font-weight:500}
h2{margin:56px 0 18px;font-size:13px;letter-spacing:.12em;text-transform:uppercase}
.procs{display:grid;gap:10px}.proc{display:grid;grid-template-columns:150px 1fr 48px 170px;gap:14px;align-items:center;font-size:14px}.proc i{height:8px;background:var(--line);border-radius:4px;overflow:hidden}.proc b{display:block;height:100%;background:var(--ink)}.proc em{font-style:normal;font-weight:700;text-align:right}.proc small{color:var(--mute)}
.story{display:grid;grid-template-columns:1fr 1fr;gap:16px}.ins{background:#fff;border:1px solid var(--line);border-radius:16px;padding:22px}.ins .n{font:12px ui-monospace,Menlo,monospace;color:var(--mute)}.ins h3{margin:8px 0 6px;font-size:19px;line-height:1.25;letter-spacing:-.02em}.ins p{margin:0 0 14px;color:#333;font-size:14px}.ins svg{width:100%;height:auto}.ins .u{color:var(--mute);font-size:11px;text-transform:uppercase;letter-spacing:.08em}
svg .l{font-size:12px;fill:#333}svg .v{font-size:12px;font-weight:700;fill:var(--ink)}svg .m{font-weight:400;fill:var(--mute)}svg .b{fill:#c9c6bd}svg .b.a{fill:var(--ink)}svg .b.n{fill:var(--red)}
table{width:100%;border-collapse:collapse;font-size:14px}td{padding:12px 10px;border-top:1px solid var(--line);vertical-align:top}td small{display:block;color:var(--mute);font-size:12px}code{display:inline-block;margin:0 4px 4px 0;padding:2px 7px;border-radius:6px;background:#fff;border:1px solid var(--line);font:12px ui-monospace,Menlo,monospace}.ok{color:#1b7a55}
.chip{display:inline-block;padding:3px 9px;border-radius:99px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}.chip.ready{background:var(--green);color:#063}.chip.partial{background:#ffe7a8;color:#6b4a00}.chip.blocked{background:var(--red);color:#fff}
.dash{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}.panel{min-height:110px;padding:14px;border-radius:12px;display:flex;flex-direction:column;gap:6px;border:1px solid var(--line);background:#fff}.panel span{font:10px ui-monospace,Menlo,monospace;text-transform:uppercase;color:var(--mute)}.panel b{font-size:14px;line-height:1.25}.panel small{margin-top:auto;font-size:11px;color:var(--mute)}.panel.ready{border-color:var(--ink)}.panel.blocked{background:transparent;border-style:dashed}
ol{margin:0;padding:0;list-style:none;display:grid;gap:10px}ol li{display:grid;grid-template-columns:220px 1fr;gap:14px;align-items:start;padding:12px 0;border-top:1px solid var(--line);font-size:14px}
footer{margin-top:56px;font-size:12px;color:var(--mute)}
@media(max-width:800px){h1{font-size:38px}.story,.dash{grid-template-columns:1fr}.proc{grid-template-columns:110px 1fr 44px}.proc small{display:none}ol li{grid-template-columns:1fr}}
@media print{body{background:#fff}.ins,.panel{break-inside:avoid}}
</style></head><body><div class="w">
<header><div><h1>What your data<br><em>can decide</em></h1><p style="margin:12px 0 0;color:var(--mute)">Ontology v${a.version} · ${esc(a.period.from)} to ${esc(a.period.to)}, against the 90 days before</p></div><div class="meta"><div class="score">${a.score}<small>/100</small></div>decisions your data can answer today</div></header>
<h2>Coverage by process</h2><div class="procs">${proc}</div>
<h2>The story in the data</h2><div class="story">${story || "<p>Nothing to tell yet: no decision can be answered from the current ontology.</p>"}</div>
<h2>Decision map</h2><table><tbody>${map}</tbody></table>
<h2>Dashboard blueprint</h2><div class="dash">${dash}</div>
<h2>Add next</h2><ol>${next || "<li>Nothing missing for the decisions in this audit.</li>"}</ol>
<footer>Generated by Allbound Motion. Every number comes from the ontology; nothing is estimated. Decisions marked blocked name the exact field, relation or entity they need.</footer>
</div></body></html>`;
}
