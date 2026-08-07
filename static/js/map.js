const STATUS_COLOR = {
  DISPONIBLE: "#4ad39a",
  BLOQUEADA_TEMPORAL: "#f0a500",
  RESERVADA: "#8b7cf7",
  OCUPADA: "#5a5a5a",
};

const STATUS_LABEL = {
  DISPONIBLE: "Disponible",
  BLOQUEADA_TEMPORAL: "Bloqueada",
  RESERVADA: "Reservada",
  OCUPADA: "Ocupada",
};

const AMENITY_ZONES = new Set(["ESCENARIO", "BANOS", "SALIDA", "BAÑOS", "HALL"]);

const TABLE_SCALE = {
  topR: 22,
  innerR: 11,
  chairDist: 34,
  chairW: 14,
  chairH: 9,
  badgeX: 24,
  badgeY: -24,
  holdR: 42,
};

const ZONE_CONTENT = {
  ESCENARIO: { layout: "strip", title: "ESCENARIO", subtitle: "DJ en vivo", icon: "stage" },
  VIP: { layout: "stack", title: "VIP", subtitle: "Mesas premium", icon: "vip" },
  PISTA: { layout: "stack", title: "PISTA", subtitle: "Dance floor", icon: "dance" },
  BARRA: { layout: "stack", title: "BARRA", subtitle: "Mesas altas", icon: "bar" },
  BANOS: { layout: "amenity", title: "BAÑOS", subtitle: "Servicios", icon: "restroom" },
  BAÑOS: { layout: "amenity", title: "BAÑOS", subtitle: "Servicios", icon: "restroom" },
  HALL: { layout: "amenity", title: "VESTÍBULO", subtitle: "Acceso y circulación", icon: "hall" },
  SALIDA: { layout: "amenity", title: "SALIDA", subtitle: "Entrada principal", icon: "exit" },
};

const sessionToken =
  localStorage.getItem("session_token") ||
  (() => {
    const t = crypto.randomUUID();
    localStorage.setItem("session_token", t);
    return t;
  })();

let layout = null;
let selected = null;
let hold = null;
let countdownId = null;
let packages = [];
let selectedPackageId = null;
let activeZoneCode = null;

const zoneFocus = document.getElementById("zoneFocus");
const overviewZones = document.getElementById("overviewZones");
const overviewAmenities = document.getElementById("overviewAmenities");
const overviewTables = document.getElementById("overviewTables");
const overviewLabels = document.getElementById("overviewLabels");
const overviewButtons = document.getElementById("overviewButtons");
const overviewLegend = document.getElementById("overviewLegend");
const zonesLayer = document.getElementById("zonesLayer");
const amenitiesLayer = document.getElementById("amenitiesLayer");
const tablesLayer = document.getElementById("tablesLayer");
const labelsLayer = document.getElementById("labelsLayer");
const legend = document.getElementById("legend");
const sheet = document.getElementById("detailSheet");
const sheetTitle = document.getElementById("sheetTitle");
const sheetMeta = document.getElementById("sheetMeta");
const sheetStatus = document.getElementById("sheetStatus");
const sheetMsg = document.getElementById("sheetMsg");
const btnHold = document.getElementById("btnHold");
const btnRelease = document.getElementById("btnRelease");
const checkoutForm = document.getElementById("checkoutForm");
const packageSelect = document.getElementById("packageSelect");
const partySizeLabel = document.getElementById("partySizeLabel");
const partySizeInput = document.getElementById("partySizeInput");
const holdTimer = document.getElementById("holdTimer");
const holdCountdown = document.getElementById("holdCountdown");
const packagesModal = document.getElementById("packagesModal");
const packagesGrid = document.getElementById("packagesGrid");
const promoToast = document.getElementById("promoToast");
const pkgDot = document.getElementById("pkgDot");
const focusTitle = document.getElementById("focusTitle");
const focusEyebrow = document.getElementById("focusEyebrow");
const focusMeta = document.getElementById("focusMeta");
const focusIcon = document.getElementById("focusIcon");
const focusSub = document.getElementById("focusSub");

const svgNS = "http://www.w3.org/2000/svg";

function el(tag, attrs = {}, ...children) {
  const node = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child == null) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data.detail;
    const msg = Array.isArray(detail)
      ? detail.map((d) => d.msg).join(", ")
      : detail || data.message || res.statusText;
    throw new Error(msg);
  }
  return data;
}

function zoneName(code) {
  return layout?.zones?.find((z) => z.code === code)?.name || code;
}

function tablesInZone(code) {
  return (layout?.tables || []).filter((t) => t.zona_code === code);
}

function zoneStats(code) {
  const tables = tablesInZone(code);
  return {
    total: tables.length,
    available: tables.filter((t) => t.estado === "DISPONIBLE").length,
  };
}

function naturalTableKey(numero) {
  const m = String(numero).match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return [numero, 0];
  return [m[1], Number(m[2])];
}

function sortTables(tables) {
  return [...tables].sort((a, b) => {
    const [pa, na] = naturalTableKey(a.numero_mesa);
    const [pb, nb] = naturalTableKey(b.numero_mesa);
    if (pa !== pb) return pa.localeCompare(pb);
    return na - nb;
  });
}

function parsePath(svgPath) {
  try {
    return JSON.parse(svgPath || "[]")
      .map(([x, y]) => `${x},${y}`)
      .join(" ");
  } catch {
    return "";
  }
}

function zoneBounds(svgPath) {
  try {
    const pts = JSON.parse(svgPath || "[]");
    if (!pts.length) return null;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  } catch {
    return null;
  }
}

function zoneCenter(z) {
  const b = zoneBounds(z.svg_path);
  if (!b) return { x: 0, y: 0, w: 0, h: 0 };
  return {
    x: (b.minX + b.maxX) / 2,
    y: (b.minY + b.maxY) / 2,
    w: b.maxX - b.minX,
    h: b.maxY - b.minY,
    ...b,
  };
}

