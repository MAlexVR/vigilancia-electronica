/**
 * Sync `data/electronica/` from the VCyT workbook (single-sheet format,
 * "Electronica_2026_2036.xlsx"): sectors.csv, items.csv and narrative/Lxx.md.
 *
 * Usage:  npx tsx scripts/sync-electronica-sheet.ts docs/Electronica_2026_2036.xlsx
 *
 * Ring, TRL, horizon and impact are NOT derived by a rubric any more: the
 * workbook states them explicitly in each línea's PRINCIPALES TENDENCIAS
 * header — "(TRL 5-7; fase PROBAR, horizonte 1-3 / 3-5 años; impacto Alto)" —
 * and this script only reads them. The radar plots the central TRL of the
 * stated range (7-9 → 8, 5-7 → 6, 3-5 → 4, 1-3 → 2), as the informe does.
 *
 * Radar placement (angleOff / labelDx / labelDy) is computed by a small
 * deterministic search so labels do not overlap; it is the only generated,
 * non-source column.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import ExcelJS from "exceljs";

const OUT_DIR = path.resolve("data/electronica");

// ── Curated radar labels (abbreviations of the official línea names) ─────────
const SHORT_NAMES: Record<string, string> = {
  L01: "Diseño y Prototipado de CI y SoC",
  L02: "Empaquetado Avanzado e Integración Heterogénea",
  L03: "Firmware para MCU, SoC y Lógica Programable",
  L04: "IA Embebida en el Borde",
  L05: "Sensórica Avanzada y Cómputo No Convencional",
  L06: "Diseño de Tarjetas (PCB)",
  L07: "Manufactura y Ensamble de Tarjetas",
  L08: "Electrónica Sostenible y Circularidad",
  L09: "Portables y Monitoreo Remoto con IA",
  L10: "Bioinstrumentación y Neurotecnología",
  L11: "Tecnovigilancia y Mantenimiento Biomédico",
  L12: "Sensórica y Arquitecturas Vehiculares",
  L13: "Baterías de Tracción y BMS",
  L14: "Aviónica, UAS y Radar",
  L15: "Conversión de Potencia y GaN/SiC",
  L16: "Microrredes y Almacenamiento",
  L17: "Refrigeración con Refrigerantes Naturales",
  L18: "Diagnóstico Inteligente HVAC&R",
  L19: "PLC, SIS y Robótica Industrial",
  L20: "IA Industrial y Gemelos Digitales",
  L21: "IIoT, SCADA y Ciberseguridad OT",
  L22: "Electrodomésticos y Climatización Residencial",
  L23: "Hogar Conectado e Interoperabilidad",
  L24: "Ciberseguridad de Productos de Consumo",
  L25: "Ecodiseño y Reparabilidad",
  L26: "Contenido Digital y Entretenimiento",
};

const SECTOR_STYLE: Record<string, { color: string; bgLight: string; bgDark: string; icon: string; radarLabel: string }> = {
  D1: { color: "#1565C0", bgLight: "#E3F2FD", bgDark: "rgba(21,101,192,0.12)", icon: "🔬", radarLabel: "D1: Diseño de Dispositivos y Sistemas" },
  D2: { color: "#C62828", bgLight: "#FFEBEE", bgDark: "rgba(198,40,40,0.12)", icon: "⚡", radarLabel: "D2: Electrónica de Alta Confiabilidad" },
  D3: { color: "#F57F17", bgLight: "#FFF3E0", bgDark: "rgba(245,127,23,0.12)", icon: "🤖", radarLabel: "D3: Automatización Industrial Avanzada" },
  D4: { color: "#6A1B9A", bgLight: "#F3E5F5", bgDark: "rgba(106,27,154,0.12)", icon: "📱", radarLabel: "D4: Electrónica de Consumo Masivo" },
};

const RING_BY_PHASE: Record<string, string> = {
  ADOPTAR: "adopt",
  PROBAR: "trial",
  EVALUAR: "assess",
  MONITOREAR: "monitor",
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return String(v.result ?? "");
    if ("text" in v) return String((v as { text: unknown }).text);
  }
  return String(v);
}

function csvField(v: string | number | undefined): string {
  const s = v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Removes balanced parenthetical citations such as "(Lee, 2024; Shah, 2022a)". */
