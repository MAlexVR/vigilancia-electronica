/**
 * Adaptador de dominio Electrónica para el motor de trayectoria.
 *
 * Este archivo ES el límite de dominio: puede importar @/lib/radar-data.
 * El motor (src/lib/trajectory/ y src/components/trajectory/) NO importa
 * este archivo — la dependencia es unidireccional:
 *   dominio → adaptador → motor
 *
 * Fuentes de datos:
 *   - radar-data.ts: TECHNOLOGIES, SECTORS (D1–D4) → capa L1.
 *   - Informe GOR-F-012 Electrónica (V5.8): Tabla 8 (acciones de formación y
 *     adquisición de tecnología), Tabla 9 (aliados), Tabla 10 (proyectos por
 *     direccionador), Tabla 11 (brechas y propuestas de cierre) y numeral 6.5
 *     (contexto colombiano) → capas L2–L4.
 *
 * REGLA ANTI-FABRICACIÓN: solo se transcriben textos presentes en esas tablas
 * del informe o en radar-data. Los juicios de mapeo se marcan "// JUICIO:" y
 * la evidencia con "Fundamento:", igual que en el mapa de Telecomunicaciones.
 *
 * CRITERIO DE HORIZONTE: el numeral 1.3.1 del informe indica que cada ítem
 * de L2–L4 hereda el horizonte de la línea tecnológica vinculada. La Tabla 7
 * da cada línea con dos horizontes consecutivos (p. ej. «1-3 / 3-5 años»): la
 * fila de Tecnologías la ubica en el horizonte final (el segundo). Un ítem solo
 * se adelanta cuando el propio informe da una fecha o una capacidad ya
 * instalada. La prioridad (P1/P2) y el puntaje de la Priorización de Equipos
 * se conservan como metadato, sin alterar el horizonte.
 *
 * CRITERIO DE BRECHA: la brecha de cada línea es la que su narrativa declara
 * ("IMPLICACIÓN CEET: Brecha ..."), que coincide con la Matriz de Cobertura
 * del informe (Tablas 1 y 11); los ítems L2/L3 heredan la de su línea y solo
 * se marcan Crítica y Alta (las que distingue la leyenda del mapa).
 */

import { TECHNOLOGIES, SECTORS, techShortLabel } from "@/lib/radar-data";
import type {
  HorizonBucket,
  TrajectoryConfig,
  TrajectoryDataset,
  TrajectoryItem,
} from "@/lib/trajectory";

// ── Paleta SENA / semántica de brecha ────────────────────────────────────────
// Reservada para cuando existan ítems L2–L4 con brecha (gap) asignada; L1 no
// asigna gap en esta entrega (ver bloque PENDING).

const GAP_COLORS: Record<string, string> = {
  "Crítica": "bg-red-700 text-white",
  "Alta": "bg-amber-500 text-white",
  "Moderada": "bg-green-300 text-green-900",
};

const DRIVER_COLORS: Record<string, string> = {
  D1: "bg-blue-100 text-blue-900",
  D2: "bg-red-100 text-red-900",
  D3: "bg-orange-100 text-orange-900",
  D4: "bg-purple-100 text-purple-900",
};

const NEUTRAL_COLOR = "bg-gray-100 text-gray-800";

// ── electronicaConfig: TrajectoryConfig ──────────────────────────────────────

/**
 * Configuración del mapa de trayectoria para el dominio Electrónica CEET.
 * Los strings son en español; el motor es agnóstico.
 */
export const electronicaConfig: TrajectoryConfig = {
  // ── Drivers: derivados de SECTORS (D1..D4) con color institucional ───────
  // Etiqueta corta curada (sin el prefijo "Dn:", que el tab ya muestra), igual
  // que el mapa de Telecomunicaciones; el nombre completo vive en el radar.
  drivers: SECTORS.map((s) => ({
    key: s.id,
    label: (s.labelLines?.join(" ") ?? s.label).replace(/^D\d:\s*/, ""),
    icon: s.icon,
    color: s.color,
  })),

  // ── Layers: 4 swimlanes fijadas por la spec, mismas que telecom ──────────
  layers: [
    { key: "L1", label: "Tecnologías", order: 1, color: "#1565C0" }, // azul SENA
    { key: "L2", label: "Infraestructura", order: 2, color: "#2E7D32" }, // verde SENA
    { key: "L3", label: "Talento & I+D+i", order: 3, color: "#6A1B9A" }, // púrpura
    { key: "L4", label: "Alianzas", order: 4, color: "#00838F" }, // cian/teal
  ],

  // ── Horizon buckets: 5 columnas de tiempo, gradiente teal → púrpura ──────
  horizonBuckets: [
    { key: "ahora", label: "Ya / Ahora", order: 1, color: "#14B8A6" }, // teal
    { key: "corto", label: "0–12 meses", order: 2, color: "#3B82F6" }, // azul
    { key: "medio1", label: "1–3 años", order: 3, color: "#6366F1" }, // índigo
    { key: "medio2", label: "3–5 años", order: 4, color: "#8B5CF6" }, // violeta
    { key: "largo", label: "5–10 años", order: 5, color: "#A855F7" }, // púrpura
  ],

  // ── colorFor: por gap (semántica de brecha); L1 por driver si no hay gap ─
  colorFor: (item) => {
    if (item.gap && GAP_COLORS[item.gap]) return GAP_COLORS[item.gap];
    if (item.layer === "L1") {
      return DRIVER_COLORS[item.driver] ?? NEUTRAL_COLOR;
    }
    return NEUTRAL_COLOR;
  },

  // ── labelFor: devuelve item.title ─────────────────────────────────────────
  labelFor: (item) => item.title,

  // ── metricBadge: solo para L1 (TRL) ──────────────────────────────────────
  metricBadge: (item) => {
    if (item.metric && item.layer === "L1") {
      return `TRL ${item.metric.value}`;
    }
    return null;
  },
};

