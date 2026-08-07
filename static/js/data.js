/** Datos demo + store en memoria/localStorage (sin backend). */

export const HOLD_TTL_SECONDS = 10 * 60;
const STORAGE_KEY = "nocturna_state_v1";

const ZONES = [
  {
    id: 1,
    code: "ESCENARIO",
    name: "Escenario",
    description: "DJ / escenario principal (sin mesas)",
    color_hex: "#9B2226",
    svg_path: JSON.stringify([
      [280, 24],
      [920, 24],
      [920, 108],
      [280, 108],
    ]),
    sort_order: 1,
  },
  {
    id: 2,
    code: "VIP",
    name: "Zona VIP",
    description: "Mesas premium con vista a pista",
    color_hex: "#C9A227",
    svg_path: JSON.stringify([
      [40, 128],
      [360, 128],
      [360, 488],
      [40, 488],
    ]),
    sort_order: 2,
  },
  {
    id: 3,
    code: "PISTA",
    name: "Pista",
    description: "Mesas alrededor de la pista de baile",
    color_hex: "#1B6CA8",
    svg_path: JSON.stringify([
      [380, 128],
      [820, 128],
      [820, 488],
      [380, 488],
    ]),
    sort_order: 3,
  },
  {
    id: 4,
    code: "BARRA",
    name: "Barra",
    description: "Mesas altas junto a la barra",
    color_hex: "#2D6A4F",
    svg_path: JSON.stringify([
      [840, 128],
      [1160, 128],
      [1160, 488],
      [840, 488],
    ]),
    sort_order: 4,
  },
  {
    id: 5,
    code: "BANOS",
    name: "Baños",
    description: "Servicios / baños",
    color_hex: "#5C6B7A",
    svg_path: JSON.stringify([
      [40, 508],
      [360, 508],
      [360, 756],
      [40, 756],
    ]),
    sort_order: 5,
  },
  {
    id: 6,
    code: "HALL",
    name: "Vestíbulo",
    description: "Hall de acceso y circulación",
    color_hex: "#6B5B95",
    svg_path: JSON.stringify([
      [380, 508],
      [820, 508],
      [820, 756],
      [380, 756],
    ]),
    sort_order: 6,
  },
  {
    id: 7,
    code: "SALIDA",
    name: "Salida",
    description: "Entrada / salida principal",
    color_hex: "#D97706",
    svg_path: JSON.stringify([
      [840, 508],
      [1160, 508],
      [1160, 756],
      [840, 756],
    ]),
    sort_order: 7,
  },
];

const ZONE_BY_CODE = Object.fromEntries(ZONES.map((z) => [z.code, z]));

/** numero, zona, capacidad, consumo_min, x, y */
const TABLE_SEED = [
  ["V1", "VIP", 4, 120, 90, 180],
  ["V2", "VIP", 4, 120, 170, 180],
  ["V3", "VIP", 6, 180, 250, 180],
  ["V4", "VIP", 6, 180, 90, 270],
  ["V5", "VIP", 8, 250, 170, 270],
  ["V6", "VIP", 6, 180, 250, 270],
  ["V7", "VIP", 4, 140, 90, 360],
  ["V8", "VIP", 10, 320, 170, 360],
  ["V9", "VIP", 8, 280, 250, 360],
  ["P1", "PISTA", 4, 80, 380, 180],
  ["P2", "PISTA", 4, 80, 470, 170],
  ["P3", "PISTA", 4, 80, 560, 170],
  ["P4", "PISTA", 4, 80, 650, 170],
  ["P5", "PISTA", 6, 100, 740, 180],
  ["P6", "PISTA", 4, 80, 380, 270],
  ["P7", "PISTA", 6, 100, 740, 270],
  ["P8", "PISTA", 4, 80, 380, 360],
  ["P9", "PISTA", 6, 100, 740, 360],
  ["P10", "PISTA", 4, 80, 380, 450],
  ["P11", "PISTA", 4, 85, 470, 460],
  ["P12", "PISTA", 4, 85, 560, 460],
  ["P13", "PISTA", 4, 85, 650, 460],
  ["P14", "PISTA", 6, 110, 740, 450],
  ["P15", "PISTA", 8, 140, 470, 320],
  ["B1", "BARRA", 2, 40, 970, 180],
  ["B2", "BARRA", 2, 40, 1070, 180],
  ["B3", "BARRA", 3, 50, 970, 270],
  ["B4", "BARRA", 3, 50, 1070, 270],
  ["B5", "BARRA", 4, 60, 970, 360],
  ["B6", "BARRA", 4, 60, 1070, 360],
  ["B7", "BARRA", 2, 45, 970, 450],
  ["B8", "BARRA", 4, 70, 1070, 450],
];