function stripCitations(text: string): string {
  const cite = /[A-Za-zÁÉÍÓÚáéíóúñ.]\s*,?\s*(?:et al\.,?\s*)?(?:19|20)\d\d[a-z]?(?:\b|$)|s\. f\./;
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "(") {
      let depth = 0;
      let j = i;
      for (; j < text.length; j++) {
        if (text[j] === "(") depth++;
        else if (text[j] === ")" && --depth === 0) break;
      }
      const group = text.slice(i, j + 1);
      if (depth === 0 && cite.test(group)) {
        i = j + 1;
        out = out.replace(/\s+$/, "");
        continue;
      }
    }
    out += text[i++];
  }
  return out.replace(/\s+([;,.])/g, "$1").replace(/\s{2,}/g, " ").trim();
}

function summarize(tendencias: string): string {
  const afterHeader = tendencias.replace(/^.*?\(TRL \d-\d;.*?\)\.\s+/, "");
  const beforeBarrier = afterHeader.split(/\s+Principal barrera:/)[0];
  const clean = stripCitations(beforeBarrier).replace(/[;,]\s*$/, "");
  const clauses = clean.split(/;\s+/);
  let out = "";
  for (const c of clauses) {
    const next = out ? `${out}; ${c}` : c;
    if (next.length > 230) break;
    out = next;
  }
  if (!out) out = clauses[0].slice(0, 225).replace(/\s+\S*$/, "…");
  return out.replace(/[.;]\s*$/, "") + ".";
}

// ── Read workbook ────────────────────────────────────────────────────────────

interface Line {
  code: string;
  name: string;
  sectorId: string;
  sublines: string[];
  tendencias: string;
  trlRange: [number, number];
  phase: string;
  horizon: string;
  impact: string;
}

interface Sector {
  id: string;
  name: string;
  description: string;
  areas: Map<string, { name: string; text: string }>;
}

async function readWorkbook(file: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  const lines: Line[] = [];
  const sectors = new Map<string, Sector>();

  ws.eachRow((row, i) => {
    if (i < 3) return;
    const driver = cellText(row.getCell(4).value).trim();
    const area = cellText(row.getCell(5).value).trim();
    const lineCell = cellText(row.getCell(6).value).trim();
    const subs = cellText(row.getCell(7).value).trim();
    const tend = cellText(row.getCell(8).value).replace(/\s+/g, " ").trim();
    const dm = driver.match(/^(D\d)\.\s*([^\n]+)\n+([\s\S]*)$/);
    const lm = lineCell.match(/^(L\d{2})\.\s*(.+)$/);
    if (!dm || !lm) throw new Error(`Row ${i}: unexpected driver/línea format`);

    if (!sectors.has(dm[1])) {
      sectors.set(dm[1], { id: dm[1], name: dm[2].trim(), description: dm[3].trim(), areas: new Map() });
    }
    const [areaTitle, ...areaRest] = area.split(/\n+/);
    sectors.get(dm[1])!.areas.set(areaTitle.trim(), { name: areaTitle.trim(), text: areaRest.join(" ").trim() });

    const h = tend.match(/\(TRL (\d)-(\d); fase ([A-ZÁ]+), horizonte ([^;]+?); impacto (.*?)\)\.\s/);
    if (!h) throw new Error(`Row ${i} (${lm[1]}): cannot read TRL/fase/horizonte/impacto header`);
    if (!(h[3] in RING_BY_PHASE)) throw new Error(`Row ${i} (${lm[1]}): unknown phase ${h[3]}`);

    lines.push({
      code: lm[1],
      name: lm[2].trim(),
      sectorId: dm[1],
      sublines: subs.split(/\n+/).map((s) => s.replace(/^SL\d{2}[a-z]\.\s*/, "").trim()).filter(Boolean),
      tendencias: tend,
      trlRange: [Number(h[1]), Number(h[2])],
      phase: h[3],
      horizon: h[4].trim(),
      impact: h[5].trim(),
    });
  });
  return { lines, sectors: [...sectors.values()] };
}

