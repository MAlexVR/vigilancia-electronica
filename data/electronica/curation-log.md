# Curation Log — Radar Tecnológico Electrónica CEET (2026-2036)

> **Revision Dec 2026** — re-ingested from `docs/Electronica_2026_2036.xlsx` and the informe
> GOR-F-012 V5.8. The model changed from 5 direccionadores / 24 líneas to **4 direccionadores /
> 26 líneas**; every línea was renumbered (D1 = L01-L08, D2 = L09-L14, D3 = L15-L21, D4 = L22-L26)
> and several were renamed or re-scoped. Old codes do not map one-to-one to the new ones.

## What changed in the method

The previous revisions derived TRL, ring and horizon with the R1-R5 rubric over the narrative text
(`tools/ingest-xlsx/src/rubric.ts`). **That derivation is no longer used for this dataset.** The
workbook now states the classification explicitly in the header of each línea's PRINCIPALES
TENDENCIAS, for example:

`ALZA en pilotaje y escalamiento (TRL 5-7; fase PROBAR, horizonte 1-3 / 3-5 años; impacto Medio-alto).`

`scripts/sync-electronica-sheet.ts` reads those values as written, so the radar follows the vigía's
classification and the informe's Table 7 instead of a heuristic:

- **Ring** = the stated phase (ADOPTAR → adopt, PROBAR → trial, EVALUAR → assess, MONITOREAR → monitor).
- **TRL plotted** = the central value of the stated range, as the informe does (7-9 → 8, 5-7 → 6, 3-5 → 4, 1-3 → 2).
- **Horizon / impact** = the stated strings. The trajectory map places each línea in the *final*
  horizon of the pair (numeral 1.3.1 of the informe): Ya / 0-12 meses → 0–12 meses,
  0-12 meses / 1-3 años → 1–3 años, 1-3 / 3-5 años → 3–5 años, 3-5 / 5-10 años → 5–10 años.
- **Gap** = the `IMPLICACIÓN CEET: Brecha …` sentence of the narrative. It matches the informe
  (7 críticas, 5 altas, 10 moderadas, 4 bajas); the map flags only Crítica and Alta.
- **Radar placement** (`angleOff`, `labelDx`, `labelDy`) is the only generated column: a deterministic
  search that keeps labels apart. Short labels (`shortName`) are curated abbreviations of the official names.

Ring radii in `rings.csv` were re-balanced for the new distribution (11 / 10 / 4 / 1 líneas per ring).

## Values read from the workbook

| Code | TRL range | Phase | TRL plotted | Ring | Impact | Horizon | Brecha |
|------|-----------|-------|-------------|------|--------|---------|--------|
| L01 | 5-7 | PROBAR | 6 | trial | Medio-alto | 1-3 / 3-5 años | ALTA |
| L02 | 3-5 | EVALUAR | 4 | assess | Medio (monitoreo) | 3-5 / 5-10 años | BAJA |
| L03 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | MODERADA |
| L04 | 5-7 | PROBAR | 6 | trial | Alto | 0-12 meses / 1-3 años | CRÍTICA |
| L05 | 1-3 | MONITOREAR | 2 | monitor | Medio (monitoreo) | 3-5 / 5-10 años | BAJA |
| L06 | 5-7 | PROBAR | 6 | trial | Alto | 0-12 meses / 1-3 años | MODERADA |
| L07 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | MODERADA |
| L08 | 5-7 | PROBAR | 6 | trial | Medio-alto | 1-3 / 3-5 años | MODERADA |
| L09 | 7-9 | ADOPTAR | 8 | adopt | Alto | Ya / 0-12 meses | ALTA |
| L10 | 3-5 | EVALUAR | 4 | assess | Medio-alto | 1-3 / 3-5 años | MODERADA |
| L11 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | MODERADA |
| L12 | 3-5 | EVALUAR | 4 | assess | Medio-alto | 1-3 / 3-5 años | ALTA |
| L13 | 5-7 | PROBAR | 6 | trial | Alto | 0-12 meses / 1-3 años | CRÍTICA |
| L14 | 3-5 | EVALUAR | 4 | assess | Medio-alto | 1-3 / 3-5 años | ALTA |
| L15 | 5-7 | PROBAR | 6 | trial | Alto | 0-12 meses / 1-3 años | CRÍTICA |
| L16 | 5-7 | PROBAR | 6 | trial | Medio-alto | 1-3 / 3-5 años | MODERADA |
| L17 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | CRÍTICA |
| L18 | 5-7 | PROBAR | 6 | trial | Alto | 0-12 meses / 1-3 años | CRÍTICA |
| L19 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | BAJA |
| L20 | 5-7 | PROBAR | 6 | trial | Alto | 0-12 meses / 1-3 años | MODERADA |
| L21 | 5-7 | PROBAR | 6 | trial | Alto | 0-12 meses / 1-3 años | CRÍTICA |
| L22 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | ALTA |
| L23 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | MODERADA |
| L24 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | CRÍTICA |
| L25 | 7-9 | ADOPTAR | 8 | adopt | Alto (maduro/desplegado) | Ya / 0-12 meses | MODERADA |
| L26 | 7-9 | ADOPTAR | 8 | adopt | Bajo (pertinencia formativa limitada) | Ya / 0-12 meses | BAJA |

## Notes for reviewer

- The informe's Table 7 and the workbook agree on TRL, phase, horizon and impact for all 26 líneas.
- **L26** (contenido digital y entretenimiento) is ADOPTAR but carries impact *Bajo (pertinencia
  formativa limitada)* and its narrative flags it as a candidate to discard; the informe leaves it out
  of Table 1 (priorización). It stays on the radar and the maps because the workbook lists it.
- **Anillo Adoptar** concentrates 11 líneas, five of them in D4, so the D4 quadrant of the radar is dense;
  the full list with each línea's detail is in the nomenclature table.
- Every line of D4 sits in the 0–12 meses column of the trajectory map: all five are ADOPTAR and the
  final horizon of ADOPTAR is 0–12 meses.
