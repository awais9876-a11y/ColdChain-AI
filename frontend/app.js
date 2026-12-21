const ROUTE_COLORS = ["#0d5c40", "#2563eb", "#7c3aed", "#d97706", "#dc2626", "#059669"];

const VIEW_TITLES = {
  tower: "Control Tower",
  setup: "Delivery Setup",
  routes: "Routes & Timeline",
  disruptions: "Disruptions",
  lab: "Algorithm Lab"
};

const state = {
  payload: {
    depot: "CentralDepot",
    date: "2026-12-15",
    depot_coords: [0, 0],
    vaccines: [],
    clinics: [],
    vehicles: [],
    junctions: [],
    roads: []
  },
  lastResult: null,
  disruptionHistory: [],
  selectedTempVehicle: ""
};

const el = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function parseTimeToMinutes(str) {
  if (!str || typeof str !== "string") return 0;
  const parts = str.split(":");
  if (parts.length < 2) return 0;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function formatMinutesToTime(totalMinutes) {
  const mins = Math.round(totalMinutes);
  const h = Math.floor(mins / 60) % 24;
  const m = ((mins % 60) + 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function setStatus(text, mode = "idle") {
  const pill = el("status-pill");
  pill.textContent = text;
  pill.className = `status-pill status-${mode}`;
}

function updateMetaChip() {
  const depot = state.payload.depot.trim() || "No depot";
  const date = state.payload.date || "No date";
  el("meta-chip").textContent = `Depot: ${depot} · ${date}`;
}

function showError(message) {
  const banner = el("error-banner");
  if (!message) {
    banner.classList.add("hidden");
    banner.textContent = "";
    return;
  }
  banner.textContent = message;
  banner.classList.remove("hidden");
}

function showLanding() {
  const landing = el("landing-page");
  const appShell = el("app-shell");
  if (landing) landing.classList.remove("hidden");
  if (appShell) appShell.classList.add("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function openApp(viewName = "tower", autoRun = false) {
  const landing = el("landing-page");
  const appShell = el("app-shell");
  if (landing) landing.classList.add("hidden");
  if (appShell) appShell.classList.remove("hidden");
  switchView(viewName);
  window.scrollTo({ top: 0, behavior: "auto" });

  if (autoRun) {
    if (!state.payload.clinics.length) {
      await loadDummyData();
    }
    await runPlan();
  }
}

function switchView(viewName) {
  if (!VIEW_TITLES[viewName]) return;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.querySelectorAll(".view-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `view-${viewName}`);
  });
  el("active-view-title").textContent = VIEW_TITLES[viewName];
}

function renderDisruptionLog() {
  const container = el("disruption-log");
  const chip = el("disruption-count-chip");
  chip.textContent = `${state.disruptionHistory.length} ${state.disruptionHistory.length === 1 ? "event" : "events"}`;

  if (!state.disruptionHistory.length) {
    container.innerHTML = `<p class="empty-state">No disruptions applied in this session.</p>`;
    return;
  }
  container.innerHTML = state.disruptionHistory
    .map((msg, i) => `<div class="event-item"><strong>#${i + 1}</strong> · ${escapeHtml(msg)}</div>`)
    .join("");
}

function resetResultsView(message = 'Click <strong>Run Plan</strong> to compute routes for your setup.') {
  state.lastResult = null;
  state.selectedTempVehicle = "";
  el("kpi-ontime").textContent = "--";
  el("kpi-served").textContent = "Run plan to evaluate";
  el("kpi-distance").textContent = "--";
  el("kpi-travel").textContent = "Travel time: --";
  el("kpi-exposure").textContent = "--";
  el("kpi-violations").textContent = "Temp alerts: --";
  el("kpi-runtime").textContent = "--";
  el("kpi-csp").textContent = "CSP attempts: --";
  el("stock-summary").innerHTML = `<p class="empty-state">Run plan to verify stock requirements.</p>`;
  el("csp-summary").innerHTML = "";
  el("fleet-telemetry-tbody").innerHTML = `<tr><td colspan="8" class="empty-cell">Run plan to inspect vehicle telemetry and compliance.</td></tr>`;
  el("routes-container").innerHTML = `<p class="empty-state">${message}</p>`;
  el("findings-container").innerHTML = `<p class="empty-state">No evaluation run yet.</p>`;
  el("compare-tbody").innerHTML = `<tr><td colspan="6" class="empty-cell">Run plan or click Compare to benchmark BFS, DFS, IDS, UCS, and A*.</td></tr>`;
  el("temp-vehicle-select").innerHTML = `<option value="">No routes</option>`;
  renderTemperatureChart(null);
  el("btn-download-report").disabled = true;
  el("btn-replan").disabled = true;
  el("btn-reset-disruptions").disabled = true;
}

async function apiJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const body = await response.json();
  if (!response.ok || body.ok === false) {
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  return body;
}

function allLocationNames() {
  const names = [];
  const depotName = state.payload.depot.trim();
  if (depotName) {
    names.push(depotName);
  }
  for (const clinic of state.payload.clinics) {
    const name = clinic.name.trim();
    if (name && !names.includes(name)) names.push(name);
  }
  for (const junction of state.payload.junctions) {
    const name = junction.name.trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function normalizeReferences() {
  const vaccineNames = state.payload.vaccines.map((v) => v.name.trim()).filter(Boolean);
  for (const clinic of state.payload.clinics) {
    if (!vaccineNames.includes(clinic.vaccine)) {
      clinic.vaccine = vaccineNames[0] || "";
    }
  }

  const locations = allLocationNames();
  for (const road of state.payload.roads) {
    if (!locations.includes(road.from)) {
      road.from = locations[0] || "";
    }
    if (!locations.includes(road.to)) {
      road.to = locations.find((loc) => loc !== road.from) || locations[0] || "";
    }
  }
}

function renameLocationReferences(oldName, newName) {
  if (!oldName || oldName === newName) return;
  for (const road of state.payload.roads) {
    if (road.from === oldName) road.from = newName;
    if (road.to === oldName) road.to = newName;
  }
}

function renameVaccineReferences(oldName, newName) {
  if (!oldName || oldName === newName) return;
  for (const clinic of state.payload.clinics) {
    if (clinic.vaccine === oldName) clinic.vaccine = newName;
  }
}

function syncLocationSelectors() {
  const locations = allLocationNames();
  const selects = [el("disruption-from"), el("disruption-to"), el("compare-start"), el("compare-goal")];

  for (const select of selects) {
    const previous = select.value;
    select.innerHTML = locations
      .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
      .join("");
    if (locations.includes(previous)) {
      select.value = previous;
    } else if (select.id === "disruption-to" || select.id === "compare-goal") {
      select.value = locations[1] || locations[0] || "";
    }
  }

  const vehicleSelect = el("disruption-vehicle");
  const prevVehicle = vehicleSelect.value;
  vehicleSelect.innerHTML = state.payload.vehicles
    .map((v, idx) => {
      const label = `${v.name || `Vehicle ${idx + 1}`} (${v.available ? "available" : "unavailable"})`;
      return `<option value="${idx}">${escapeHtml(label)}</option>`;
    })
    .join("");
  if (prevVehicle && Number(prevVehicle) < state.payload.vehicles.length) {
    vehicleSelect.value = prevVehicle;
  }
}

/* ---- INPUT RENDERERS ---- */
function renderDepot() {
  el("depot-name").value = state.payload.depot;
  el("plan-date").value = state.payload.date;
  el("depot-x").value = state.payload.depot_coords[0];
  el("depot-y").value = state.payload.depot_coords[1];
  updateMetaChip();
}

function renderVaccines() {
  const container = el("vaccines-list");
  if (!state.payload.vaccines.length) {
    container.innerHTML = `<p class="empty-state">No vaccines added yet.</p>`;
    return;
  }

  container.innerHTML = state.payload.vaccines
    .map(
      (v, i) => `
      <div class="item-card" data-group="vaccines" data-index="${i}">
        <div class="item-card-head">
          <span>Vaccine ${i + 1}: ${escapeHtml(v.name || "Unnamed")}</span>
          <button class="btn btn-small btn-danger" type="button" data-remove="vaccines" data-index="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <label class="field"><span>Name</span>
            <input data-field="name" type="text" value="${escapeHtml(v.name)}" />
          </label>
          <label class="field"><span>Carrier</span>
            <select data-field="carrier">
              <option value="frozen" ${v.carrier === "frozen" ? "selected" : ""}>frozen</option>
              <option value="refrigerated" ${v.carrier === "refrigerated" ? "selected" : ""}>refrigerated</option>
            </select>
          </label>
          <label class="field"><span>Min Temp (&deg;C)</span>
            <input data-field="min_temp" type="number" step="any" value="${escapeHtml(v.min_temp)}" />
          </label>
          <label class="field"><span>Max Temp (&deg;C)</span>
            <input data-field="max_temp" type="number" step="any" value="${escapeHtml(v.max_temp)}" />
          </label>
          <label class="field"><span>Stock (doses)</span>
            <input data-field="stock" type="number" min="0" step="1" value="${escapeHtml(v.stock)}" />
          </label>
          <label class="field"><span>Expiry Date</span>
            <input data-field="expiry" type="date" value="${escapeHtml(v.expiry)}" />
          </label>
        </div>
      </div>`
    )
    .join("");
}

function renderClinics() {
  const container = el("clinics-list");
  if (!state.payload.clinics.length) {
    container.innerHTML = `<p class="empty-state">No clinics added yet.</p>`;
    return;
  }

  const vaccineOptions = (selected) => {
    if (!state.payload.vaccines.length) {
      return `<option value="">-- add a vaccine first --</option>`;
    }
    return state.payload.vaccines
      .map(
        (v) =>
          `<option value="${escapeHtml(v.name)}" ${v.name === selected ? "selected" : ""}>${escapeHtml(v.name)}</option>`
      )
      .join("");
  };

  container.innerHTML = state.payload.clinics
    .map(
      (c, i) => `
      <div class="item-card" data-group="clinics" data-index="${i}">
        <div class="item-card-head">
          <span>Clinic ${i + 1}: ${escapeHtml(c.name || "Unnamed")}</span>
          <button class="btn btn-small btn-danger" type="button" data-remove="clinics" data-index="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <label class="field"><span>Name</span>
            <input data-field="name" type="text" value="${escapeHtml(c.name)}" />
          </label>
          <label class="field"><span>Vaccine</span>
            <select data-field="vaccine">${vaccineOptions(c.vaccine)}</select>
          </label>
          <label class="field"><span>X (km)</span>
            <input data-field="x" type="number" step="any" value="${escapeHtml(c.x)}" />
          </label>
          <label class="field"><span>Y (km)</span>
            <input data-field="y" type="number" step="any" value="${escapeHtml(c.y)}" />
          </label>
          <label class="field"><span>Window Opens</span>
            <input data-field="open" type="time" value="${escapeHtml(c.open)}" />
          </label>
          <label class="field"><span>Window Closes</span>
            <input data-field="close" type="time" value="${escapeHtml(c.close)}" />
          </label>
          <label class="field"><span>Demand (doses)</span>
            <input data-field="demand" type="number" min="1" step="1" value="${escapeHtml(c.demand)}" />
          </label>
          <label class="field"><span>Service (min)</span>
            <input data-field="service" type="number" min="0" step="1" value="${escapeHtml(c.service)}" />
          </label>
        </div>
        <label class="field"><span>Priority</span>
          <select data-field="priority">
            <option value="high" ${c.priority === "high" ? "selected" : ""}>high</option>
            <option value="medium" ${c.priority === "medium" ? "selected" : ""}>medium</option>
            <option value="low" ${c.priority === "low" ? "selected" : ""}>low</option>
          </select>
        </label>
      </div>`
    )
    .join("");
}

function renderVehicles() {
  const container = el("vehicles-list");
  if (!state.payload.vehicles.length) {
    container.innerHTML = `<p class="empty-state">No vehicles added yet.</p>`;
    return;
  }

  container.innerHTML = state.payload.vehicles
    .map(
      (v, i) => `
      <div class="item-card" data-group="vehicles" data-index="${i}">
        <div class="item-card-head">
          <span>Vehicle ${i + 1}: ${escapeHtml(v.name || "Unnamed")}</span>
          <button class="btn btn-small btn-danger" type="button" data-remove="vehicles" data-index="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <label class="field"><span>Vehicle ID</span>
            <input data-field="name" type="text" value="${escapeHtml(v.name)}" />
          </label>
          <label class="field"><span>Carrier</span>
            <select data-field="carrier">
              <option value="frozen" ${v.carrier === "frozen" ? "selected" : ""}>frozen</option>
              <option value="refrigerated" ${v.carrier === "refrigerated" ? "selected" : ""}>refrigerated</option>
            </select>
          </label>
          <label class="field"><span>Capacity (doses)</span>
            <input data-field="capacity" type="number" min="1" step="1" value="${escapeHtml(v.capacity)}" />
          </label>
          <label class="field"><span>Departure</span>
            <input data-field="departure" type="time" value="${escapeHtml(v.departure)}" />
          </label>
          <label class="field"><span>Start Temp (&deg;C)</span>
            <input data-field="temperature" type="number" step="any" value="${escapeHtml(v.temperature)}" />
          </label>
          <label class="field"><span>Safe Hold (min)</span>
            <input data-field="hold" type="number" min="1" step="1" value="${escapeHtml(v.hold)}" />
          </label>
          <label class="field"><span>Warming (/min)</span>
            <input data-field="warming" type="number" min="0" step="any" value="${escapeHtml(v.warming)}" />
          </label>
          <label class="field"><span>Cooling (/min)</span>
            <input data-field="cooling" type="number" min="0" step="any" value="${escapeHtml(v.cooling)}" />
          </label>
          <label class="field"><span>Box Rise (&deg;C)</span>
            <input data-field="opening_rise" type="number" min="0" step="any" value="${escapeHtml(v.opening_rise)}" />
          </label>
          <label class="checkbox-inline">
            <input data-field="available" type="checkbox" ${v.available ? "checked" : ""} />
            <span>Available</span>
          </label>
        </div>
      </div>`
    )
    .join("");
}

function roadTitleText(road, index) {
  const arrow = road.two_way ? "↔" : "→";
  const status = road.blocked ? " (CLOSED)" : Number(road.traffic) > 1 ? ` (${road.traffic}x)` : "";
  return `Road ${index + 1}: ${road.from || "?"} ${arrow} ${road.to || "?"}${status}`;
}

function renderNetwork() {
  const jContainer = el("junctions-list");
  if (!state.payload.junctions.length) {
    jContainer.innerHTML = `<p class="empty-state">No extra junctions.</p>`;
  } else {
    jContainer.innerHTML = state.payload.junctions
      .map(
        (j, i) => `
        <div class="item-card" data-group="junctions" data-index="${i}">
          <div class="item-card-head">
            <span>Junction: ${escapeHtml(j.name || "Unnamed")}</span>
            <button class="btn btn-small btn-danger" type="button" data-remove="junctions" data-index="${i}">Remove</button>
          </div>
          <div class="form-grid-3">
            <label class="field"><span>Name</span>
              <input data-field="name" type="text" value="${escapeHtml(j.name)}" />
            </label>
            <label class="field"><span>X (km)</span>
              <input data-field="x" type="number" step="any" value="${escapeHtml(j.x)}" />
            </label>
            <label class="field"><span>Y (km)</span>
              <input data-field="y" type="number" step="any" value="${escapeHtml(j.y)}" />
            </label>
          </div>
        </div>`
      )
      .join("");
  }

  const locations = allLocationNames();
  const locOptions = (selected) =>
    locations
      .map((loc) => `<option value="${escapeHtml(loc)}" ${loc === selected ? "selected" : ""}>${escapeHtml(loc)}</option>`)
      .join("");

  const rContainer = el("roads-list");
  if (!state.payload.roads.length) {
    rContainer.innerHTML = `<p class="empty-state">No roads added yet.</p>`;
    return;
  }

  rContainer.innerHTML = state.payload.roads
    .map(
      (r, i) => `
      <div class="item-card" data-group="roads" data-index="${i}">
        <div class="item-card-head">
          <span>${escapeHtml(roadTitleText(r, i))}</span>
          <button class="btn btn-small btn-danger" type="button" data-remove="roads" data-index="${i}">Remove</button>
        </div>
        <div class="form-grid">
          <label class="field"><span>From</span>
            <select data-field="from">${locOptions(r.from)}</select>
          </label>
          <label class="field"><span>To</span>
            <select data-field="to">${locOptions(r.to)}</select>
          </label>
          <label class="field"><span>Time (min)</span>
            <input data-field="time" type="number" min="0.1" step="any" value="${escapeHtml(r.time)}" />
          </label>
          <label class="field"><span>Distance (km)</span>
            <input data-field="distance" type="number" min="0.1" step="any" value="${escapeHtml(r.distance)}" />
          </label>
          <label class="field"><span>Traffic (x)</span>
            <input data-field="traffic" type="number" min="1" step="any" value="${escapeHtml(r.traffic ?? 1)}" />
          </label>
          <div class="form-grid">
            <label class="checkbox-inline">
              <input data-field="two_way" type="checkbox" ${r.two_way ? "checked" : ""} />
              <span>Two-way</span>
            </label>
            <label class="checkbox-inline">
              <input data-field="blocked" type="checkbox" ${r.blocked ? "checked" : ""} />
              <span>Closed</span>
            </label>
          </div>
        </div>
      </div>`
    )
    .join("");
}

function renderAllInputs() {
  normalizeReferences();
  renderDepot();
  renderVaccines();
  renderClinics();
  renderVehicles();
  renderNetwork();
  syncLocationSelectors();
  renderNetworkMap(state.lastResult ? state.lastResult.plan : null);
}

/* ---- SVG GEOSPATIAL-STYLE NETWORK MAP ---- */
function renderNetworkMap(plan) {
  const svg = el("network-map");
  const width = 640;
  const height = 360;
  const pad = 46;

  const nodes = [];
  if (state.payload.depot.trim()) {
    nodes.push({
      name: state.payload.depot.trim(),
      x: Number(state.payload.depot_coords[0]) || 0,
      y: Number(state.payload.depot_coords[1]) || 0,
      kind: "depot"
    });
  }
  for (const c of state.payload.clinics) {
    if (c.name.trim()) {
      nodes.push({ name: c.name.trim(), x: Number(c.x) || 0, y: Number(c.y) || 0, kind: "clinic" });
    }
  }
  for (const j of state.payload.junctions) {
    if (j.name.trim()) {
      nodes.push({ name: j.name.trim(), x: Number(j.x) || 0, y: Number(j.y) || 0, kind: "junction" });
    }
  }

  let gridMarkup = "";
  for (let gx = 40; gx < width; gx += 48) {
    gridMarkup += `<line x1="${gx}" y1="0" x2="${gx}" y2="${height}" stroke="#e2e8f0" stroke-width="0.7" />`;
  }
  for (let gy = 40; gy < height; gy += 48) {
    gridMarkup += `<line x1="0" y1="${gy}" x2="${width}" y2="${gy}" stroke="#e2e8f0" stroke-width="0.7" />`;
  }

  if (!nodes.length) {
    svg.innerHTML = `${gridMarkup}<text x="320" y="180" text-anchor="middle" fill="#64748b" font-size="13">Add locations in Delivery Setup to view map</text>`;
    return;
  }

  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 10;
  const spanY = maxY - minY || 10;

  const project = (x, y) => ({
    px: pad + ((x - minX) / spanX) * (width - 2 * pad),
    py: height - pad - ((y - minY) / spanY) * (height - 2 * pad)
  });

  const coordsMap = {};
  for (const n of nodes) {
    coordsMap[n.name] = project(n.x, n.y);
  }

  let markup = gridMarkup;

  for (const road of state.payload.roads) {
    const a = coordsMap[road.from];
    const b = coordsMap[road.to];
    if (!a || !b) continue;
    const traffic = Number(road.traffic) || 1;
    const roadTime = Number(road.time) || 0;
    const stroke = road.blocked ? "#dc2626" : traffic > 1 ? "#d97706" : "#94a3b8";
    const dash = road.blocked ? 'stroke-dasharray="5 4"' : "";
    const strokeWidth = road.blocked || traffic > 1 ? 2.4 : 1.6;
    const mx = (a.px + b.px) / 2;
    const my = (a.py + b.py) / 2;
    const label = road.blocked ? "CLOSED" : `${(roadTime * traffic).toFixed(1).replace(/\.0$/, "")}m`;

    markup += `<line x1="${a.px}" y1="${a.py}" x2="${b.px}" y2="${b.py}" stroke="${stroke}" stroke-width="${strokeWidth}" ${dash} />`;
    markup += `<rect x="${mx - 20}" y="${my - 11}" width="40" height="14" rx="3" fill="#ffffff" fill-opacity="0.9" />`;
    markup += `<text x="${mx}" y="${my - 1}" text-anchor="middle" fill="${road.blocked ? "#b91c1c" : traffic > 1 ? "#b45309" : "#475569"}" font-size="9.5" font-weight="600">${escapeHtml(label)}</text>`;
  }

  if (plan && plan.routes) {
    plan.routes.forEach((r, idx) => {
      const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
      const offset = (idx - (plan.routes.length - 1) / 2) * 3;
      const pts = r.full_path
        .map((name) => coordsMap[name])
        .filter(Boolean)
        .map((p) => `${p.px + offset},${p.py + offset}`);
      if (pts.length >= 2) {
        markup += `<polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="3.2" stroke-opacity="0.88" stroke-linejoin="round" stroke-linecap="round"><title>${escapeHtml(r.vehicle)}: ${escapeHtml(r.full_path.join(" → "))}</title></polyline>`;
      }
    });
  }

  for (const node of nodes) {
    const { px, py } = coordsMap[node.name];
    const fill = node.kind === "depot" ? "#0f172a" : node.kind === "clinic" ? "#0d9488" : "#64748b";
    const radius = node.kind === "depot" ? 8.5 : node.kind === "clinic" ? 6.5 : 5;
    markup += `<circle cx="${px}" cy="${py}" r="${radius}" fill="${fill}" stroke="#ffffff" stroke-width="2"><title>${escapeHtml(node.name)} (${node.x}, ${node.y} km)</title></circle>`;
    markup += `<text x="${px}" y="${py - 12}" text-anchor="middle" fill="#0f172a" font-size="11" font-weight="700">${escapeHtml(node.name)}</text>`;
  }

  svg.innerHTML = markup;
}

/* ---- TIVE/CONTROLANT-STYLE TEMPERATURE TIMELINE CHART ---- */
function renderTemperatureChart(route) {
  const svg = el("temp-chart");
  const stats = el("temp-chart-stats");
  const width = 560;
  const height = 280;
  const padL = 48;
  const padR = 20;
  const padT = 24;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  if (!route) {
    svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#64748b" font-size="13">Run plan to plot simulated temperature trajectory</text>`;
    stats.innerHTML = "";
    return;
  }

  const points = [];
  const depMin = parseTimeToMinutes(route.departure);
  const startTemp = Number(route.start_temp);
  const records = Array.isArray(route.records) ? route.records : [];

  const bandMin = records.length ? Math.min(...records.map((r) => Number(r.min_temp))) : startTemp - 2;
  const bandMax = records.length ? Math.max(...records.map((r) => Number(r.max_temp))) : startTemp + 2;

  points.push({
    t: depMin,
    timeLabel: route.departure || "00:00",
    temp: startTemp,
    label: `${state.payload.depot || "Depot"} (Departure)`,
    minTemp: bandMin,
    maxTemp: bandMax,
    breach: startTemp < bandMin || startTemp > bandMax
  });

  let prevT = depMin;
  for (const rec of records) {
    let arrMin = parseTimeToMinutes(rec.arrival);
    if (arrMin < prevT) arrMin = prevT + Math.max(1, Number(rec.travel) || 1);
    const tBefore = Number(rec.temperature_before);
    const rMin = Number(rec.min_temp);
    const rMax = Number(rec.max_temp);

    points.push({
      t: arrMin,
      timeLabel: rec.arrival,
      temp: tBefore,
      label: `${rec.clinic} (Arrival)`,
      minTemp: rMin,
      maxTemp: rMax,
      breach: tBefore < rMin || tBefore > rMax
    });

    let finMin = parseTimeToMinutes(rec.finish);
    if (finMin <= arrMin) finMin = arrMin + 1;
    const tAfter = Number(rec.temperature_after);

    points.push({
      t: finMin,
      timeLabel: rec.finish,
      temp: tAfter,
      label: `${rec.clinic} (After Service)`,
      minTemp: rMin,
      maxTemp: rMax,
      breach: tAfter < rMin || tAfter > rMax
    });

    prevT = finMin;
  }

  const minTime = points[0].t;
  const maxTime = Math.max(points[points.length - 1].t, minTime + 10);
  const allTemps = [bandMin, bandMax, ...points.map((p) => p.temp)];
  const rawMinY = Math.min(...allTemps);
  const rawMaxY = Math.max(...allTemps);
  const yMargin = Math.max(1.5, (rawMaxY - rawMinY) * 0.18);
  const minY = rawMinY - yMargin;
  const maxY = rawMaxY + yMargin;
  const spanY = maxY - minY || 1;
  const spanT = maxTime - minTime || 1;

  const toX = (t) => padL + ((t - minTime) / spanT) * plotW;
  const toY = (temp) => padT + ((maxY - temp) / spanY) * plotH;

  let markup = "";

  // Horizontal grid lines + Y axis labels
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    const val = minY + (spanY * i) / tickCount;
    const y = toY(val);
    markup += `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="0.8" />`;
    markup += `<text x="${padL - 7}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="10">${val.toFixed(1)}°</text>`;
  }

  // Shaded green safe-zone band
  const yBandTop = toY(bandMax);
  const yBandBottom = toY(bandMin);
  markup += `<rect x="${padL}" y="${yBandTop}" width="${plotW}" height="${Math.max(1, yBandBottom - yBandTop)}" fill="#dcfce7" fill-opacity="0.65" />`;

  // Dashed limit lines
  markup += `<line x1="${padL}" y1="${yBandTop}" x2="${width - padR}" y2="${yBandTop}" stroke="#15803d" stroke-width="1.2" stroke-dasharray="4 3" />`;
  markup += `<text x="${width - padR - 4}" y="${Math.max(12, yBandTop - 4)}" text-anchor="end" fill="#15803d" font-size="9.5" font-weight="700">Max ${bandMax.toFixed(1)}°C</text>`;
  markup += `<line x1="${padL}" y1="${yBandBottom}" x2="${width - padR}" y2="${yBandBottom}" stroke="#15803d" stroke-width="1.2" stroke-dasharray="4 3" />`;
  markup += `<text x="${width - padR - 4}" y="${Math.min(height - padB - 3, yBandBottom + 11)}" text-anchor="end" fill="#15803d" font-size="9.5" font-weight="700">Min ${bandMin.toFixed(1)}°C</text>`;

  // X-axis time labels
  const xTicks = Math.min(5, Math.max(2, points.length));
  for (let i = 0; i < xTicks; i++) {
    const t = minTime + (spanT * i) / (xTicks - 1);
    const x = toX(t);
    markup += `<text x="${x}" y="${height - 14}" text-anchor="middle" fill="#64748b" font-size="10">${formatMinutesToTime(t)}</text>`;
  }

  // Axes
  markup += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${height - padB}" stroke="#cbd5e1" stroke-width="1.2" />`;
  markup += `<line x1="${padL}" y1="${height - padB}" x2="${width - padR}" y2="${height - padB}" stroke="#cbd5e1" stroke-width="1.2" />`;

  // Trajectory polyline
  const polyPts = points.map((p) => `${toX(p.t).toFixed(1)},${toY(p.temp).toFixed(1)}`).join(" ");
  markup += `<polyline points="${polyPts}" fill="none" stroke="#0d9488" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />`;

  // Data points + breach markers
  let breachCount = 0;
  for (const p of points) {
    const cx = toX(p.t);
    const cy = toY(p.temp);
    if (p.breach) breachCount += 1;
    const fill = p.breach ? "#b91c1c" : "#0f766e";
    if (p.breach) {
      markup += `<circle cx="${cx}" cy="${cy}" r="8" fill="#fee2e2" fill-opacity="0.9" stroke="#b91c1c" stroke-width="1.2" />`;
    }
    markup += `<circle cx="${cx}" cy="${cy}" r="4.2" fill="${fill}" stroke="#ffffff" stroke-width="1.5"><title>${escapeHtml(p.label)} | ${escapeHtml(p.timeLabel)} | ${p.temp.toFixed(2)} °C (Safe: ${p.minTemp.toFixed(1)}–${p.maxTemp.toFixed(1)} °C)${p.breach ? " [BREACH]" : ""}</title></circle>`;
  }

  svg.innerHTML = markup;

  const tempsObserved = points.map((p) => p.temp);
  const obsMin = Math.min(...tempsObserved);
  const obsMax = Math.max(...tempsObserved);
  stats.innerHTML = `
    <span class="stat-pill">Start: ${startTemp.toFixed(1)} °C</span>
    <span class="stat-pill">Range: ${obsMin.toFixed(1)}–${obsMax.toFixed(1)} °C</span>
    <span class="stat-pill">Safe Band: ${bandMin.toFixed(1)}–${bandMax.toFixed(1)} °C</span>
    <span class="stat-pill ${breachCount > 0 ? "breach" : "compliant"}">${breachCount > 0 ? `⚠ ${breachCount} Breach Pt${breachCount === 1 ? "" : "s"}` : "✓ In Spec"}</span>
  `;
}

function syncTempVehicleSelector(plan) {
  const select = el("temp-vehicle-select");
  const routes = plan && Array.isArray(plan.routes) ? plan.routes : [];
  if (!routes.length) {
    select.innerHTML = `<option value="">No routes</option>`;
    state.selectedTempVehicle = "";
    renderTemperatureChart(null);
    return;
  }

  select.innerHTML = routes
    .map((r) => `<option value="${escapeHtml(r.vehicle)}">${escapeHtml(r.vehicle)} (${escapeHtml(r.carrier)})</option>`)
    .join("");

  if (!routes.some((r) => r.vehicle === state.selectedTempVehicle)) {
    state.selectedTempVehicle = routes[0].vehicle;
  }
  select.value = state.selectedTempVehicle;
  const activeRoute = routes.find((r) => r.vehicle === state.selectedTempVehicle) || routes[0];
  renderTemperatureChart(activeRoute);
}

/* ---- RESULTS RENDERING ---- */
function renderFleetTelemetry(plan) {
  const tbody = el("fleet-telemetry-tbody");
  const m = plan.metrics;
  const utilMap = Object.fromEntries(m.vehicle_utilization || []);
  const routeByVehicle = Object.fromEntries((plan.routes || []).map((r) => [r.vehicle, r]));

  if (!plan.assignments_by_vehicle || !plan.assignments_by_vehicle.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">No vehicles configured.</td></tr>`;
    return;
  }

  tbody.innerHTML = plan.assignments_by_vehicle
    .map((item) => {
      const pct = utilMap[item.vehicle] ?? 0;
      const route = routeByVehicle[item.vehicle];
      const totalExp =
        route && route.records.length
          ? Number(route.records[route.records.length - 1].exposure) || 0
          : 0;
      const hasLate = route ? route.records.some((rec) => rec.lateness > 0) : false;

      let statusHtml = `<span class="badge badge-soft">— Idle</span>`;
      if (!item.available) {
        statusHtml = `<span class="badge badge-danger">✕ Breakdown</span>`;
      } else if (route && (totalExp > 0 || hasLate)) {
        statusHtml = `<span class="badge badge-warn">⚠ Excursion</span>`;
      } else if (route && route.records.length) {
        statusHtml = `<span class="badge badge-ok">✓ Compliant</span>`;
      }

      const depRet = route ? `${escapeHtml(route.departure)} → ${escapeHtml(route.return_time)}` : "--";
      const inspectBtn = route
        ? `<button class="btn btn-small btn-outline" type="button" data-inspect-vehicle="${escapeHtml(item.vehicle)}">Chart</button>`
        : `<span class="empty-cell">--</span>`;

      return `
        <tr>
          <td><strong>${escapeHtml(item.vehicle)}</strong></td>
          <td>${escapeHtml(item.carrier)}</td>
          <td>${statusHtml}</td>
          <td>${item.clinics.length}</td>
          <td>
            <div class="util-cell">
              <div class="progress-track"><div class="progress-fill ${pct > 90 ? "high" : ""}" style="width:${Math.min(100, pct)}%"></div></div>
              <span>${pct.toFixed(0)}%</span>
            </div>
          </td>
          <td>${depRet}</td>
          <td>${route ? `${totalExp.toFixed(1)} min` : "--"}</td>
          <td>${inspectBtn}</td>
        </tr>`;
    })
    .join("");
}

function renderResults(data) {
  state.lastResult = data;
  const plan = data.plan;
  const m = plan.metrics;

  el("kpi-ontime").textContent = `${m.on_time_clinics}/${m.total_clinics}`;
  el("kpi-served").textContent = `Late: ${m.late_clinics} · Active vehicles: ${m.vehicles_used}`;
  el("kpi-distance").textContent = `${m.total_distance.toFixed(1)} km`;
  el("kpi-travel").textContent = `Travel: ${m.total_travel.toFixed(0)}m · Wait: ${m.total_wait.toFixed(0)}m`;
  el("kpi-exposure").textContent = `${m.exposure_minutes.toFixed(1)} min`;
  el("kpi-violations").textContent = `Temp alerts: ${m.temperature_violations}`;
  el("kpi-runtime").textContent = `${(plan.ga_seconds * 1000).toFixed(1)} ms`;
  el("kpi-csp").textContent = `HC: ${(plan.hc_seconds * 1000).toFixed(2)} ms · CSP: ${plan.csp.attempts} tries`;

  el("stock-summary").innerHTML = data.stock_check
    .map(
      (s) => `
      <div class="stock-row">
        <div class="stock-row-top">
          <span>${escapeHtml(s.vaccine)}</span>
          <span>${s.required} / ${s.stock} doses</span>
        </div>
      </div>`
    )
    .join("");

  const utilMap = Object.fromEntries(m.vehicle_utilization);
  el("csp-summary").innerHTML = plan.assignments_by_vehicle
    .map((item) => {
      const pct = utilMap[item.vehicle] ?? 0;
      const badge = item.available
        ? `<span class="badge badge-soft">${pct.toFixed(0)}% load</span>`
        : `<span class="badge badge-danger">✕ Unavailable</span>`;
      return `
        <div class="csp-row">
          <div class="csp-row-top">
            <span>${escapeHtml(item.vehicle)} <small>(${escapeHtml(item.carrier)})</small></span>
            ${badge}
          </div>
          <div class="row-meta">${item.clinics.length ? escapeHtml(item.clinics.join(", ")) : "No clinics assigned"}</div>
          <div class="progress-track"><div class="progress-fill ${pct > 90 ? "high" : ""}" style="width:${Math.min(100, pct)}%"></div></div>
        </div>`;
    })
    .join("");

  renderFleetTelemetry(plan);
  syncTempVehicleSelector(plan);

  if (!plan.routes.length) {
    el("routes-container").innerHTML = `<p class="empty-state">No vehicle routes generated.</p>`;
  } else {
    el("routes-container").innerHTML = plan.routes
      .map((r, idx) => {
        const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];

        const milestones = [
          `
          <div class="milestone">
            <div class="milestone-node">
              <span class="milestone-dot depot"></span>
              <span class="milestone-name">${escapeHtml(state.payload.depot || "Depot")}</span>
              <span class="milestone-time">Dep ${escapeHtml(r.departure)}</span>
              <span class="milestone-temp">${Number(r.start_temp).toFixed(1)} °C</span>
            </div>
          </div>`
        ];

        for (const rec of r.records) {
          milestones.push(`<div class="milestone-connector" aria-hidden="true"></div>`);
          milestones.push(`
            <div class="milestone">
              <div class="milestone-node">
                <span class="milestone-dot ${rec.lateness > 0 ? "late" : ""}"></span>
                <span class="milestone-name">${escapeHtml(rec.clinic)}</span>
                <span class="milestone-time">${escapeHtml(rec.arrival)}–${escapeHtml(rec.finish)}</span>
                <span class="milestone-temp">${rec.temperature_after.toFixed(1)} °C</span>
              </div>
            </div>`);
        }

        milestones.push(`<div class="milestone-connector" aria-hidden="true"></div>`);
        milestones.push(`
          <div class="milestone">
            <div class="milestone-node">
              <span class="milestone-dot depot"></span>
              <span class="milestone-name">${escapeHtml(state.payload.depot || "Depot")}</span>
              <span class="milestone-time">Ret ${escapeHtml(r.return_time)}</span>
              <span class="milestone-temp">End</span>
            </div>
          </div>`);

        const rows = r.records
          .map(
            (rec) => `
            <tr>
              <td><strong>${escapeHtml(rec.clinic)}</strong></td>
              <td>${escapeHtml(rec.vaccine)}</td>
              <td>${escapeHtml(rec.path.join(" → "))}</td>
              <td>${escapeHtml(rec.arrival)}</td>
              <td>${rec.waiting.toFixed(0)}m</td>
              <td>${escapeHtml(rec.start)}–${escapeHtml(rec.finish)}</td>
              <td>${rec.temperature_before.toFixed(1)} → ${rec.temperature_after.toFixed(1)} °C</td>
              <td>${rec.exposure.toFixed(1)}m</td>
              <td><span class="badge ${rec.lateness > 0 ? "badge-danger" : "badge-ok"}">${rec.lateness > 0 ? "✕ LATE" : "✓ ON TIME"}</span></td>
            </tr>`
          )
          .join("");

        const gaCost = r.ga_cost === null ? "INF" : r.ga_cost.toFixed(2);
        const hcCost = r.hc_cost === null ? "INF" : r.hc_cost.toFixed(2);

        return `
          <div class="route-card">
            <div class="route-card-head">
              <div>
                <div class="route-title">
                  <span class="route-swatch" style="background:${color}"></span>
                  <span>${escapeHtml(r.vehicle)} (${escapeHtml(r.carrier)}): ${escapeHtml([state.payload.depot, ...r.route, state.payload.depot].join(" → "))}</span>
                </div>
                <div class="route-meta">
                  Full path: ${escapeHtml(r.full_path.join(" → "))} · Return: ${escapeHtml(r.return_time)} · Hold: ${escapeHtml(r.hold)} min
                </div>
              </div>
              <div class="route-bench">
                <span class="bench-box">GA Cost: <strong>${gaCost}</strong> (${(r.ga_time * 1000).toFixed(1)} ms)</span>
                <span class="bench-box">HC Cost: <strong>${hcCost}</strong> (${(r.hc_time * 1000).toFixed(2)} ms)</span>
              </div>
            </div>
            <div class="milestone-strip" aria-label="Chain of custody timeline for ${escapeHtml(r.vehicle)}">
              ${milestones.join("")}
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Clinic</th>
                    <th>Vaccine</th>
                    <th>Road Path</th>
                    <th>Arrival</th>
                    <th>Wait</th>
                    <th>Service</th>
                    <th>Temp (In → Out)</th>
                    <th>Exposure</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>${rows || `<tr><td colspan="9" class="empty-cell">Route could not reach assigned clinics.</td></tr>`}</tbody>
              </table>
            </div>
          </div>`;
      })
      .join("");
  }

  const allFindings = [...plan.findings];
  if (!allFindings.length) {
    el("findings-container").innerHTML = `<div class="finding-item finding-ok"><span>✓</span><span>No rule-based warnings. All simulated deliveries meet temperature, expiry, hold-time, and time-window constraints.</span></div>`;
  } else {
    el("findings-container").innerHTML = allFindings
      .map((msg) => `<div class="finding-item finding-warn"><span>⚠</span><span>${escapeHtml(msg)}</span></div>`)
      .join("");
  }

  renderCompareTable(data.search_comparison || []);
  renderNetworkMap(plan);

  el("btn-download-report").disabled = false;
  el("btn-replan").disabled = false;
  el("btn-reset-disruptions").disabled = false;
}

function renderCompareTable(results) {
  if (!results.length) {
    el("compare-tbody").innerHTML = `<tr><td colspan="6" class="empty-cell">No pathfinding results.</td></tr>`;
    return;
  }
  el("compare-tbody").innerHTML = results
    .map(
      (r) => `
      <tr>
        <td><strong>${escapeHtml(r.algorithm)}</strong></td>
        <td>${r.path ? escapeHtml(r.path.join(" → ")) : "No path found"}</td>
        <td>${r.time === null ? "--" : `${r.time.toFixed(1)} min`}</td>
        <td>${r.distance === null ? "--" : `${r.distance.toFixed(2)} km`}</td>
        <td>${r.expanded}</td>
        <td>${(r.seconds * 1000).toFixed(3)} ms</td>
      </tr>`
    )
    .join("");
}

/* ---- API ACTIONS ---- */
async function loadDummyData() {
  try {
    setStatus("Loading dummy data...", "busy");
    showError("");
    const res = await apiJson("/api/dummy-data");
    state.payload = res.data;
    state.disruptionHistory = [];
    renderDisruptionLog();
    resetResultsView('Click <strong>Run Plan</strong> to compute routes.');
    renderAllInputs();
    setStatus("Dummy data loaded", "ok");
  } catch (err) {
    showError(err.message);
    setStatus("Error", "err");
  }
}

function newBlankSetup() {
  showError("");
  state.disruptionHistory = [];
  renderDisruptionLog();
  state.payload = {
    depot: "Depot1",
    date: "2026-12-15",
    depot_coords: [0, 0],
    vaccines: [
      {
        name: "VaccineA",
        min_temp: 2,
        max_temp: 8,
        carrier: "refrigerated",
        stock: 200,
        expiry: "2027-06-01"
      }
    ],
    clinics: [
      {
        name: "Clinic1",
        x: 5,
        y: 3,
        vaccine: "VaccineA",
        open: "09:00",
        close: "12:00",
        priority: "high",
        demand: 100,
        service: 10
      }
    ],
    vehicles: [
      {
        name: "Van1",
        capacity: 300,
        carrier: "refrigerated",
        departure: "08:00",
        temperature: 4,
        warming: 0.03,
        cooling: 0.01,
        opening_rise: 0.5,
        hold: 180,
        available: true
      }
    ],
    junctions: [],
    roads: [
      {
        from: "Depot1",
        to: "Clinic1",
        time: 15,
        distance: 6,
        two_way: true,
        blocked: false,
        traffic: 1.0
      }
    ]
  };
  resetResultsView("Edit the setup in Delivery Setup and click <strong>Run Plan</strong>.");
  renderAllInputs();
  switchView("setup");
  setStatus("Blank setup ready", "idle");
}

async function runPlan() {
  try {
    normalizeReferences();
    setStatus("Optimizing plan...", "busy");
    showError("");
    const res = await apiJson("/api/plan", {
      method: "POST",
      body: JSON.stringify({
        payload: state.payload,
        compare_start: el("compare-start").value,
        compare_goal: el("compare-goal").value
      })
    });
    renderResults(res);
    setStatus("Plan ready", "ok");
  } catch (err) {
    resetResultsView("Fix the input/constraint error above and click <strong>Run Plan</strong>.");
    renderNetworkMap(null);
    showError(err.message);
    setStatus("Planning failed", "err");
  }
}

async function applyDisruptionAndReplan() {
  try {
    normalizeReferences();
    setStatus("Replanning...", "busy");
    showError("");
    const type = el("disruption-type").value;
    const disruption = { type };
    if (type === "road_closure") {
      disruption.from = el("disruption-from").value;
      disruption.to = el("disruption-to").value;
    } else if (type === "traffic") {
      disruption.from = el("disruption-from").value;
      disruption.to = el("disruption-to").value;
      const rawFactor = el("disruption-factor").value.trim();
      disruption.factor = rawFactor === "" ? "" : Number(rawFactor);
    } else if (type === "breakdown") {
      disruption.vehicle_index = Number(el("disruption-vehicle").value);
    }

    const res = await apiJson("/api/replan", {
      method: "POST",
      body: JSON.stringify({
        payload: state.payload,
        disruption,
        compare_start: el("compare-start").value,
        compare_goal: el("compare-goal").value
      })
    });

    state.payload = res.updated_payload;
    state.disruptionHistory.push(res.disruption_message);
    renderDisruptionLog();
    renderAllInputs();
    renderResults(res);
    setStatus("Revised plan ready", "ok");
  } catch (err) {
    showError(err.message);
    setStatus("Replan failed", "err");
  }
}

async function clearDisruptions() {
  for (const r of state.payload.roads) {
    r.blocked = false;
    r.traffic = 1.0;
  }
  for (const v of state.payload.vehicles) {
    v.available = true;
  }
  state.disruptionHistory = [];
  renderDisruptionLog();
  renderAllInputs();
  await runPlan();
}

async function runCompareSearch() {
  try {
    normalizeReferences();
    showError("");
    const res = await apiJson("/api/compare-search", {
      method: "POST",
      body: JSON.stringify({
        payload: state.payload,
        start: el("compare-start").value,
        goal: el("compare-goal").value
      })
    });
    renderCompareTable(res.results);
  } catch (err) {
    showError(err.message);
  }
}

async function downloadReport() {
  try {
    normalizeReferences();
    const res = await apiJson("/api/report", {
      method: "POST",
      body: JSON.stringify({ payload: state.payload })
    });
    const blob = new Blob([res.report], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = state.disruptionHistory.length ? "coldchain_revised_report.txt" : "coldchain_report.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    showError(err.message);
  }
}

/* ---- EVENT BINDING ---- */
function bindEvents() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.querySelectorAll(".tab").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      tabBtn.classList.add("active");
      tabBtn.setAttribute("aria-selected", "true");
      el(`tab-${tabBtn.dataset.tab}`).classList.add("active");
    });
  });

  el("temp-vehicle-select").addEventListener("change", (e) => {
    state.selectedTempVehicle = e.target.value;
    const routes = state.lastResult && state.lastResult.plan ? state.lastResult.plan.routes : [];
    const active = routes.find((r) => r.vehicle === state.selectedTempVehicle) || null;
    renderTemperatureChart(active);
  });

  el("fleet-telemetry-tbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-inspect-vehicle]");
    if (!btn) return;
    const vName = btn.dataset.inspectVehicle;
    state.selectedTempVehicle = vName;
    el("temp-vehicle-select").value = vName;
    const routes = state.lastResult && state.lastResult.plan ? state.lastResult.plan.routes : [];
    const active = routes.find((r) => r.vehicle === vName) || null;
    renderTemperatureChart(active);
    el("temp-chart").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  el("depot-name").addEventListener("input", (e) => {
    const oldDepot = state.payload.depot.trim();
    const newDepot = e.target.value;
    state.payload.depot = newDepot;
    renameLocationReferences(oldDepot, newDepot.trim());
    updateMetaChip();
    renderNetwork();
    syncLocationSelectors();
    renderNetworkMap(state.lastResult ? state.lastResult.plan : null);
  });

  el("plan-date").addEventListener("input", (e) => {
    state.payload.date = e.target.value;
    updateMetaChip();
  });

  el("depot-x").addEventListener("input", (e) => {
    const val = e.target.value.trim();
    state.payload.depot_coords[0] = val === "" ? "" : Number(val);
    renderNetworkMap(state.lastResult ? state.lastResult.plan : null);
  });

  el("depot-y").addEventListener("input", (e) => {
    const val = e.target.value.trim();
    state.payload.depot_coords[1] = val === "" ? "" : Number(val);
    renderNetworkMap(state.lastResult ? state.lastResult.plan : null);
  });

  for (const tabId of ["tab-vaccines", "tab-clinics", "tab-vehicles", "tab-network"]) {
    el(tabId).addEventListener("input", handleListInput);
    el(tabId).addEventListener("change", handleListInput);
  }

  document.querySelector(".panel-inputs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove]");
    if (!btn) return;
    const group = btn.dataset.remove;
    const index = Number(btn.dataset.index);
    const removed = state.payload[group].splice(index, 1)[0];

    if ((group === "clinics" || group === "junctions") && removed && removed.name) {
      const removedName = removed.name.trim();
      state.payload.roads = state.payload.roads.filter(
        (r) => r.from !== removedName && r.to !== removedName
      );
    }

    renderAllInputs();
  });

  el("btn-add-vaccine").addEventListener("click", () => {
    state.payload.vaccines.push({
      name: `Vaccine${state.payload.vaccines.length + 1}`,
      min_temp: 2,
      max_temp: 8,
      carrier: "refrigerated",
      stock: 500,
      expiry: "2027-06-01"
    });
    renderAllInputs();
  });

  el("btn-add-clinic").addEventListener("click", () => {
    const defaultVaccine = state.payload.vaccines[0]?.name || "";
    state.payload.clinics.push({
      name: `Clinic${state.payload.clinics.length + 1}`,
      x: 5,
      y: 5,
      vaccine: defaultVaccine,
      open: "09:00",
      close: "12:00",
      priority: "medium",
      demand: 100,
      service: 10
    });
    renderAllInputs();
  });

  el("btn-add-vehicle").addEventListener("click", () => {
    state.payload.vehicles.push({
      name: `Truck${state.payload.vehicles.length + 1}`,
      capacity: 400,
      carrier: "refrigerated",
      departure: "08:00",
      temperature: 4,
      warming: 0.03,
      cooling: 0.01,
      opening_rise: 0.5,
      hold: 240,
      available: true
    });
    renderAllInputs();
  });

  el("btn-add-junction").addEventListener("click", () => {
    state.payload.junctions.push({
      name: `Hub${state.payload.junctions.length + 1}`,
      x: 1,
      y: 1
    });
    renderAllInputs();
  });

  el("btn-add-road").addEventListener("click", () => {
    const locs = allLocationNames();
    state.payload.roads.push({
      from: locs[0] || "",
      to: locs[1] || locs[0] || "",
      time: 10,
      distance: 4,
      two_way: true,
      blocked: false,
      traffic: 1.0
    });
    renderAllInputs();
  });

  el("disruption-type").addEventListener("change", (e) => {
    const val = e.target.value;
    el("disruption-road-fields").classList.toggle("hidden", val === "breakdown");
    el("disruption-traffic-field").classList.toggle("hidden", val !== "traffic");
    el("disruption-vehicle-field").classList.toggle("hidden", val !== "breakdown");
  });

  el("btn-load-dummy").addEventListener("click", loadDummyData);
  el("btn-clear-setup").addEventListener("click", newBlankSetup);
  el("btn-run-plan").addEventListener("click", runPlan);
  el("btn-replan").addEventListener("click", applyDisruptionAndReplan);
  el("btn-reset-disruptions").addEventListener("click", clearDisruptions);
  el("btn-compare").addEventListener("click", runCompareSearch);
  el("btn-download-report").addEventListener("click", downloadReport);

  // Landing page <-> App Shell navigation
  el("btn-landing-launch")?.addEventListener("click", () => openApp("tower", true));
  el("btn-landing-nav-cta")?.addEventListener("click", () => openApp("tower", true));
  el("btn-landing-nav-tower")?.addEventListener("click", () => openApp("tower", true));
  el("btn-landing-nav-lab")?.addEventListener("click", () => openApp("lab", true));
  el("btn-landing-custom")?.addEventListener("click", () => openApp("setup", false));
  el("btn-back-overview")?.addEventListener("click", showLanding);
  el("btn-brand-overview")?.addEventListener("click", showLanding);
}