// ── Label placement ──────────────────────────────────────────────────────────

const CX = 600;
const CY = 520;
// Mirrors getTechPosition(): 0.55 × adopt radius, then the midpoint of each band.
const RING_OUTER = [175, 275, 340, 400]; // data/electronica/rings.csv
const RING_R = [RING_OUTER[0] * 0.55, (RING_OUTER[0] + RING_OUTER[1]) / 2, (RING_OUTER[1] + RING_OUTER[2]) / 2, (RING_OUTER[2] + RING_OUTER[3]) / 2];
const RING_ORDER = ["adopt", "trial", "assess", "monitor"];
const SECTOR_START = [-90, 0, 90, 180];
const CHAR_W = 5.4;
const LINE_H = 11.6;

interface Box { x0: number; y0: number; x1: number; y1: number }

function wrapLines(label: string): string[] {
  const words = label.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (cand.length > 26 && cur) { lines.push(cur); cur = w; } else cur = cand;
  }
  if (cur) lines.push(cur);
  return lines;
}

function overlap(a: Box, b: Box, pad = 2): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + pad;
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + pad;
  return w > 0 && h > 0 ? w * h : 0;
}

interface Placement { angleOff: number; labelDx: number; labelDy: number }
interface Placed { code: string; sector: number; ring: number; lines: string[]; p: Placement; dot: { x: number; y: number }; label: Box; hit: Box; leader: [number, number, number, number] | null }

function geometry(code: string, sector: number, ring: number, lines: string[], p: Placement): Placed {
  const ang = ((SECTOR_START[sector] + 45 + p.angleOff) * Math.PI) / 180;
  const dot = { x: CX + RING_R[ring] * Math.cos(ang), y: CY + RING_R[ring] * Math.sin(ang) };
  const width = Math.max(...lines.map((l) => l.length)) * CHAR_W;
  const cx = dot.x + p.labelDx;
  const top = dot.y + p.labelDy - 9;
  const label: Box = { x0: cx - width / 2, x1: cx + width / 2, y0: top, y1: top + lines.length * LINE_H };
  const hw = Math.min(150, Math.max(28, Math.max(...lines.map((l) => l.length)) * 9.5 * 0.62));
  // Mirrors RadarChart's invisible hit-area: at least the dot, down to the label's last line.
  const hit: Box = { x0: dot.x - hw / 2, x1: dot.x + hw / 2, y0: dot.y - 10, y1: Math.max(dot.y + 10, dot.y + p.labelDy + lines.length * 9.5 * 1.3 + 4) };
  // Mirrors RadarChart: a leader line is drawn when the label is displaced from its dot.
  const showLeader = Math.abs(p.labelDx) > 24 || p.labelDy < 0 || p.labelDy > 34;
  const lx = dot.x + p.labelDx;
  const ly = p.labelDy < 0 ? dot.y + p.labelDy + (lines.length - 1) * 9.5 * 1.2 + 3 : dot.y + p.labelDy - 10.5;
  const leader: Placed["leader"] = showLeader ? [dot.x, dot.y, lx, ly] : null;
  return { code, sector, ring, lines, p, dot, label, hit, leader };
}

function segCross(a: [number, number, number, number], b: [number, number, number, number]): boolean {
  const d = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const [x1, y1, x2, y2] = a;
  const [x3, y3, x4, y4] = b;
  return d(x1, y1, x2, y2, x3, y3) * d(x1, y1, x2, y2, x4, y4) < 0 && d(x3, y3, x4, y4, x1, y1) * d(x3, y3, x4, y4, x2, y2) < 0;
}