function chairPositions(capacidad) {
  const n = Math.max(2, Math.min(capacidad, 10));
  const chairs = [];
  for (let i = 0; i < n; i++) {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    chairs.push({ angle, x: Math.cos(angle), y: Math.sin(angle) });
  }
  return chairs;
}

/* ── Iconos de zona ─────────────────────────────── */

function iconVip(x, y, color) {
  const g = el("g", { transform: `translate(${x},${y})` });
  g.append(
    el("circle", { cx: 0, cy: 0, r: 26, fill: "rgba(0,0,0,0.4)", stroke: color, "stroke-width": 1.5 }),
    el("path", { d: "M-13,5 L-9,-8 L-3,1 L0,-11 L3,1 L9,-8 L13,5 Z", fill: color }),
    el("rect", { x: -13, y: 5, width: 26, height: 4.5, rx: 1, fill: color })
  );
  return g;
}

function iconDance(x, y, color) {
  const g = el("g", { transform: `translate(${x},${y})` });
  g.append(
    el("circle", { cx: 0, cy: 0, r: 26, fill: "rgba(0,0,0,0.4)", stroke: color, "stroke-width": 1.5 }),
    el("circle", { cx: -6, cy: 7, r: 6.5, fill: "none", stroke: color, "stroke-width": 2 }),
    el("circle", { cx: 8, cy: 3, r: 5, fill: "none", stroke: color, "stroke-width": 2 }),
    el("path", { d: "M0.5,-11 v18 M14.5,-13 v15", stroke: color, "stroke-width": 2, "stroke-linecap": "round" }),
    el("path", { d: "M0.5,-11 q7,-4 14,-2", fill: "none", stroke: color, "stroke-width": 2 })
  );
  return g;
}

function iconBar(x, y, color) {
  const g = el("g", { transform: `translate(${x},${y})` });
  g.append(
    el("circle", { cx: 0, cy: 0, r: 26, fill: "rgba(0,0,0,0.4)", stroke: color, "stroke-width": 1.5 }),
    el("path", {
      d: "M-9,-9 h18 l-3,9 h-12 z M0,0 v11 M-6,13 h12",
      fill: "none",
      stroke: color,
      "stroke-width": 2,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }),
    el("circle", { cx: -2, cy: -4, r: 1.4, fill: color }),
    el("circle", { cx: 3, cy: -2, r: 1.1, fill: color })
  );
  return g;
}

function iconStage(x, y, color) {
  const g = el("g", { transform: `translate(${x},${y})` });
  g.append(
    el("rect", { x: -34, y: -13, width: 68, height: 26, rx: 8, fill: "rgba(0,0,0,0.45)", stroke: color, "stroke-width": 1.4 }),
    el("circle", { cx: -16, cy: 0, r: 5.5, fill: "none", stroke: color, "stroke-width": 1.5 }),
    el("circle", { cx: -16, cy: 0, r: 2.2, fill: color }),
    el("circle", { cx: 16, cy: 0, r: 5.5, fill: "none", stroke: color, "stroke-width": 1.5 }),
    el("circle", { cx: 16, cy: 0, r: 2.2, fill: color }),
    el("rect", { x: -5, y: -4.5, width: 10, height: 9, rx: 2, fill: color })
  );
  return g;
}

function iconRestroom(x, y, color) {
  const g = el("g", { transform: `translate(${x},${y})` });
  g.append(
    el("circle", { cx: -22, cy: 0, r: 18, fill: "rgba(0,0,0,0.4)", stroke: color, "stroke-width": 1.3 }),
    el("circle", { cx: 22, cy: 0, r: 18, fill: "rgba(0,0,0,0.4)", stroke: color, "stroke-width": 1.3 }),
    el("circle", { cx: -22, cy: -6, r: 3.5, fill: color }),
    el("path", {
      d: "M-22,-1.5 v9 M-26.5,2.5 h9 M-26,8.5 v7 M-18,8.5 v7",
      stroke: color,
      "stroke-width": 1.8,
      "stroke-linecap": "round",
    }),
    el("circle", { cx: 22, cy: -6, r: 3.5, fill: color }),
    el("path", {
      d: "M22,-1.5 L17.5,8 h9 z",
      fill: color,
      stroke: color,
      "stroke-width": 1,
    }),
    el("path", { d: "M17.5,8 v7 M26.5,8 v7", stroke: color, "stroke-width": 1.8, "stroke-linecap": "round" })
  );
  return g;
}