const BASE_TABLES = TABLE_SEED.map(([numero, zcode, cap, minimo, x, y], i) => ({
  id: i + 1,
  numero_mesa: numero,
  zona_id: ZONE_BY_CODE[zcode].id,
  zona_code: zcode,
  capacidad_personas: cap,
  consumo_minimo: String(minimo.toFixed(2)),
  estado: "DISPONIBLE",
  pos_x: x,
  pos_y: y,
  hold_expires_at: null,
  hold_token: null,
}));

export const PACKAGES = [
  {
    id: 1,
    name: "Paquete Inicial",
    description: "Ideal para grupos pequeños: entradas y crédito de consumo.",
    price: "120.00",
    entradas_incluidas: 4,
    credito_consumo: "60.00",
    botellas_iniciales: JSON.stringify([{ name: "Vodka de la casa", qty: 1 }]),
    zone_codes: "PISTA,BARRA",
    is_active: true,
  },
  {
    id: 2,
    name: "Noche VIP",
    description: "Experiencia premium con botella y champagne incluidos.",
    price: "350.00",
    entradas_incluidas: 6,
    credito_consumo: "150.00",
    botellas_iniciales: JSON.stringify([
      { name: "Champagne", qty: 1 },
      { name: "Vodka premium", qty: 1 },
    ]),
    zone_codes: "VIP",
    is_active: true,
  },
  {
    id: 3,
    name: "Pista Completa",
    description: "Máximo disfrute en pista con botellas y entradas.",
    price: "220.00",
    entradas_incluidas: 8,
    credito_consumo: "100.00",
    botellas_iniciales: JSON.stringify([{ name: "Ron premium", qty: 2 }]),
    zone_codes: "PISTA",
    is_active: true,
  },
  {
    id: 4,
    name: "Promo Medianoche",
    description: "Descuento especial después de las 00:00. Cupos limitados.",
    price: "90.00",
    entradas_incluidas: 2,
    credito_consumo: "40.00",
    botellas_iniciales: JSON.stringify([{ name: "Shot de bienvenida", qty: 2 }]),
    zone_codes: "BARRA,PISTA",
    is_active: true,
  },
];

function loadPersisted() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function savePersisted(state) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      tables: state.tables.map((t) => ({
        id: t.id,
        estado: t.estado,
        hold_token: t.hold_token,
        hold_expires_at: t.hold_expires_at,
      })),
      reservations: state.reservations,
    })
  );
}

function mergeTables(saved) {
  const byId = new Map((saved?.tables || []).map((t) => [t.id, t]));
  return BASE_TABLES.map((base) => {
    const s = byId.get(base.id);
    if (!s) return { ...base };
    return {
      ...base,
      estado: s.estado || base.estado,
      hold_token: s.hold_token ?? null,
      hold_expires_at: s.hold_expires_at ?? null,
    };
  });
}

function createState() {
  const saved = loadPersisted();
  return {
    tables: mergeTables(saved),
    reservations: Array.isArray(saved?.reservations) ? saved.reservations : [],
  };
}

const state = createState();

