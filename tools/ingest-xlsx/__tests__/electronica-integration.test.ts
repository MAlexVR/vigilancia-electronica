import { describe, it, expect } from "vitest";
import * as path from "node:path";
import { readInDir } from "../src/csv-source";
import { transform } from "../src/transformer";
import { validateSchema } from "../../../src/core/validation";

/**
 * Integration test (design.md Testing Strategy row 3): runs the real
 * `--in-dir` pipeline over the actual curated `data/electronica` directory
 * and asserts the invariants required by specs/radar-dataset/spec.md.
 */

const DATA_DIR = path.resolve(__dirname, "..", "..", "..", "data", "electronica");

describe("data/electronica --in-dir integration", () => {
  it("ingests with zero errors and zero warnings", () => {
    const parsed = readInDir(DATA_DIR);
    expect(parsed.errors).toEqual([]);
    expect(parsed.warnings).toEqual([]);
  });

  it("produces exactly 4 sectors (D1-D4) and 26 items (L01-L26)", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema, errors } = transform(parsed, {
      id: "ceet-electronica-2026-2036",
      title: "Radar Tecnológico — Electrónica CEET 2026-2036",
    });
    expect(errors).toEqual([]);
    expect(schema.sectors).toHaveLength(4);
    expect(schema.items).toHaveLength(26);
    expect(schema.sectors.map((s) => s.id).sort()).toEqual(["D1", "D2", "D3", "D4"]);
    const codes = schema.items.map((i) => i.code).sort();
    expect(codes).toEqual(Array.from({ length: 26 }, (_, i) => `L${String(i + 1).padStart(2, "0")}`));
  });

  it("maps L01-L08 to D1, L09-L14 to D2, L15-L21 to D3 and L22-L26 to D4, with the official línea names", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, { id: "t", title: "t" });
    const sectorOf = (n: number) => (n <= 8 ? "D1" : n <= 14 ? "D2" : n <= 21 ? "D3" : "D4");
    schema.items.forEach((item) => {
      const n = Number((item.code as string).slice(1));
      expect(item.sectorId).toBe(sectorOf(n));
    });
    const byCode = new Map(schema.items.map((i) => [i.code as string, i]));
    expect(byCode.get("L04")?.name).toMatch(/Inteligencia artificial embebida/);
    expect(byCode.get("L06")?.name).toMatch(/circuito impreso/);
    expect(byCode.get("L26")?.name).toMatch(/entretenimiento/);
  });

  it("reads ring, TRL, impact and horizon straight from the workbook header of each línea", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, { id: "t", title: "t" });
    const byCode = new Map(schema.items.map((i) => [i.code as string, i]));
    const expected: Record<string, [string, number, string, string]> = {
      L03: ["adopt", 8, "Alto (maduro/desplegado)", "Ya / 0-12 meses"],
      L04: ["trial", 6, "Alto", "0-12 meses / 1-3 años"],
      L02: ["assess", 4, "Medio (monitoreo)", "3-5 / 5-10 años"],
      L05: ["monitor", 2, "Medio (monitoreo)", "3-5 / 5-10 años"],
      L26: ["adopt", 8, "Bajo (pertinencia formativa limitada)", "Ya / 0-12 meses"],
    };
    for (const [code, [ring, trl, impact, horizon]] of Object.entries(expected)) {
      const item = byCode.get(code)!;
      expect(item.ringId, code).toBe(ring);
      expect(item.maturity?.value, code).toBe(trl);
      expect(item.metadata?.impact, code).toBe(impact);
      expect(item.metadata?.horizon, code).toBe(horizon);
    }
    const phase = (code: string) => String(byCode.get(code)!.metadata?.tendencias).match(/fase ([A-ZÁ]+),/)?.[1];
    schema.items.forEach((item) => {
      const ringByPhase: Record<string, string> = { ADOPTAR: "adopt", PROBAR: "trial", EVALUAR: "assess", MONITOREAR: "monitor" };
      expect(item.ringId, item.code as string).toBe(ringByPhase[phase(item.code as string)!]);
    });
  });

  it("draws curated short labels on the radar: numbered sectors and at most 3 narrow lines per item", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, { id: "t", title: "t" });
    schema.sectors.forEach((s) => {
      const lines = s.labelLines as string[];
      expect(lines[0]).toMatch(new RegExp(`^${s.id}: `));
      expect(lines.length).toBeLessThanOrEqual(3);
    });
    schema.items.forEach((item) => {
      const lines = item.nameLines as string[];
      expect(lines, `nameLines for ${item.code}`).toBeDefined();
      expect(lines.length).toBeLessThanOrEqual(3);
      lines.forEach((l) => expect(l.length).toBeLessThanOrEqual(26));
      expect(lines.join(" ").length).toBeLessThan((item.name as string).length);
    });
  });

  it("carries manual label offsets (labelDx/labelDy) for crowded rings as numbers", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, { id: "t", title: "t" });
    schema.items.forEach((item) => {
      if (item.labelDy !== undefined) expect(typeof item.labelDy).toBe("number");
      if (item.labelDx !== undefined) expect(typeof item.labelDx).toBe("number");
    });
    expect(schema.items.some((i) => i.labelDx !== undefined || i.labelDy !== undefined)).toBe(true);
  });

  it("assigns every item to one of the 4 institutional rings, with no unknown references", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema, warnings } = transform(parsed, { id: "t", title: "t" });
    expect(warnings.filter((w) => w.message.includes("unknown"))).toEqual([]);
    const ringIds = new Set(schema.rings.map((r) => r.id));
    expect(ringIds).toEqual(new Set(["adopt", "trial", "assess", "monitor"]));
    schema.items.forEach((item) => {
      expect(ringIds.has(item.ringId)).toBe(true);
    });
  });

  it("gives every item at least 3 sublines (the FINAL xlsx lists up to 6) and a non-empty full tendencias narrative", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, { id: "t", title: "t" });
    schema.items.forEach((item) => {
      const sublines = item.metadata?.sublines as string[] | undefined;
      expect(sublines?.length).toBeGreaterThanOrEqual(3);
      expect(typeof item.metadata?.tendencias).toBe("string");
      expect((item.metadata?.tendencias as string).length).toBeGreaterThan(0);
    });
  });

  it("keeps item.description short (curated summary, not the full narrative)", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, { id: "t", title: "t" });
    schema.items.forEach((item) => {
      expect(typeof item.description).toBe("string");
      expect((item.description as string).length).toBeLessThanOrEqual(240);
    });
  });

  it("folds ÁREAS TECNOLÓGICAS into schema.metadata.sectorAreas for all 4 sectors, without adding fields to RadarSector", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, { id: "t", title: "t" });
    const sectorAreas = schema.metadata?.sectorAreas as Record<string, string>;
    expect(Object.keys(sectorAreas).sort()).toEqual(["D1", "D2", "D3", "D4"]);
    Object.values(sectorAreas).forEach((text) => expect(text.length).toBeGreaterThan(0));
    schema.sectors.forEach((sector) => {
      expect(sector).not.toHaveProperty("description");
      expect(sector).not.toHaveProperty("metadata");
    });
  });

  it("produces a schema that passes the project's zod validator", () => {
    const parsed = readInDir(DATA_DIR);
    const { schema } = transform(parsed, {
      id: "ceet-electronica-2026-2036",
      title: "Radar Tecnológico — Electrónica CEET 2026-2036",
    });
    const result = validateSchema(schema);
    expect(result.valid).toBe(true);
  });
});