function iconExit(x, y, color) {
  const g = el("g", { transform: `translate(${x},${y})` });
  g.append(
    el("circle", { cx: 0, cy: 0, r: 26, fill: "rgba(0,0,0,0.4)", stroke: color, "stroke-width": 1.5 }),
    el("rect", { x: -11, y: -11, width: 13, height: 22, rx: 2, fill: "none", stroke: color, "stroke-width": 2 }),
    el("path", {
      d: "M4,0 h11 M11,-5.5 l5.5,5.5 l-5.5,5.5",
      fill: "none",
      stroke: color,
      "stroke-width": 2.1,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
  );
  return g;
}

function iconHall(x, y, color) {
  const g = el("g", { transform: `translate(${x},${y})` });
  g.append(
    el("circle", { cx: 0, cy: 0, r: 26, fill: "rgba(0,0,0,0.4)", stroke: color, "stroke-width": 1.5 }),
    el("path", {
      d: "M-12,8 L0,-10 L12,8 Z M-7,8 v8 h14 v-8",
      fill: "none",
      stroke: color,
      "stroke-width": 2,
      "stroke-linejoin": "round",
    }),
    el("rect", { x: -2, y: 10, width: 4, height: 6, fill: color })
  );
  return g;
}

function zoneIcon(kind, x, y, color) {
  if (kind === "vip") return iconVip(x, y, color);
  if (kind === "dance") return iconDance(x, y, color);
  if (kind === "bar") return iconBar(x, y, color);
  if (kind === "stage") return iconStage(x, y, color);
  if (kind === "restroom") return iconRestroom(x, y, color);
  if (kind === "exit") return iconExit(x, y, color);
  if (kind === "hall") return iconHall(x, y, color);
  return el("g");
}

function textEl(attrs, content) {
  return el("text", attrs, content);
}

function buildZonePanel(zone) {
  const meta = ZONE_CONTENT[zone.code] || {
    layout: "stack",
    title: zone.name.toUpperCase(),
    subtitle: "",
    icon: "dance",
  };
  const c = zoneCenter(zone);
  const amenity = AMENITY_ZONES.has(zone.code);
  const stats = amenity ? null : zoneStats(zone.code);
  const g = el("g", { class: `zone-panel layout-${meta.layout}`, "pointer-events": "none" });

  if (meta.layout === "strip") {
    const panelW = Math.min(c.w - 48, 460);
    const panelH = 58;
    g.append(
      el("rect", {
        x: c.x - panelW / 2,
        y: c.y - panelH / 2,
        width: panelW,
        height: panelH,
        rx: 14,
        fill: "rgba(8,10,14,0.78)",
        stroke: zone.color_hex,
        "stroke-width": 1.5,
      })
    );
    g.appendChild(zoneIcon(meta.icon, c.x - panelW / 2 + 44, c.y, zone.color_hex));
    g.append(
      textEl(
        {
          x: c.x - panelW / 2 + 88,
          y: c.y - 7,
          fill: "#f7f4ee",
          "font-size": 20,
          "font-family": "Syne, sans-serif",
          "font-weight": 800,
          "letter-spacing": "0.14em",
          "dominant-baseline": "central",
        },
        meta.title
      ),
      textEl(
        {
          x: c.x - panelW / 2 + 88,
          y: c.y + 14,
          fill: "rgba(242,239,232,0.62)",
          "font-size": 12,
          "font-family": "Outfit, sans-serif",
          "dominant-baseline": "central",
        },
        meta.subtitle
      )
    );
    return g;
  }

  if (meta.layout === "amenity") {
    const panelW = Math.min(c.w - 40, 210);
    const panelH = 136;
    g.append(
      el("rect", {
        x: c.x - panelW / 2,
        y: c.y - panelH / 2,
        width: panelW,
        height: panelH,
        rx: 18,
        fill: "rgba(8,10,14,0.72)",
        stroke: zone.color_hex,
        "stroke-width": 1.4,
        "stroke-opacity": 0.65,
      })
    );
    g.appendChild(zoneIcon(meta.icon, c.x, c.y - 24, zone.color_hex));
    g.append(
      textEl(
        {
          x: c.x,
          y: c.y + 30,
          fill: "#f7f4ee",
          "font-size": 17,
          "font-family": "Syne, sans-serif",
          "font-weight": 800,
          "letter-spacing": "0.16em",
          "text-anchor": "middle",
          "dominant-baseline": "central",
        },
        meta.title
      ),
      textEl(
        {
          x: c.x,
          y: c.y + 50,
          fill: "rgba(242,239,232,0.58)",
          "font-size": 11,
          "font-family": "Outfit, sans-serif",
          "text-anchor": "middle",
          "dominant-baseline": "central",
        },
        meta.subtitle
      )
    );
    return g;
  }

  // VIP / PISTA / BARRA
  const wide = zone.code === "PISTA";
  const panelW = Math.min(c.w - (wide ? 180 : 40), wide ? 260 : 198);
  const panelH = 186;
  const top = c.y - panelH / 2;

  g.append(
    el("rect", {
      x: c.x - panelW / 2,
      y: top,
      width: panelW,
      height: panelH,
      rx: 20,
      fill: "rgba(8,10,14,0.82)",
      stroke: zone.color_hex,
      "stroke-width": 1.7,
    }),
    el("rect", {
      x: c.x - panelW / 2 + 14,
      y: top + 12,
      width: panelW - 28,
      height: 3,
      rx: 2,
      fill: zone.color_hex,
    })
  );

  g.appendChild(zoneIcon(meta.icon, c.x, top + 54, zone.color_hex));

  g.append(
    textEl(
      {
        x: c.x,
        y: top + 100,
        fill: "#f7f4ee",
        "font-size": zone.code === "VIP" ? 30 : 26,
        "font-family": "Syne, sans-serif",
        "font-weight": 800,
        "letter-spacing": "0.18em",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      },
      meta.title
    ),
    textEl(
      {
        x: c.x,
        y: top + 124,
        fill: "rgba(242,239,232,0.6)",
        "font-size": 12,
        "font-family": "Outfit, sans-serif",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      },
      meta.subtitle
    )
  );

  const chipY = top + 142;
  const chipW = 74;
  const leftX = c.x - chipW - 5;
  const rightX = c.x + 5;

  g.append(
    el("rect", {
      x: leftX,
      y: chipY,
      width: chipW,
      height: 24,
      rx: 12,
      fill: "rgba(74,211,154,0.14)",
      stroke: "rgba(74,211,154,0.4)",
    }),
    textEl(
      {
        x: leftX + chipW / 2,
        y: chipY + 13,
        fill: "#4ad39a",
        "font-size": 11,
        "font-weight": 700,
        "font-family": "Outfit, sans-serif",
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "data-zone-avail": zone.code,
      },
      `${stats.available} libres`
    ),
    el("rect", {
      x: rightX,
      y: chipY,
      width: chipW,
      height: 24,
      rx: 12,
      fill: "rgba(255,255,255,0.05)",
      stroke: "rgba(255,255,255,0.14)",
    }),
    textEl(
      {
        x: rightX + chipW / 2,
        y: chipY + 13,
        fill: "rgba(242,239,232,0.78)",
        "font-size": 11,
        "font-weight": 600,
        "font-family": "Outfit, sans-serif",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      },
      `${stats.total} mesas`
    ),
    textEl(
      {
        x: c.x,
        y: top + panelH - 12,
        fill: zone.color_hex,
        "font-size": 10,
        "font-weight": 700,
        "font-family": "Outfit, sans-serif",
        "letter-spacing": "0.14em",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      },
      "TOCA PARA RESERVAR"
    )
  );

  return g;
}

function makeLabelPill(text, x, y, color) {
  const fontSize = 13;
  const approxW = Math.max(80, text.length * 8.2 + 28);
  const h = 28;
  const g = el("g", { "pointer-events": "none" });
  g.append(
    el("rect", {
      x: x - approxW / 2,
      y: y - h / 2,
      width: approxW,
      height: h,
      rx: 14,
      fill: "rgba(8,10,14,0.88)",
      stroke: color,
      "stroke-width": 1.5,
    }),
    textEl(
      {
        x,
        y: y + 1,
        fill: "#f7f4ee",
        "font-size": fontSize,
        "font-weight": 700,
        "font-family": "Syne, sans-serif",
        "letter-spacing": "0.1em",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      },
      text
    )
  );
  return g;
}

function reservedBadge() {
  const { badgeX: x, badgeY: y } = TABLE_SCALE;
  const badge = el("g", { class: "reserved-badge" });
  badge.append(
    el("circle", { cx: x, cy: y, r: 11, fill: "#3b1d7a", stroke: "#c4b5fd", "stroke-width": 1.6 }),
    el("rect", { x: x - 4, y: y - 1.5, width: 8, height: 5.5, rx: 1.2, fill: "#e9e5ff" }),
    el("path", {
      d: `M${x - 2.5},${y - 1.5} v-2.8 a1.8,1.8 0 0 1 3.6,0 v2.8`,
      fill: "none",
      stroke: "#e9e5ff",
      "stroke-width": 1.4,
      "stroke-linecap": "round",
    })
  );
  return badge;
}

function holdRing() {
  return el("circle", {
    class: "hold-ring",
    cx: 0,
    cy: 0,
    r: TABLE_SCALE.holdR,
    fill: "none",
    stroke: "#f0a500",
    "stroke-width": 2,
    "stroke-dasharray": "5 4",
  });
}

function buildTableGraphic(table) {
  const color = STATUS_COLOR[table.estado] || "#888";
  const isBlocked = table.estado === "RESERVADA" || table.estado === "OCUPADA";
  const isHold = table.estado === "BLOQUEADA_TEMPORAL";
  const s = TABLE_SCALE;

  const g = el("g", {
    class: `table-node status-${table.estado}${isBlocked ? " is-reserved" : ""}`,
    "data-id": table.id,
    tabindex: isBlocked ? "-1" : "0",
    role: "button",
    "aria-label": `Mesa ${table.numero_mesa}`,
    transform: `translate(${table.pos_x}, ${table.pos_y})`,
  });

  const chairs = el("g", { class: "chairs" });
  for (const c of chairPositions(table.capacidad_personas)) {
    const deg = (c.angle * 180) / Math.PI + 90;
    chairs.append(
      el("rect", {
        class: "chair",
        x: -s.chairW / 2,
        y: -s.chairH / 2,
        width: s.chairW,
        height: s.chairH,
        rx: 2,
        transform: `translate(${c.x * s.chairDist}, ${c.y * s.chairDist}) rotate(${deg})`,
        fill: color,
        "fill-opacity": isBlocked ? 0.35 : 0.85,
        stroke: "rgba(255,255,255,0.28)",
        "stroke-width": 1,
      })
    );
  }
  g.append(chairs);
  g.append(
    el("circle", {
      class: "table-top",
      cx: 0,
      cy: 0,
      r: s.topR,
      fill: color,
      "fill-opacity": isBlocked ? 0.42 : 0.95,
      stroke: isBlocked ? "#c4b5fd" : "rgba(255,255,255,0.45)",
      "stroke-width": isBlocked ? 2.2 : 1.6,
      "stroke-dasharray": isBlocked ? "4 3" : null,
    }),
    el("circle", {
      class: "table-inner",
      cx: 0,
      cy: 0,
      r: s.innerR,
      fill: "none",
      stroke: "rgba(0,0,0,0.22)",
      "stroke-width": 1.2,
    }),
    textEl(
      {
        class: "table-label",
        x: 0,
        y: 1,
        "font-size": table.numero_mesa.length > 2 ? 11 : 12,
      },
      table.numero_mesa
    )
  );
  if (isBlocked) g.append(reservedBadge());
  if (isHold) g.append(holdRing());
  return g;
}

function applyStatusStyles(node, estado) {
  const color = STATUS_COLOR[estado] || "#888";
  const isBlocked = estado === "RESERVADA" || estado === "OCUPADA";
  const isHold = estado === "BLOQUEADA_TEMPORAL";
  node.className.baseVal = `table-node status-${estado}${isBlocked ? " is-reserved" : ""}`;
  node.querySelectorAll(".chair").forEach((c) => {
    c.setAttribute("fill", color);
    c.setAttribute("fill-opacity", isBlocked ? "0.35" : "0.85");
  });
  const top = node.querySelector(".table-top");
  if (top) {
    top.setAttribute("fill", color);
    top.setAttribute("fill-opacity", isBlocked ? "0.42" : "0.95");
    top.setAttribute("stroke", isBlocked ? "#c4b5fd" : "rgba(255,255,255,0.45)");
    if (isBlocked) top.setAttribute("stroke-dasharray", "4 3");
    else top.removeAttribute("stroke-dasharray");
  }
  node.querySelector(".reserved-badge")?.remove();
  node.querySelector(".hold-ring")?.remove();
  if (isBlocked) node.append(reservedBadge());
  if (isHold) node.append(holdRing());
}

function renderStatusLegend(target) {
  if (target === overviewLegend && layout?.zones) {
    target.innerHTML = layout.zones
      .map((z) => `<span><i style="background:${z.color_hex}"></i>${z.name}</span>`)
      .join("");
    return;
  }
  target.innerHTML = Object.entries(STATUS_COLOR)
    .map(([k, c]) => `<span><i style="background:${c}"></i>${STATUS_LABEL[k]}</span>`)
    .join("");
}

function renderOverviewMap() {
  overviewZones.innerHTML = "";
  overviewAmenities.innerHTML = "";
  overviewTables.innerHTML = "";
  overviewLabels.innerHTML = "";
  if (overviewButtons) overviewButtons.innerHTML = "";

  overviewAmenities.append(
    el("ellipse", {
      cx: 600,
      cy: 308,
      rx: 95,
      ry: 70,
      fill: "rgba(27,108,168,0.1)",
      stroke: "rgba(100,180,255,0.3)",
      "stroke-dasharray": "7 5",
      "stroke-width": 1.4,
      "pointer-events": "none",
    })
  );

  const zones = [...layout.zones].sort((a, b) => a.sort_order - b.sort_order);

  for (const z of zones) {
    const amenity = AMENITY_ZONES.has(z.code);
    const poly = el("polygon", {
      points: parsePath(z.svg_path),
      fill: z.color_hex,
      stroke: z.color_hex,
      class: amenity ? "zone-poly amenity-zone" : "zone-poly zone-btn",
      "fill-opacity": amenity ? 0.17 : 0.2,
      "stroke-width": amenity ? 1.4 : 2.2,
      "stroke-opacity": amenity ? 0.4 : 0.75,
      "data-zone": z.code,
      tabindex: amenity ? null : "0",
      role: amenity ? null : "button",
      "aria-label": amenity ? null : `Reservar en ${z.name}`,
    });

    if (!amenity) {
      const open = () => openZone(z.code);
      poly.addEventListener("click", open);
      poly.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    }
    overviewZones.appendChild(poly);
  }

  for (const z of zones) {
    overviewLabels.appendChild(buildZonePanel(z));
  }
}

function refreshOverviewButtons() {
  overviewLabels.querySelectorAll("[data-zone-avail]").forEach((node) => {
    const code = node.getAttribute("data-zone-avail");
    node.textContent = `${zoneStats(code).available} libres`;
  });
}

function focusIconHtml(kind, color) {
  const stroke = color || "#e6c15a";
  if (kind === "vip") {
    return `<svg viewBox="-28 -28 56 56" fill="none"><circle cx="0" cy="0" r="24" stroke="${stroke}" stroke-width="1.5" fill="rgba(0,0,0,0.25)"/><path d="M-13 5 L-9 -8 L-3 1 L0 -11 L3 1 L9 -8 L13 5 Z" fill="${stroke}"/><rect x="-13" y="5" width="26" height="4.5" rx="1" fill="${stroke}"/></svg>`;
  }
  if (kind === "dance") {
    return `<svg viewBox="-28 -28 56 56" fill="none"><circle cx="0" cy="0" r="24" stroke="${stroke}" stroke-width="1.5" fill="rgba(0,0,0,0.25)"/><circle cx="-6" cy="7" r="6.5" stroke="${stroke}" stroke-width="2"/><circle cx="8" cy="3" r="5" stroke="${stroke}" stroke-width="2"/><path d="M0.5 -11 v18 M14.5 -13 v15" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/><path d="M0.5 -11 q7 -4 14 -2" stroke="${stroke}" stroke-width="2"/></svg>`;
  }
  if (kind === "bar") {
    return `<svg viewBox="-28 -28 56 56" fill="none"><circle cx="0" cy="0" r="24" stroke="${stroke}" stroke-width="1.5" fill="rgba(0,0,0,0.25)"/><path d="M-9 -9 h18 l-3 9 h-12 z M0 0 v11 M-6 13 h12" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="-2" cy="-4" r="1.4" fill="${stroke}"/><circle cx="3" cy="-2" r="1.1" fill="${stroke}"/></svg>`;
  }
  if (kind === "hall") {
    return `<svg viewBox="-28 -28 56 56" fill="none"><circle cx="0" cy="0" r="24" stroke="${stroke}" stroke-width="1.5" fill="rgba(0,0,0,0.25)"/><path d="M-12 8 L0 -10 L12 8 Z M-7 8 v8 h14 v-8" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" fill="none"/><rect x="-2" y="10" width="4" height="6" fill="${stroke}"/></svg>`;
  }
  return `<svg viewBox="-28 -28 56 56" fill="none"><circle cx="0" cy="0" r="24" stroke="${stroke}" stroke-width="1.5" fill="rgba(0,0,0,0.25)"/></svg>`;
}

function layoutTablesOrganic(zoneCode, tables, ox, oy, w, h) {
  const sorted = sortTables(tables);
  const n = sorted.length;
  if (!n) return [];

  const cx = ox + w / 2;
  const cy = oy + h / 2;
  const scaleX = w * 0.38;
  const scaleY = h * 0.36;

  if (zoneCode === "PISTA") {
    // Anillo alrededor del dance floor (doble radio suave)
    return sorted.map((t, i) => {
      const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
      const ring = i % 2 === 0 ? 1 : 0.72;
      const jitter = ((i * 17) % 7) * 0.01;
      return {
        ...t,
        pos_x: cx + Math.cos(angle) * scaleX * (ring + jitter),
        pos_y: cy + Math.sin(angle) * scaleY * (ring + jitter),
      };
    });
  }

  if (zoneCode === "VIP") {
    // Salón en U / clusters irregulares
    const spots = [
      [-1.05, -0.95],
      [0.05, -1.1],
      [1.1, -0.9],
      [-1.2, 0.05],
      [0.15, -0.05],
      [1.25, 0.1],
      [-1.0, 1.0],
      [0.0, 1.15],
      [1.05, 0.95],
    ];
    return sorted.map((t, i) => {
      const [dx, dy] = spots[i % spots.length];
      return {
        ...t,
        pos_x: cx + dx * scaleX * 0.85,
        pos_y: cy + dy * scaleY * 0.85,
      };
    });
  }

  if (zoneCode === "BARRA") {
    // Dos columnas en zigzag junto a la barra (derecha)
    return sorted.map((t, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const rows = Math.ceil(n / 2);
      const y = oy + h * 0.18 + (row / Math.max(rows - 1, 1)) * h * 0.64;
      const x = cx + (col === 0 ? -scaleX * 0.55 : scaleX * 0.55);
      const stagger = col === 0 ? -18 : 18;
      return {
        ...t,
        pos_x: x + (row % 2 === 0 ? stagger * 0.35 : -stagger * 0.25),
        pos_y: y,
      };
    });
  }

  // Fallback orgánico en espiral suave
  return sorted.map((t, i) => {
    const angle = i * 1.35;
    const r = 0.25 + i * 0.07;
    return {
      ...t,
      pos_x: cx + Math.cos(angle) * scaleX * r,
      pos_y: cy + Math.sin(angle) * scaleY * r,
    };
  });
}

function openZone(code) {
  const zone = layout.zones.find((z) => z.code === code);
  if (!zone || AMENITY_ZONES.has(code)) return;

  activeZoneCode = code;
  const meta = ZONE_CONTENT[code] || { title: zone.name, subtitle: "", icon: "dance" };
  const stats = zoneStats(code);

  document.documentElement.style.setProperty("--focus-color", zone.color_hex);
  focusEyebrow.textContent = "Zona reservable";
  focusTitle.textContent = meta.title;
  if (focusSub) focusSub.textContent = meta.subtitle || zone.description || "";
  if (focusIcon) focusIcon.innerHTML = focusIconHtml(meta.icon, zone.color_hex);
  focusMeta.innerHTML = `
    <span class="ok">${stats.available} disponibles</span>
    <span>${stats.total} mesas</span>
    <span>Elige una mesa</span>`;

  renderStatusLegend(legend);
  renderZoneMap(zone);
  zoneFocus.hidden = false;
  document.body.classList.add("zone-open");
  sheet.hidden = true;
  hideToast();
}

function closeZone() {
  activeZoneCode = null;
  zoneFocus.hidden = true;
  document.body.classList.remove("zone-open");
  sheet.hidden = true;
  selected = null;
  tablesLayer.innerHTML = "";
  zonesLayer.innerHTML = "";
  amenitiesLayer.innerHTML = "";
  if (labelsLayer) labelsLayer.innerHTML = "";
  document.documentElement.style.removeProperty("--focus-color");
  refreshOverviewButtons();
}

function renderZoneMap(zone) {
  zonesLayer.innerHTML = "";
  amenitiesLayer.innerHTML = "";
  tablesLayer.innerHTML = "";
  if (labelsLayer) labelsLayer.innerHTML = "";

  const meta = ZONE_CONTENT[zone.code] || { title: zone.name.toUpperCase(), subtitle: "", icon: "dance" };
  const tables = sortTables(tablesInZone(zone.code));
  const stats = zoneStats(zone.code);

  const W = 920;
  const H = 720;
  const headerH = 118;
  const pad = 36;

  document.getElementById("floorMap").setAttribute("viewBox", `0 0 ${W} ${H}`);

  // Fondo de zona
  zonesLayer.append(
    el("rect", {
      x: pad,
      y: pad,
      width: W - pad * 2,
      height: H - pad * 2,
      rx: 28,
      fill: zone.color_hex,
      "fill-opacity": 0.12,
      stroke: zone.color_hex,
      "stroke-width": 2,
      "stroke-opacity": 0.55,
    }),
    el("rect", {
      x: pad + 14,
      y: pad + 14,
      width: W - pad * 2 - 28,
      height: headerH,
      rx: 20,
      fill: "rgba(8,10,14,0.78)",
      stroke: zone.color_hex,
      "stroke-width": 1.5,
    }),
    el("rect", {
      x: pad + 28,
      y: pad + 26,
      width: 56,
      height: 4,
      rx: 2,
      fill: zone.color_hex,
    })
  );

  // Icono + textos del header SVG
  labelsLayer.appendChild(zoneIcon(meta.icon, pad + 70, pad + 70, zone.color_hex));
  labelsLayer.append(
    textEl(
      {
        x: pad + 120,
        y: pad + 52,
        fill: "#f7f4ee",
        "font-size": 28,
        "font-family": "Syne, sans-serif",
        "font-weight": 800,
        "letter-spacing": "0.12em",
        "dominant-baseline": "central",
      },
      meta.title
    ),
    textEl(
      {
        x: pad + 120,
        y: pad + 82,
        fill: "rgba(242,239,232,0.62)",
        "font-size": 14,
        "font-family": "Outfit, sans-serif",
        "dominant-baseline": "central",
      },
      meta.subtitle || "Selecciona una mesa para continuar"
    )
  );

  // Chips en el header
  const chipY = pad + 48;
  const chipBaseX = W - pad - 210;
  labelsLayer.append(
    el("rect", {
      x: chipBaseX,
      y: chipY,
      width: 88,
      height: 28,
      rx: 14,
      fill: "rgba(74,211,154,0.14)",
      stroke: "rgba(74,211,154,0.4)",
    }),
    textEl(
      {
        x: chipBaseX + 44,
        y: chipY + 15,
        fill: "#4ad39a",
        "font-size": 12,
        "font-weight": 700,
        "font-family": "Outfit, sans-serif",
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "data-focus-avail": "1",
      },
      `${stats.available} libres`
    ),
    el("rect", {
      x: chipBaseX + 98,
      y: chipY,
      width: 88,
      height: 28,
      rx: 14,
      fill: "rgba(255,255,255,0.05)",
      stroke: "rgba(255,255,255,0.14)",
    }),
    textEl(
      {
        x: chipBaseX + 142,
        y: chipY + 15,
        fill: "rgba(242,239,232,0.8)",
        "font-size": 12,
        "font-weight": 600,
        "font-family": "Outfit, sans-serif",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      },
      `${stats.total} mesas`
    )
  );

  // Área de mesas (layout orgánico, no lineal)
  const gridOriginX = pad + 20;
  const gridOriginY = pad + headerH + 28;
  const gridW = W - pad * 2 - 40;
  const gridH = H - gridOriginY - pad - 24;
  const floorCx = gridOriginX + gridW / 2;
  const floorCy = gridOriginY + gridH / 2;

  amenitiesLayer.append(
    el("rect", {
      x: gridOriginX,
      y: gridOriginY,
      width: gridW,
      height: gridH,
      rx: 18,
      fill: "rgba(0,0,0,0.16)",
      stroke: "rgba(255,255,255,0.06)",
    })
  );

  if (zone.code === "PISTA") {
    amenitiesLayer.append(
      el("ellipse", {
        cx: floorCx,
        cy: floorCy,
        rx: gridW * 0.22,
        ry: gridH * 0.2,
        fill: "rgba(27,108,168,0.16)",
        stroke: "rgba(100,180,255,0.4)",
        "stroke-dasharray": "6 4",
        "stroke-width": 1.5,
      }),
      textEl(
        {
          x: floorCx,
          y: floorCy,
          fill: "rgba(180,210,255,0.55)",
          "font-size": 12,
          "font-family": "Outfit, sans-serif",
          "font-weight": 700,
          "letter-spacing": "0.14em",
          "text-anchor": "middle",
          "dominant-baseline": "central",
        },
        "DANCE FLOOR"
      )
    );
  } else if (zone.code === "BARRA") {
    amenitiesLayer.append(
      el("rect", {
        x: gridOriginX + gridW - 36,
        y: gridOriginY + 28,
        width: 18,
        height: gridH - 56,
        rx: 8,
        fill: "rgba(45,106,79,0.35)",
        stroke: zone.color_hex,
        "stroke-width": 1.2,
      }),
      textEl(
        {
          x: gridOriginX + gridW - 27,
          y: floorCy,
          fill: "rgba(242,239,232,0.5)",
          "font-size": 11,
          "font-family": "Outfit, sans-serif",
          "font-weight": 700,
          "letter-spacing": "0.16em",
          "text-anchor": "middle",
          "dominant-baseline": "central",
          transform: `rotate(90 ${gridOriginX + gridW - 27} ${floorCy})`,
        },
        "BARRA"
      )
    );
  } else if (zone.code === "VIP") {
    amenitiesLayer.append(
      el("ellipse", {
        cx: floorCx,
        cy: floorCy,
        rx: gridW * 0.16,
        ry: gridH * 0.12,
        fill: "rgba(201,162,39,0.1)",
        stroke: "rgba(201,162,39,0.3)",
        "stroke-dasharray": "4 3",
      }),
      textEl(
        {
          x: floorCx,
          y: floorCy,
          fill: "rgba(232,197,90,0.45)",
          "font-size": 11,
          "font-family": "Outfit, sans-serif",
          "font-weight": 700,
          "letter-spacing": "0.12em",
          "text-anchor": "middle",
          "dominant-baseline": "central",
        },
        "LOUNGE"
      )
    );
  }

  const placed = layoutTablesOrganic(zone.code, tables, gridOriginX, gridOriginY, gridW, gridH);
  for (const t of placed) {
    const original = layout.tables.find((row) => row.id === t.id) || t;
    const g = buildTableGraphic({ ...original, pos_x: t.pos_x, pos_y: t.pos_y });
    g.addEventListener("click", () => openSheet(original));
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openSheet(original);
      }
    });
    tablesLayer.appendChild(g);
  }
}