// ── Fuente documental ────────────────────────────────────────────────────────

const FUENTE_GOR =
  "Informe GOR-F-012 — Vigilancia científico-tecnológica del área de Electrónica del CEET 2026-2036 (V5.8)";

// ── Brecha heredada de la narrativa de cada línea ────────────────────────────

/**
 * Extrae la brecha que la narrativa de la línea declara en su bloque
 * "IMPLICACIÓN CEET: Brecha ..." y la traduce a la semántica del mapa.
 * Solo se marcan las severidades que la leyenda del mapa distingue (Crítica y
 * Alta, igual que en Telecomunicaciones): MODERADA-ALTA se marca como Alta y
 * MODERADA, BAJA y BAJA-MODERADA no se marcan.
 */
function gapFromTendencias(tendencias: string | undefined): string | undefined {
  const m = tendencias?.match(/Brecha\s+([A-ZÁÉÍÓÚ]+(?:-[A-ZÁÉÍÓÚ]+)?)/);
  switch (m?.[1]) {
    case "CRÍTICA":
      return "Crítica";
    case "ALTA":
    case "MODERADA-ALTA":
      return "Alta";
    default:
      return undefined;
  }
}

/**
 * Horizonte «final» de la Tabla 7 del informe: cada línea trae dos horizontes
 * consecutivos y el mapa la ubica en el segundo (numeral 1.3.1).
 */
const HORIZON_FINAL: Record<string, HorizonBucket> = {
  "ya / 0-12 meses": "corto",
  "0-12 meses / 1-3 años": "medio1",
  "1-3 / 3-5 años": "medio2",
  "3-5 / 5-10 años": "largo",
};

function horizonOf(tech: { code: string; horizon: string }): HorizonBucket {
  const bucket = HORIZON_FINAL[tech.horizon.trim().toLowerCase()];
  if (!bucket) {
    throw new Error(`Horizonte desconocido en la línea ${tech.code}: «${tech.horizon}»`);
  }
  return bucket;
}

function findTech(code: string) {
  const tech = TECHNOLOGIES.find((t) => t.code === code);
  if (!tech) throw new Error(`Línea tecnológica desconocida: ${code}`);
  return tech;
}

// ── Ítems L2–L4 transcritos del informe ──────────────────────────────────────

type SupportLayer = "L2" | "L3" | "L4";

interface SupportSpec {
  id: string;
  layer: SupportLayer;
  driver: string;
  /** Línea tecnológica (código del radar) de la que hereda horizonte y brecha. */
  link: string;
  /** Horizonte explícito del informe; si falta, se hereda de la línea. */
  horizon?: HorizonBucket;
  /** Evidencia del informe que justifica el horizonte explícito. */
  horizonFundamento?: string;
  title: string;
  detail: string;
  /** Tabla o numeral del informe de donde se transcribe. */
  fuente: string;
  /** Las alianzas no llevan brecha; L2/L3 heredan la de su línea. */
  inheritGap: boolean;
  meta?: Record<string, unknown>;
}

// Textos de aliados que la Tabla 9 asigna a más de un direccionador: se
// transcriben una sola vez para que no diverjan entre copias.
const MINCIENCIAS_DETAIL =
  "Cofinanciamiento de proyectos de I+D+i aplicables a las líneas de microelectrónica y potencia (D1/D3). Alianza sugerida: cofinanciación de proyectos SENNOVA / semilleros de investigación.";
const C4IR_DETAIL =
  "Nodo colombiano de referencia en IA, IoT y manufactura avanzada aplicable a D1/D3. Alianza sugerida: co-diseño de proyectos piloto de IIoT/Edge AI.";
const MINAMBIENTE_DETAIL =
  "Autoridad nacional del Protocolo de Montreal/Enmienda de Kigali; regula la transición de refrigerantes (D3/D4). Alianza sugerida: proyectos de transición de refrigerantes naturales / cumplimiento normativo.";
// La capacitación de instructores (Tabla 8) es una sola acción para toda el
// área; se registra en D1 (IA embebida) y en D3 (el resto) con el mismo texto.
const INSTRUCTORES_DETAIL =
  "Formación en refrigerantes inflamables y CO2 transcrítico, banda prohibida amplia, IA embebida y ciberseguridad OT; certificaciones de fabricantes y rutas gratuitas de Talento ColombIA. Mínimo dos instructores por tecnología.";

const TIPO_AMBIENTE = { Tipo: "ambiente" } as const;
const TIPO_FORMACION = { Tipo: "formación" } as const;
const TIPO_ALIANZA = { Tipo: "alianza" } as const;