function segHitsBox(s: [number, number, number, number], b: Box): boolean {
  for (let t = 0.1; t < 1; t += 0.1) {
    const x = s[0] + (s[2] - s[0]) * t;
    const y = s[1] + (s[3] - s[1]) * t;
    if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) return true;
  }
  return false;
}

function cost(a: Placed, others: Placed[]): number {
  let c = 0;
  for (const o of others) {
    if (a.leader && o.leader && segCross(a.leader, o.leader)) c += 300;
    if (a.leader && segHitsBox(a.leader, o.label)) c += 200;
    if (o.leader && segHitsBox(o.leader, a.label)) c += 200;
  }
  for (const o of others) {
    c += overlap(a.label, o.label) * 3;
    c += overlap(a.hit, { x0: o.dot.x - 8, x1: o.dot.x + 8, y0: o.dot.y - 8, y1: o.dot.y + 8 }) * 40;
    c += overlap(o.hit, { x0: a.dot.x - 8, x1: a.dot.x + 8, y0: a.dot.y - 8, y1: a.dot.y + 8 }) * 40;
    c += overlap(a.label, { x0: o.dot.x - 8, x1: o.dot.x + 8, y0: o.dot.y - 8, y1: o.dot.y + 8 }) * 30;
    c += overlap(o.label, { x0: a.dot.x - 8, x1: a.dot.x + 8, y0: a.dot.y - 8, y1: a.dot.y + 8 }) * 30;
    c += overlap(a.hit, o.hit, 0) * 1.5;
  }
  c += overlap(a.label, { x0: a.dot.x - 9, x1: a.dot.x + 9, y0: a.dot.y - 9, y1: a.dot.y + 9 }, 0) * 30;
  if (a.label.x0 < 10 || a.label.x1 > 1190) c += 4000;
  // ring captions (ADOPTAR…MONITOREAR) are drawn on the top axis: keep clear of them
  const strip: Box = { x0: CX - 48, x1: CX + 48, y0: CY - RING_OUTER[3], y1: CY - 8 };
  c += (overlap(a.label, strip, 0) + overlap(a.hit, strip, 0)) * 3;
  // keep each label inside its own quadrant (dashed dividers pass through the centre)
  const mid = (a.label.x0 + a.label.x1) / 2;
  const right = a.sector === 0 || a.sector === 1;
  if (right ? a.label.x0 < CX - 4 : a.label.x1 > CX + 4) c += 150;
  const top = a.sector === 0 || a.sector === 3;
  if (top ? a.label.y1 > CY - 2 : a.label.y0 < CY + 2) c += 150;
  void mid;
  return c + Math.abs(a.p.angleOff) * 0.05 + (Math.abs(a.p.labelDx) + Math.abs(a.p.labelDy - 16)) * 0.04;
}