function updateNode(tableId, estado) {
  const table = layout.tables.find((t) => t.id === tableId);
  if (table) table.estado = estado;
  const node = tablesLayer.querySelector(`[data-id="${tableId}"]`);
  if (node) applyStatusStyles(node, estado);
  if (activeZoneCode) {
    const stats = zoneStats(activeZoneCode);
    focusMeta.innerHTML = `
      <span class="ok">${stats.available} disponibles</span>
      <span>${stats.total} mesas</span>
      <span>Elige una mesa</span>`;
    const availLabel = labelsLayer?.querySelector("[data-focus-avail]");
    if (availLabel) availLabel.textContent = `${stats.available} libres`;
  }
  refreshOverviewButtons();
}

function setPartySize(n) {
  partySizeLabel.textContent = `${n} ${n === 1 ? "persona" : "personas"}`;
  partySizeInput.value = String(n);
}

function openSheet(table) {
  selected = table;
  sheet.hidden = false;
  const reserved = table.estado === "RESERVADA" || table.estado === "OCUPADA";
  sheetTitle.textContent = `Mesa ${table.numero_mesa}`;
  sheetMeta.textContent = `${zoneName(table.zona_code)} · Capacidad fija: ${table.capacidad_personas} · Mín. $${Number(table.consumo_minimo).toFixed(0)}`;
  sheetStatus.textContent = STATUS_LABEL[table.estado] || table.estado;
  sheetStatus.className = `status-pill status-${table.estado}`;
  sheetMsg.hidden = true;
  checkoutForm.hidden = true;
  setPartySize(table.capacidad_personas);
  btnRelease.hidden = !(hold && hold.table_id === table.id);
  btnHold.hidden = reserved || (table.estado !== "DISPONIBLE" && !(hold && hold.table_id === table.id));
  btnHold.disabled = table.estado !== "DISPONIBLE";
  if (selectedPackageId) packageSelect.value = String(selectedPackageId);
  if (reserved) showMsg("Esta mesa ya está reservada.", "err");
  document.querySelectorAll("#tablesLayer .table-node").forEach((n) => n.classList.remove("selected"));
  tablesLayer.querySelector(`[data-id="${table.id}"]`)?.classList.add("selected");
}