const SUPPORT_ITEMS: SupportSpec[] = [
  // ═══ L2 — Infraestructura ═════════════════════════════════════════════════
  // Tabla 8 (adquisición de tecnología, según la Priorización de Equipos y
  // Ambientes), Tabla 10 (proyectos de modernización de ambientes), Tabla 11
  // (propuestas de cierre) y numeral 6.5 (capacidad instalada).
  // JUICIO: la Tabla 8 agrupa los equipos por programa; aquí cada equipo se
  //   registra en el direccionador de la línea que atiende (la que el informe
  //   cita entre paréntesis) y hereda el horizonte de esa línea.

  // ── D1 ────────────────────────────────────────────────────────────────────
  {
    id: "d1-l2-entorno-firmware",
    layer: "L2",
    driver: "D1",
    link: "L03",
    title: "Entorno virtual de desarrollo de firmware para microcontroladores y SoC",
    detail: "Ambiente del programa Tecnólogo en Desarrollo de Productos Electrónicos (puntaje 73,1).",
    fuente: "Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Tecnólogo en Desarrollo de Productos Electrónicos (224204)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d1-l2-modulo-ia-embebida",
    layer: "L2",
    driver: "D1",
    link: "L04",
    title: "Módulo de IA embebida con acelerador de inferencia, cámara y sensórica MEMS",
    detail: "Ambiente del programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (puntaje 61,6).",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-01)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (224201)", Prioridad: "Media (P2)" },
  },
  {
    id: "d1-l2-nucleo-abierto",
    layer: "L2",
    driver: "D1",
    link: "L01",
    title: "Kit con núcleo de procesador abierto y licencias de prototipado remoto con SoC abierto",
    detail:
      "Kit con núcleo de procesador abierto en el programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (puntaje 61,2) y licencias de prototipado remoto con SoC abierto en el programa Tecnólogo en Desarrollo de Productos Electrónicos (puntaje 65,6).",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-08)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Prioridad: "Media (P2)" },
  },
  {
    id: "d1-l2-ambiente-pcb",
    layer: "L2",
    driver: "D1",
    link: "L06",
    title: "Ambiente de diseño y fabricación de circuitos impresos - PCB",
    detail:
      "Actualizar el laboratorio de diseño electrónico (EDA/CAD, PCB) con kits de desarrollo para la fabricación de tarjetas impresas multicapa.",
    fuente: "Tabla 10 (D1)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, "Tipo de proyecto": "Modernización de Ambientes", Aliado: "Altium - Adelta" },
  },
  {
    id: "d1-l2-estacion-aoi",
    layer: "L2",
    driver: "D1",
    link: "L07",
    title: "Estación de retrabajo e inspección AOI",
    detail: "Ambiente del programa Técnico en Mantenimiento y Ensamble de Equipos Electrónicos (puntaje 57,5).",
    fuente: "Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Técnico en Mantenimiento y Ensamble de Equipos Electrónicos (839317)", Prioridad: "Media (P2)" },
  },

  // ── D2 ────────────────────────────────────────────────────────────────────
  {
    id: "d2-l2-modulo-wearable",
    layer: "L2",
    driver: "D2",
    link: "L09",
    title: "Módulo de monitoreo wearable de salud",
    detail: "Ambiente del programa Tecnólogo en Mantenimiento de Equipo Biomédico (puntaje 69,1).",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-09)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Tecnólogo en Mantenimiento de Equipo Biomédico (224206)", Prioridad: "Media (P2)" },
  },
  {
    id: "d2-l2-mantenimiento-biomedico",
    layer: "L2",
    driver: "D2",
    link: "L11",
    title: "Software de gestión de mantenimiento con módulo predictivo y analizador de seguridad eléctrica",
    detail:
      "Software de gestión de mantenimiento con módulo predictivo (puntaje 50) y analizador de seguridad eléctrica con simuladores de paciente (puntaje 42,5), ambientes del programa Tecnólogo en Mantenimiento de Equipo Biomédico.",
    fuente: "Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Tecnólogo en Mantenimiento de Equipo Biomédico (224206)", Prioridad: "Media (P2)" },
  },
  {
    id: "d2-l2-banco-bms",
    layer: "L2",
    driver: "D2",
    link: "L13",
    title: "Banco didáctico de BMS",
    detail:
      "R-02: banco didáctico de BMS en la próxima priorización y RA de gestión de baterías en el programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (6-18 meses). La capacidad actual es «Sin banco de BMS».",
    fuente: "Tabla 11 (R-02)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, "Plazo propuesto": "6-18 meses" },
  },

  // ── D3 ────────────────────────────────────────────────────────────────────
  {
    id: "d3-l2-banco-gan-sic",
    layer: "L2",
    driver: "D3",
    link: "L15",
    title: "Banco de potencia GaN/SiC con cargador de vehículo eléctrico",
    detail: "Ambiente del programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (puntaje 61,6). La capacidad actual es «Banco GaN/SiC con cargador de VE: no existe».",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-03)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (224201)", Prioridad: "Media (P2)", "Plazo propuesto": "6-24 meses" },
  },
  {
    id: "d3-l2-banco-microrredes",
    layer: "L2",
    driver: "D3",
    link: "L16",
    title: "Banco de microrredes",
    detail: "Ambiente del programa Tecnólogo en Instrumentación y Control de Procesos Industriales (puntaje 61,2).",
    fuente: "Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Tecnólogo en Instrumentación y Control de Procesos Industriales (224313)", Prioridad: "Media (P2)" },
  },
  // Numeral 6.5 (D3) y Tabla 11 (L17).
  // Fundamento: el informe la describe como capacidad que el CEET "ya" opera,
  //   por eso es un ítem L2 en horizonte "ahora".
  {
    id: "d3-l2-centros-refrigerantes",
    layer: "L2",
    driver: "D3",
    link: "L17",
    horizon: "ahora",
    horizonFundamento: "Numeral 6.5 (D3): el CEET ya opera ambos centros (capacidad instalada)",
    title: "Centro de Regeneración de Gases Refrigerantes y Centro de Entrenamiento en Gases Naturales",
    detail:
      "Capacidad instalada propia del CEET: el Centro de Regeneración de Gases Refrigerantes, orientado a la recuperación y regeneración de refrigerantes como estrategia de mitigación del impacto ambiental de estas sustancias y a la aplicación práctica de los protocolos de manejo (Montreal/Kigali), y un Centro de Entrenamiento en Gases Naturales (amoníaco y CO2), orientado a fortalecer la oferta educativa de los técnicos de refrigeración.",
    fuente: "Numeral 6.5 (D3) y Tabla 11 (L17)",
    inheritGap: false,
    meta: { ...TIPO_AMBIENTE, Estado: "Capacidad instalada" },
  },
  {
    id: "d3-l2-piloto-refrigerantes",
    layer: "L2",
    driver: "D3",
    link: "L17",
    title: "Piloto de transición a refrigerantes naturales y climatización inverter",
    detail:
      "Actualizar el entrenador didáctico de refrigeración del programa de Aire Acondicionado y Refrigeración hacia equipos inverter (VRV/VRF) y refrigerantes naturales de baja huella (R290, R744, R717), en línea con el calendario del Protocolo de Montreal/Kigali. Actualización y puesta en funcionamiento del ambiente de gases refrigerantes naturales NH3 y CO2 – Cooltraining.",
    fuente: "Tabla 10 (D3) y Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, "Tipo de proyecto": "Modernización de Ambientes / I+D+i Aplicada", Aliado: "Midea / Bitzer / MinAmbiente / UTO", Programa: "Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración (837501)" },
  },
  {
    id: "d3-l2-monitoreo-cadena-frio",
    layer: "L2",
    driver: "D3",
    link: "L17",
    title: "Monitoreo IoT de cadena de frío",
    detail: "Ambiente del programa Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración (puntaje 50).",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-04)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración (837501)", Prioridad: "Media (P2)" },
  },
  {
    id: "d3-l2-kit-diagnostico-hvacr",
    layer: "L2",
    driver: "D3",
    link: "L18",
    title: "Kit de diagnóstico de fallas HVAC&R con nodos IoT",
    detail: "Ambiente del programa Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración (puntaje 61,6).",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-05)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración (837501)", Prioridad: "Media (P2)" },
  },
  {
    id: "d3-l2-banco-mantenimiento-predictivo",
    layer: "L2",
    driver: "D3",
    link: "L20",
    title: "Banco de mantenimiento predictivo con IA/ML y monitoreo de condición con analítica ML",
    detail:
      "Banco de mantenimiento predictivo con IA/ML sobre planta piloto existente en el programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (puntaje 73,1) y monitoreo de condición con analítica ML en el programa Tecnólogo en Instrumentación y Control de Procesos Industriales (puntaje 61,6).",
    fuente: "Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Prioridad: "Alta (P1) en Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales; Media (P2) en Tecnólogo en Instrumentación y Control de Procesos Industriales" },
  },
  {
    id: "d3-l2-gateway-iiot",
    layer: "L2",
    driver: "D3",
    link: "L21",
    title: "Gateway IIoT con SCADA de nueva generación",
    detail: "Ambiente del programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (puntaje 61,6). La capacidad actual es «Gateway IIoT: no existe».",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-06)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (224201)", Prioridad: "Media (P2)" },
  },

  // ── D4 ────────────────────────────────────────────────────────────────────
  {
    id: "d4-l2-kits-hogar-inteligente",
    layer: "L2",
    driver: "D4",
    link: "L23",
    title: "Kits de hogar inteligente/IoT y kit de producto IoT de consumo",
    detail:
      "Kits de hogar inteligente/IoT para climatización residencial (Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración) y de consumo (Técnico en Electrogasodomésticos) (puntaje 85) y kit de producto IoT de consumo en el programa Tecnólogo en Desarrollo de Productos Electrónicos (puntaje 61,6).",
    fuente: "Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Prioridad: "Alta (P1) en Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración y Técnico en Electrogasodomésticos; Media (P2) en Tecnólogo en Desarrollo de Productos Electrónicos" },
  },
  {
    id: "d4-l2-ambiente-hogar-inteligente",
    layer: "L2",
    driver: "D4",
    link: "L23",
    title: "Ambiente de hogar inteligente e IoT de consumo con ciberseguridad por diseño",
    detail:
      "Implementar un ambiente de práctica con dispositivos de hogar inteligente (electrodomésticos conectados, protocolos de interoperabilidad tipo Thread) e incorporar principios de ciberseguridad por diseño y actualización OTA.",
    fuente: "Tabla 10 (D4)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, "Tipo de proyecto": "Modernización de Ambientes", Aliado: "Fabricantes de electrodomésticos conectados." },
  },
  {
    id: "d4-l2-modulo-refrigerantes",
    layer: "L2",
    driver: "D4",
    link: "L25",
    title: "Módulo de gestión y recuperación de refrigerantes",
    detail: "Ambiente del programa Técnico en Electrogasodomésticos (puntaje 73,1).",
    fuente: "Tabla 8 (ambientes por programa)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Técnico en Electrogasodomésticos (833320)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d4-l2-entrenador-electrodomesticos",
    layer: "L2",
    driver: "D4",
    link: "L22",
    title: "Entrenador de electrodomésticos inverter y gasodomésticos",
    detail: "Ambiente del programa Técnico en Electrogasodomésticos (puntaje 54,1). La capacidad actual es «parcial».",
    fuente: "Tabla 8 (ambientes por programa) y Tabla 11 (R-12)",
    inheritGap: true,
    meta: { ...TIPO_AMBIENTE, Programa: "Técnico en Electrogasodomésticos (833320)", Prioridad: "Media (P2)", "Plazo propuesto": "6-18 meses" },
  },

  // ═══ L3 — Talento & I+D+i ═════════════════════════════════════════════════
  // Tabla 8 (acciones de formación), Tabla 10 (proyectos de I+D+i), Tabla 11
  // (propuestas de cierre) y numeral 6.5 (Talento ColombIA).
  // JUICIO: cuando la Tabla 8 asigna a un programa líneas de varios
  //   direccionadores, la acción se registra una vez por direccionador con la
  //   parte del texto que cita sus líneas, y hereda el horizonte de la primera
  //   línea citada.

  // ── D1 ────────────────────────────────────────────────────────────────────
  {
    id: "d1-l3-actualizacion-224201",
    layer: "L3",
    driver: "D1",
    link: "L01",
    title: "Actualización curricular, Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales: diseño de CI e IA embebida",
    detail:
      "Incluir RA en flujos de diseño y verificación de CI (L01) y despliegue de IA embebida (L04). Cobertura actual Alta en firmware, PCB, manufactura y PLC.",
    fuente: "Tabla 8 (programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (224201)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d1-l3-actualizacion-224204",
    layer: "L3",
    driver: "D1",
    link: "L03",
    title: "Actualización curricular, Tecnólogo en Desarrollo de Productos Electrónicos: firmware",
    detail:
      "Incorporar firmware (L03). Programa virtual: inversión en licencias y laboratorios remotos.",
    fuente: "Tabla 8 (programa Tecnólogo en Desarrollo de Productos Electrónicos)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Tecnólogo en Desarrollo de Productos Electrónicos (224204)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d1-l3-actualizacion-839317",
    layer: "L3",
    driver: "D1",
    link: "L07",
    title: "Actualización curricular, Técnico en Mantenimiento y Ensamble de Equipos Electrónicos: inspección óptica automatizada",
    detail: "Inspección óptica automatizada bajo IPC-A-610 (L07).",
    fuente: "Tabla 8 (programa Técnico en Mantenimiento y Ensamble de Equipos Electrónicos)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Técnico en Mantenimiento y Ensamble de Equipos Electrónicos (839317)", Prioridad: "Media (P2)" },
  },
  {
    id: "d1-l3-instructores",
    layer: "L3",
    driver: "D1",
    link: "L04",
    title: "Capacitación de instructores: IA embebida",
    detail: INSTRUCTORES_DETAIL,
    fuente: "Tabla 8 (instructores del área de Electrónica)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Prioridad: "Alta (P1)" },
  },

  // ── D2 ────────────────────────────────────────────────────────────────────
  {
    id: "d2-l3-actualizacion-224206",
    layer: "L3",
    driver: "D2",
    link: "L09",
    title: "Actualización curricular, Tecnólogo en Mantenimiento de Equipo Biomédico: monitoreo portable y mantenimiento predictivo biomédico",
    detail:
      "Monitoreo portable e IoMT (L09), ensayos de seguridad eléctrica IEC 62353 / IEC 60601-1 conforme a la Res. 184 de 2024 y mantenimiento predictivo biomédico (L11).",
    fuente: "Tabla 8 (programa Tecnólogo en Mantenimiento de Equipo Biomédico)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Tecnólogo en Mantenimiento de Equipo Biomédico (224206)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d2-l3-actualizacion-224201-baterias",
    layer: "L3",
    driver: "D2",
    link: "L13",
    title: "Actualización curricular, Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales: gestión de baterías",
    detail: "Incluir RA en gestión de baterías (L13).",
    fuente: "Tabla 8 (programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (224201)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d2-l3-semillero-biomedica",
    layer: "L3",
    driver: "D2",
    link: "L09",
    title: "Semillero de electrónica biomédica y monitoreo wearable de salud",
    detail:
      "Desarrollar prototipos de monitoreo wearable de salud (signos vitales) articulados con el programa de Mantenimiento de Equipo Biomédico, incorporando el marco de tecnovigilancia colombiano (Res. 4816/2008, Decreto 4725/2005). Uso de capacidad instalada en los Laboratorios de Servicios Unificados – LSU para la consolidación de competencias en seguridad eléctrica y compatibilidad electromagnética bajo normas IEC.",
    fuente: "Tabla 10 (D2)",
    inheritGap: true,
    meta: { Tipo: "proyecto", "Tipo de proyecto": "I+D+i Aplicada (Semillero / SENNOVA)", Aliado: "Instituciones de salud regionales / fabricantes de dispositivos biomédicos" },
  },
  {
    id: "d2-l3-curso-vehicular",
    layer: "L3",
    driver: "D2",
    link: "L12",
    title: "Curso complementario de electrónica vehicular",
    detail:
      "R-10: curso complementario de electrónica vehicular (fusión de sensores, ISO 26262) con aliados del sector automotor (12-24 meses). La línea no tiene cobertura en ninguno de los 7 programas.",
    fuente: "Tabla 11 (R-10)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, "Plazo propuesto": "12-24 meses" },
  },
  {
    id: "d2-l3-semillero-avionica",
    layer: "L3",
    driver: "D2",
    link: "L14",
    title: "Semillero de aviónica y sistemas no tripulados",
    detail:
      "R-11: semillero de aviónica y sistemas no tripulados articulado con el área de Telecomunicaciones (12-24 meses). La línea no tiene cobertura en ninguno de los 7 programas.",
    fuente: "Tabla 11 (R-11)",
    inheritGap: true,
    meta: { Tipo: "proyecto", "Plazo propuesto": "12-24 meses" },
  },

  // ── D3 ────────────────────────────────────────────────────────────────────
  {
    id: "d3-l3-actualizacion-224201",
    layer: "L3",
    driver: "D3",
    link: "L21",
    title: "Actualización curricular, Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales: IIoT, ciberseguridad OT y mantenimiento predictivo",
    detail: "Incluir RA en IIoT y ciberseguridad OT (L21) y mantenimiento predictivo (L20).",
    fuente: "Tabla 8 (programa Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Tecnólogo en Desarrollo de Sistemas Electrónicos Industriales (224201)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d3-l3-actualizacion-224313",
    layer: "L3",
    driver: "D3",
    link: "L20",
    title: "Actualización curricular, Tecnólogo en Instrumentación y Control de Procesos Industriales: analítica predictiva y ciberseguridad OT",
    detail: "Analítica predictiva con IA/ML sobre los lazos existentes (L20) y ciberseguridad OT (L21).",
    fuente: "Tabla 8 (programa Tecnólogo en Instrumentación y Control de Procesos Industriales)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Tecnólogo en Instrumentación y Control de Procesos Industriales (224313)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d3-l3-actualizacion-837501",
    layer: "L3",
    driver: "D3",
    link: "L17",
    title: "Actualización curricular, Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración: refrigerantes naturales y diagnóstico con IoT",
    detail:
      "Refrigerantes inflamables (R-290) y CO2 transcrítico, electrónica inverter y diagnóstico con IoT (L17, L18), aprovechando el Centro de Regeneración de Gases Refrigerantes y el Centro de Entrenamiento en Gases Naturales.",
    fuente: "Tabla 8 (programa Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Técnico en Mantenimiento de Equipos de Aire Acondicionado y Refrigeración (837501)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d3-l3-instructores",
    layer: "L3",
    driver: "D3",
    link: "L17",
    title: "Capacitación de instructores: refrigerantes, banda prohibida amplia y ciberseguridad OT",
    detail: INSTRUCTORES_DETAIL,
    fuente: "Tabla 8 (instructores del área de Electrónica)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Prioridad: "Alta (P1)" },
  },
  {
    id: "d3-l3-lab-mantenimiento-predictivo",
    layer: "L3",
    driver: "D3",
    link: "L20",
    title: "Laboratorio de mantenimiento predictivo con IA/ML sobre plataformas IIoT",
    detail:
      "Diseñar un ambiente de aprendizaje donde los aprendices entrenen modelos de mantenimiento predictivo (ML) y modernicen prácticas de SCADA sobre datasets reales de planta.",
    fuente: "Tabla 10 (D3)",
    inheritGap: true,
    meta: { Tipo: "proyecto", "Tipo de proyecto": "I+D+i Aplicada (SENNOVA)", Aliado: "Rockwell Automation / C4IR Medellín" },
  },
  // Numeral 6.5 (D3): Talento ColombIA.
  // Fundamento: el informe fecha el anuncio (13 de octubre de 2026) y lo
  //   califica de "vía de articulación institucional inmediata".
  {
    id: "d3-l3-talento-colombia",
    layer: "L3",
    driver: "D3",
    link: "L20",
    horizon: "ahora",
    horizonFundamento: "Numeral 6.5 (D3): anuncio del 13 de octubre de 2026, «vía de articulación institucional inmediata»",
    title: "Talento ColombIA: becas de IA de Google y Career Launchpad (SENA)",
    detail:
      "15.000 becas para el Certificado Profesional de Inteligencia Artificial de Google y acceso a Google Career Launchpad (formación en IA y computación en la nube), gestionado por el SENA. Permite canalizar aprendices hacia estas rutas de certificación gratuitas mientras se desarrolla la oferta formativa propia en IA/ML de los programas D1/D3.",
    fuente: "Numeral 6.5 (D3)",
    inheritGap: false,
    meta: { ...TIPO_FORMACION },
  },

  // ── D4 ────────────────────────────────────────────────────────────────────
  {
    id: "d4-l3-actualizacion-224204",
    layer: "L3",
    driver: "D4",
    link: "L23",
    title: "Actualización curricular, Tecnólogo en Desarrollo de Productos Electrónicos: producto IoT seguro",
    detail: "Producto IoT seguro con ciberseguridad por diseño (L23, L24).",
    fuente: "Tabla 8 (programa Tecnólogo en Desarrollo de Productos Electrónicos)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Tecnólogo en Desarrollo de Productos Electrónicos (224204)", Prioridad: "Alta (P1)" },
  },
  {
    id: "d4-l3-actualizacion-839317",
    layer: "L3",
    driver: "D4",
    link: "L25",
    title: "Actualización curricular, Técnico en Mantenimiento y Ensamble de Equipos Electrónicos: reparabilidad de producto",
    detail: "Reparabilidad de producto (L25).",
    fuente: "Tabla 8 (programa Técnico en Mantenimiento y Ensamble de Equipos Electrónicos)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Técnico en Mantenimiento y Ensamble de Equipos Electrónicos (839317)", Prioridad: "Media (P2)" },
  },
  {
    id: "d4-l3-actualizacion-833320",
    layer: "L3",
    driver: "D4",
    link: "L22",
    title: "Actualización curricular, Técnico en Electrogasodomésticos: inverter, gasodomésticos y conectividad",
    detail: "Electrónica inverter, encendido electrónico y detección de fugas, y conectividad del electrodoméstico (L22, L23).",
    fuente: "Tabla 8 (programa Técnico en Electrogasodomésticos)",
    inheritGap: true,
    meta: { ...TIPO_FORMACION, Programa: "Técnico en Electrogasodomésticos (833320)", Prioridad: "Alta (P1)" },
  },

  // ═══ L4 — Alianzas ════════════════════════════════════════════════════════
  // Tabla 9 (mapa de potenciales aliados) y Tabla 10 (aliado potencial de cada
  // proyecto). El informe las propone y no documenta convenios vigentes; las
  // alianzas no llevan brecha. JUICIO: cuando la Tabla 9 asigna una entidad a
  // dos direccionadores (D1/D3, D3/D4), se registra en cada uno y se vincula a
  // la línea de ese direccionador que su texto menciona.
  {
    id: "d1-l4-riscv-international",
    layer: "L4",
    driver: "D1",
    link: "L01",
    title: "RISC-V International",
    detail:
      "Arquitecturas abiertas de semiconductores (D1); 129 millones de chips RISC-V proyectados en IA de borde para 2030 (ABI Research, 2024). Alianza sugerida: membresía académica / acceso a especificaciones y currícula abierta.",
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Consorcio", "País / Origen": "Global" },
  },
  {
    id: "d1-l4-minciencias",
    layer: "L4",
    driver: "D1",
    link: "L01",
    title: "Minciencias / CIDEI",
    detail: MINCIENCIAS_DETAIL,
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Gobierno / cofinanciador", "País / Origen": "Colombia" },
  },
  {
    id: "d1-l4-c4ir",
    layer: "L4",
    driver: "D1",
    link: "L04",
    title: "Centro de la Cuarta Revolución Industrial (C4IR) Medellín",
    detail: C4IR_DETAIL,
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Centro de innovación", "País / Origen": "Colombia" },
  },
  {
    id: "d1-l4-altium-adelta",
    layer: "L4",
    driver: "D1",
    link: "L06",
    title: "Altium - Adelta",
    detail: "Aliado potencial del proyecto «Ambiente de diseño y fabricación de circuitos impresos - PCB» (L06, L07).",
    fuente: "Tabla 10 (D1)",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA },
  },
  {
    id: "d2-l4-salud-biomedicos",
    layer: "L4",
    driver: "D2",
    link: "L09",
    title: "Instituciones de salud regionales / fabricantes de dispositivos biomédicos",
    detail:
      "Aliados potenciales del semillero de electrónica biomédica y monitoreo wearable de salud (L09, L11).",
    fuente: "Tabla 10 (D2)",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA },
  },
  {
    id: "d3-l4-rockwell",
    layer: "L4",
    driver: "D3",
    link: "L20",
    title: "Rockwell Automation",
    detail:
      "Referente en encuesta de adopción de IA/ML industrial citada en D3: el 95 % de los fabricantes invierte o planea invertir en IA/ML (Rockwell Automation, 2025). Alianza sugerida: certificaciones / co-creación de contenidos IIoT-IA.",
    fuente: "Tabla 9 y Tabla 10 (D3)",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Empresa", "País / Origen": "EE. UU." },
  },
  {
    id: "d3-l4-c4ir",
    layer: "L4",
    driver: "D3",
    link: "L20",
    title: "Centro de la Cuarta Revolución Industrial (C4IR) Medellín",
    detail: C4IR_DETAIL,
    fuente: "Tabla 9 y Tabla 10 (D3)",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Centro de innovación", "País / Origen": "Colombia" },
  },
  {
    id: "d3-l4-minciencias",
    layer: "L4",
    driver: "D3",
    link: "L15",
    title: "Minciencias / CIDEI",
    detail: MINCIENCIAS_DETAIL,
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Gobierno / cofinanciador", "País / Origen": "Colombia" },
  },
  {
    id: "d3-l4-ashrae-iec",
    layer: "L4",
    driver: "D3",
    link: "L17",
    title: "ASHRAE / IEC",
    detail:
      "Normas técnicas citadas en los programas de climatización (D3) para instalación y eficiencia energética de sistemas HVACR. Alianza sugerida: actualización normativa curricular / certificación técnica.",
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Organismo normativo", "País / Origen": "Global" },
  },
  {
    id: "d3-l4-minambiente",
    layer: "L4",
    driver: "D3",
    link: "L17",
    title: "Ministerio de Ambiente y Desarrollo Sostenible (MinAmbiente)",
    detail: MINAMBIENTE_DETAIL,
    fuente: "Tabla 9 y Tabla 10 (D3)",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Gobierno", "País / Origen": "Colombia" },
  },
  {
    id: "d3-l4-midea-bitzer-uto",
    layer: "L4",
    driver: "D3",
    link: "L17",
    title: "Midea / Bitzer / UTO (aliados potenciales del piloto de refrigerantes naturales e inverter)",
    detail:
      "Aliados potenciales del proyecto «Piloto de transición a refrigerantes naturales y climatización inverter» (L17, L18), junto con MinAmbiente.",
    fuente: "Tabla 10 (D3)",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA },
  },
  // Tabla 9: ICONTEC referido en programas de climatización → D3 (JUICIO).
  {
    id: "d3-l4-icontec",
    layer: "L4",
    driver: "D3",
    link: "L17",
    title: "ICONTEC",
    detail:
      "Normalización técnica nacional referida en varios programas de formación del área (p. ej. instalación de sistemas de climatización). Alianza sugerida: actualización de normas técnicas colombianas aplicables al currículo; convenio vigente por confirmar.",
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Organismo de normalización", "País / Origen": "Colombia", Estado: "Convenio vigente por confirmar" },
  },
  {
    id: "d4-l4-fabricantes",
    layer: "L4",
    driver: "D4",
    link: "L22",
    title: "Fabricantes de climatización inverter y electrodomésticos conectados",
    detail:
      "Daikin, Midea, Mitsubishi Electric, LG, Samsung, Whirlpool y Bosch: líderes del mercado de climatización inverter y electrodomésticos conectados citados en D4. Alianza sugerida: donación de equipos / entrenadores didácticos / certificación técnica de servicio.",
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Fabricantes", "País / Origen": "Japón / China / Corea del Sur / EE. UU. / Alemania" },
  },
  {
    id: "d4-l4-fabricantes-hogar-conectado",
    layer: "L4",
    driver: "D4",
    link: "L23",
    title: "Fabricantes de electrodomésticos conectados (aliados potenciales del ambiente de hogar inteligente)",
    detail:
      "Aliados potenciales del proyecto «Ambiente de hogar inteligente e IoT de consumo con ciberseguridad por diseño» (L23, L24).",
    fuente: "Tabla 10 (D4)",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA },
  },
  {
    id: "d4-l4-minambiente",
    layer: "L4",
    driver: "D4",
    link: "L22",
    title: "Ministerio de Ambiente y Desarrollo Sostenible (MinAmbiente)",
    detail: MINAMBIENTE_DETAIL,
    fuente: "Tabla 9",
    inheritGap: false,
    meta: { ...TIPO_ALIANZA, "Tipo de aliado": "Gobierno", "País / Origen": "Colombia" },
  },
];