function placeAll(items: { code: string; sector: number; ring: number; label: string }[]): Map<string, Placement> {
  const angles: number[] = [];
  for (let a = -38; a <= 38; a += 2) angles.push(a);
  const dxs = [0, -20, 20, -40, 40, -60, 60, -80, 80, -100, 100, -120, 120, -150, 150];
  const dys = [16, 28, 40, 52, -4, -18, -32, -46, -60, -76];
  const placed: Placed[] = items.map((it) =>
    geometry(it.code, it.sector, it.ring, wrapLines(it.label), { angleOff: 0, labelDx: 0, labelDy: 16 }),
  );
  // deterministic coordinate descent, several sweeps
  for (let sweep = 0; sweep < 12; sweep++) {
    let improved = false;
    for (let k = 0; k < placed.length; k++) {
      const cur = placed[k];
      const others = placed.filter((_, i) => i !== k);
      let best = cur;
      let bestCost = cost(cur, others);
      for (const angleOff of angles) {
        for (const labelDx of dxs) {
          for (const labelDy of dys) {
            const cand = geometry(cur.code, cur.sector, cur.ring, cur.lines, { angleOff, labelDx, labelDy });
            const c = cost(cand, others);
            if (c < bestCost - 1e-9) { best = cand; bestCost = c; }
          }
        }
      }
      if (best !== cur) { placed[k] = best; improved = true; }
    }
    if (!improved) break;
  }
  const result = new Map<string, Placement>();
  let leftover = 0;
  placed.forEach((p, k) => {
    const c = cost(p, placed.filter((_, i) => i !== k));
    if (c > 100) console.warn(`  ${p.code} cost ${c.toFixed(0)}`);
    leftover += c - Math.abs(p.p.angleOff) * 0.05;
    result.set(p.code, p.p);
  });
  if (leftover > 50) console.warn(`⚠ layout residual overlap cost ${leftover.toFixed(0)} — review the radar visually`);
  return result;
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: tsx scripts/sync-electronica-sheet.ts <workbook.xlsx>");
  const { lines, sectors } = await readWorkbook(path.resolve(file));

  const sectorIds = sectors.map((s) => s.id);
  const items = lines.map((l) => {
    if (!SHORT_NAMES[l.code]) throw new Error(`Missing short name for ${l.code}`);
    const trl = Math.round((l.trlRange[0] + l.trlRange[1]) / 2);
    return { l, ring: RING_ORDER.indexOf(RING_BY_PHASE[l.phase]), sector: sectorIds.indexOf(l.sectorId), trl };
  });
  const placements = placeAll(items.map((i) => ({ code: i.l.code, sector: i.sector, ring: i.ring, label: SHORT_NAMES[i.l.code] })));

  // sectors.csv
  const sectorRows = sectors.map((s, idx) => {
    const st = SECTOR_STYLE[s.id];
    const areas = [...s.areas.values()].map((a) => `${a.name}\n\n${a.text}`).join("\n\n");
    return [
      s.id, s.name, `${s.id}: ${s.name}`, SECTOR_START[idx], st.color, st.bgLight, st.bgDark, st.icon,
      `${s.description}\n\n${areas}`, st.radarLabel,
    ].map(csvField).join(",");
  });
  fs.writeFileSync(
    path.join(OUT_DIR, "sectors.csv"),
    ["id,label,shortLabel,startAngle,color,bgLight,bgDark,icon,areaTecnologica,radarLabel", ...sectorRows].join("\n") + "\n",
  );

  // items.csv
  const itemRows = items.map(({ l, trl }, idx) => {
    const p = placements.get(l.code)!;
    return [
      `T${String(idx + 1).padStart(2, "0")}`, l.name, l.code, l.sectorId, RING_BY_PHASE[l.phase], p.angleOff, trl,
      l.impact, l.horizon, SHORT_NAMES[l.code], p.labelDy === 16 ? "" : p.labelDy, p.labelDx || "",
    ].map(csvField).join(",");
  });
  fs.writeFileSync(
    path.join(OUT_DIR, "items.csv"),
    ["id,name,code,sectorId,ringId,angleOff,trlValue,impact,horizon,shortName,labelDy,labelDx", ...itemRows].join("\n") + "\n",
  );

  // narrative/Lxx.md
  const nDir = path.join(OUT_DIR, "narrative");
  for (const f of fs.readdirSync(nDir)) if (f.endsWith(".md")) fs.unlinkSync(path.join(nDir, f));
  for (const { l } of items) {
    const md = [
      `# ${l.code}. ${l.name}`,
      "",
      "## Resumen",
      summarize(l.tendencias),
      "",
      "## Sublíneas",
      ...l.sublines.map((s) => `- ${s}`),
      "",
      "## Tendencias",
      l.tendencias,
      "",
    ].join("\n");
    fs.writeFileSync(path.join(nDir, `${l.code}.md`), md);
  }
  console.log(`✔ ${sectors.length} sectors, ${items.length} items → ${OUT_DIR}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