function startCountdown(expiresAt) {
  clearInterval(countdownId);
  holdTimer.hidden = false;
  const tick = () => {
    const left = Math.max(0, Math.floor((new Date(expiresAt) - Date.now()) / 1000));
    holdCountdown.textContent = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
    if (left <= 0) {
      clearInterval(countdownId);
      holdTimer.hidden = true;
      hold = null;
      checkoutForm.hidden = true;
      if (selected) updateNode(selected.id, "DISPONIBLE");
    }
  };
  tick();
  countdownId = setInterval(tick, 1000);
}

function showMsg(text, kind) {
  sheetMsg.hidden = false;
  sheetMsg.textContent = text;
  sheetMsg.className = `msg ${kind}`;
}

function parseBottles(raw) {
  try {
    return JSON.parse(raw || "[]")
      .map((b) => `${b.qty}× ${b.name}`)
      .join(", ");
  } catch {
    return "";
  }
}

function renderPackagesGrid() {
  packagesGrid.innerHTML = packages
    .map(
      (p) => `
      <article class="package-card">
        <h3>${p.name}</h3>
        <p class="price">$${Number(p.price).toFixed(0)}</p>
        <p>${p.description || ""}</p>
        <div class="package-meta">
          <span>${p.entradas_incluidas} entradas</span>
          <span>Crédito $${Number(p.credito_consumo).toFixed(0)}</span>
        </div>
        <button type="button" class="btn primary" style="margin-top:0.85rem;width:100%" data-select="${p.id}">
          Elegir paquete
        </button>
      </article>`
    )
    .join("");

  packagesGrid.querySelectorAll("[data-select]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedPackageId = Number(btn.getAttribute("data-select"));
      packageSelect.value = String(selectedPackageId);
      closePackagesModal();
      showToast(
        packages.find((p) => p.id === selectedPackageId)?.name || "Paquete",
        "Paquete seleccionado. Elige una zona en el mapa."
      );
    });
  });
}