/**
 * Construye el TrajectoryDataset para el mapa de trayectoria de Electrónica.
 *
 * Capa L1 — Tecnologías: derivada de TODOS los ítems de TECHNOLOGIES.
 * Capas L2/L3/L4 — Infraestructura, Talento & I+D+i, Alianzas: ítems
 * transcritos del informe (SUPPORT_ITEMS); el horizonte y la brecha se heredan
 * de la línea tecnológica vinculada. Donde un direccionador no tiene ítems en
 * una capa, el motor renderiza su estado vacío nativo.
 */
export function buildElectronicaTrajectory(): TrajectoryDataset {
  const items: TrajectoryItem[] = [];

  // ── L1: Tecnologías (todos los direccionadores) ───────────────────────────
  // Fuente: TECHNOLOGIES de radar-data.ts. El horizonte se toma como el final de la Tabla 7 con el
  // helper horizonOf(). La brecha es la que declara la
  // narrativa de la línea ("IMPLICACIÓN CEET").
  for (const tech of TECHNOLOGIES) {
    items.push({
      id: `tech-${tech.code}`,
      layer: "L1",
      driver: `D${tech.sector + 1}`,
      horizon: horizonOf(tech),
      // Título corto curado (el mismo del radar); el nombre completo de la
      // línea se conserva en meta para el panel de detalle.
      title: techShortLabel(tech),
      detail: tech.desc,
      metric: { label: "TRL", value: tech.trl },
      gap: gapFromTendencias(tech.tendencias),
      relatedIds: [],
      source: "Radar tecnológico — Electrónica CEET",
      meta: { Código: tech.code, Línea: tech.name, Tipo: "tecnologia" },
    });
  }

  // ── L2–L4: ítems transcritos del informe ─────────────────────────────────
  for (const spec of SUPPORT_ITEMS) {
    const tech = findTech(spec.link);
    const inherited = horizonOf(tech);
    const horizon = spec.horizon ?? inherited;
    items.push({
      id: spec.id,
      layer: spec.layer,
      driver: spec.driver,
      horizon,
      title: spec.title,
      detail: spec.detail,
      gap: spec.inheritGap ? gapFromTendencias(tech.tendencias) : undefined,
      relatedIds: [`tech-${spec.link}`],
      source: `${FUENTE_GOR}, ${spec.fuente}`,
      meta: {
        ...spec.meta,
        "Línea vinculada": `${spec.link} — ${techShortLabel(tech)}`,
        Fundamento: spec.horizonFundamento
          ? `Horizonte explícito: ${spec.horizonFundamento}`
          : `Horizonte heredado de la línea ${spec.link} (${tech.horizon})`,
      },
    });
  }

  return { items };
}