function expireHolds() {
  const now = Date.now();
  let changed = false;
  for (const t of state.tables) {
    if (t.estado !== "BLOQUEADA_TEMPORAL") continue;
    if (!t.hold_expires_at || new Date(t.hold_expires_at).getTime() <= now) {
      t.estado = "DISPONIBLE";
      t.hold_token = null;
      t.hold_expires_at = null;
      changed = true;
    }
  }
  if (changed) savePersisted(state);
}

function findTable(id) {
  return state.tables.find((t) => t.id === Number(id));
}

export function getLayout() {
  expireHolds();
  return {
    zones: ZONES.map((z) => ({ ...z })),
    tables: state.tables.map((t) => ({ ...t })),
    canvas: { width: 1200, height: 800 },
  };
}

export function getPackages() {
  return PACKAGES.filter((p) => p.is_active).map((p) => ({ ...p }));
}

export function holdTable(tableId, sessionToken) {
  expireHolds();
  const table = findTable(tableId);
  if (!table) throw new Error("Mesa no encontrada");
  if (table.estado === "RESERVADA" || table.estado === "OCUPADA") {
    throw new Error("La mesa no está disponible");
  }
  if (
    table.estado === "BLOQUEADA_TEMPORAL" &&
    table.hold_token &&
    table.hold_token !== sessionToken
  ) {
    throw new Error("La mesa está bloqueada por otra sesión");
  }

  const expires = new Date(Date.now() + HOLD_TTL_SECONDS * 1000).toISOString();
  table.estado = "BLOQUEADA_TEMPORAL";
  table.hold_token = sessionToken;
  table.hold_expires_at = expires;
  savePersisted(state);

  return {
    success: true,
    table_id: table.id,
    estado: table.estado,
    hold_token: sessionToken,
    hold_expires_at: expires,
    ttl_seconds: HOLD_TTL_SECONDS,
    message: "Mesa bloqueada temporalmente",
  };
}

export function releaseTable(tableId, sessionToken) {
  expireHolds();
  const table = findTable(tableId);
  if (!table) throw new Error("Mesa no encontrada");
  if (table.hold_token && table.hold_token !== sessionToken) {
    throw new Error("No puedes liberar el bloqueo de otra sesión");
  }
  table.estado = "DISPONIBLE";
  table.hold_token = null;
  table.hold_expires_at = null;
  savePersisted(state);
  return { success: true, table_id: table.id, message: "Mesa liberada" };
}

export function confirmReservation({
  table_id,
  hold_token,
  package_id,
  party_size,
  holder_name,
  holder_email,
  holder_phone,
  age_confirmed,
}) {
  expireHolds();
  const table = findTable(table_id);
  if (!table) throw new Error("Mesa no encontrada");
  if (table.estado !== "BLOQUEADA_TEMPORAL" || table.hold_token !== hold_token) {
    throw new Error("Debes bloquear la mesa antes de confirmar");
  }
  if (!age_confirmed) throw new Error("Debes confirmar ser mayor de edad");

  const pkg = package_id ? PACKAGES.find((p) => p.id === Number(package_id)) : null;
  const min = Number(table.consumo_minimo);
  const pkgPrice = pkg ? Number(pkg.price) : 0;
  const total = Math.max(min, pkgPrice).toFixed(2);
  const code = `RSV-${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;

  const reservation = {
    id: state.reservations.length + 1,
    code,
    table_id: table.id,
    package_id: pkg?.id ?? null,
    status: "CONFIRMED",
    party_size: Number(party_size) || table.capacidad_personas,
    total_amount: total,
    holder_name,
    holder_email,
    holder_phone: holder_phone || null,
    hold_expires_at: null,
    created_at: new Date().toISOString(),
  };

  state.reservations.push(reservation);
  table.estado = "RESERVADA";
  table.hold_token = null;
  table.hold_expires_at = null;
  savePersisted(state);

  return reservation;
}

/** Restaura mesas a disponible (útil en demo). */
export function resetDemoState() {
  state.tables = BASE_TABLES.map((t) => ({ ...t }));
  state.reservations = [];
  savePersisted(state);
  return getLayout();
}