function openPackagesModal() {
  packagesModal.hidden = false;
  pkgDot.hidden = true;
  localStorage.setItem("packages_seen", "1");
}

function closePackagesModal() {
  packagesModal.hidden = true;
}

function showToast(title, body) {
  document.getElementById("toastTitle").textContent = title;
  document.getElementById("toastBody").textContent = body;
  promoToast.hidden = false;
}

function hideToast() {
  promoToast.hidden = true;
}

btnHold.addEventListener("click", async () => {
  if (!selected) return;
  try {
    const data = await api(`/api/tables/${selected.id}/hold`, {
      method: "POST",
      body: JSON.stringify({ session_token: sessionToken }),
    });
    hold = data;
    updateNode(selected.id, "BLOQUEADA_TEMPORAL");
    selected.estado = "BLOQUEADA_TEMPORAL";
    openSheet(selected);
    checkoutForm.hidden = false;
    startCountdown(data.hold_expires_at);
    showMsg("Mesa bloqueada. Completa tu reserva.", "ok");
  } catch (err) {
    showMsg(err.message, "err");
  }
});

btnRelease.addEventListener("click", async () => {
  if (!selected || !hold) return;
  try {
    await api(`/api/tables/${selected.id}/release`, {
      method: "POST",
      body: JSON.stringify({ session_token: sessionToken }),
    });
    updateNode(selected.id, "DISPONIBLE");
    selected.estado = "DISPONIBLE";
    hold = null;
    holdTimer.hidden = true;
    clearInterval(countdownId);
    checkoutForm.hidden = true;
    openSheet(selected);
    showMsg("Mesa liberada.", "ok");
  } catch (err) {
    showMsg(err.message, "err");
  }
});

checkoutForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!selected || !hold) return;
  const fd = new FormData(checkoutForm);
  try {
    const res = await api("/api/reservations/", {
      method: "POST",
      body: JSON.stringify({
        table_id: selected.id,
        hold_token: hold.hold_token || sessionToken,
        package_id: fd.get("package_id") ? Number(fd.get("package_id")) : null,
        party_size: selected.capacidad_personas,
        holder_name: fd.get("holder_name"),
        holder_email: fd.get("holder_email"),
        holder_phone: fd.get("holder_phone") || null,
        age_confirmed: fd.get("age_confirmed") === "on",
      }),
    });
    updateNode(selected.id, "RESERVADA");
    selected.estado = "RESERVADA";
    hold = null;
    holdTimer.hidden = true;
    clearInterval(countdownId);
    checkoutForm.hidden = true;
    openSheet(selected);
    showMsg(`Reserva confirmada: ${res.code}`, "ok");
  } catch (err) {
    showMsg(err.message, "err");
  }
});

document.getElementById("sheetClose").addEventListener("click", () => {
  sheet.hidden = true;
});
document.getElementById("btnCloseZone").addEventListener("click", closeZone);
document.getElementById("btnPackages").addEventListener("click", openPackagesModal);
document.getElementById("packagesClose").addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  closePackagesModal();
});
document.getElementById("toastClose").addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  hideToast();
});
document.getElementById("toastCta").addEventListener("click", () => {
  hideToast();
  openPackagesModal();
});
packagesModal.addEventListener("click", (e) => {
  if (e.target === packagesModal) closePackagesModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!packagesModal.hidden) return closePackagesModal();
  if (!promoToast.hidden) return hideToast();
  if (!sheet.hidden) {
    sheet.hidden = true;
    return;
  }
  if (!zoneFocus.hidden) closeZone();
});

function connectWs() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/ws/tables`);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.table_id && msg.estado) updateNode(msg.table_id, msg.estado);
  };
  ws.onclose = () => setTimeout(connectWs, 2000);
  setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) ws.send("ping");
  }, 25000);
}

async function boot() {
  layout = await api("/api/map/layout");
  packages = await api("/api/packages/");

  packageSelect.innerHTML =
    `<option value="">Solo consumo mínimo</option>` +
    packages
      .map((p) => `<option value="${p.id}">${p.name} — $${Number(p.price).toFixed(0)}</option>`)
      .join("");

  renderStatusLegend(overviewLegend);
  renderOverviewMap();
  renderPackagesGrid();
  connectWs();

  if (!localStorage.getItem("packages_seen") && packages.length) {
    pkgDot.hidden = false;
    const promo = packages[0];
    setTimeout(() => {
      showToast(promo.name, `${promo.description || ""} Desde $${Number(promo.price).toFixed(0)}.`);
    }, 1000);
  }
}

boot().catch((err) => {
  console.error(err);
  if (overviewLegend) overviewLegend.textContent = "Error al cargar el mapa.";
});