function handleListInput(e) {
  const card = e.target.closest("[data-group]");
  if (!card) return;
  const group = card.dataset.group;
  const index = Number(card.dataset.index);
  const field = e.target.dataset.field;
  if (!field) return;

  const item = state.payload[group][index];
  const oldValue = item[field];

  if (e.target.type === "checkbox") {
    item[field] = e.target.checked;
  } else if (e.target.type === "number") {
    const raw = e.target.value.trim();
    item[field] = raw === "" ? "" : Number(raw);
  } else {
    item[field] = e.target.value;
  }

  if (field === "name") {
    const oldName = String(oldValue || "").trim();
    const newName = String(item.name || "").trim();
    if (group === "vaccines") {
      renameVaccineReferences(oldName, newName);
      renderClinics();
    } else if (group === "clinics" || group === "junctions") {
      renameLocationReferences(oldName, newName);
      renderNetwork();
    }
  }

  // Update the card header title without stealing focus from the current input.
  const headTitle = card.querySelector(".item-card-head span");
  if (headTitle) {
    if (group === "vaccines") headTitle.textContent = `Vaccine ${index + 1}: ${item.name || "Unnamed"}`;
    if (group === "clinics") headTitle.textContent = `Clinic ${index + 1}: ${item.name || "Unnamed"}`;
    if (group === "vehicles") headTitle.textContent = `Vehicle ${index + 1}: ${item.name || "Unnamed"}`;
    if (group === "junctions") headTitle.textContent = `Junction: ${item.name || "Unnamed"}`;
    if (group === "roads") headTitle.textContent = roadTitleText(item, index);
  }

  syncLocationSelectors();
  renderNetworkMap(state.lastResult ? state.lastResult.plan : null);
}

bindEvents();
renderTemperatureChart(null);
loadDummyData();
