const $ = selector => document.querySelector(selector);
const state = { tools: [], skills: [], selected: null, busy: false };

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 3200);
}

function setConnection(connected, message) {
  $("#side-dot").classList.toggle("ok", connected);
  $("#top-dot").classList.toggle("ok", connected);
  $("#side-status").textContent = connected ? "Conectado" : "Sin conectar";
  $("#top-status").textContent = message;
  $("#engine-state").textContent = connected ? "Conectado" : "Desconectado";
  $("#engine-detail").textContent = connected ? "Servidor MCP activo" : "Motor no disponible";
  $("#agent-engine-badge").textContent = connected ? "Conectado" : "No conectado";
}

function showView(name) {
  document.querySelectorAll(".page").forEach(page => page.classList.toggle("active", page.id === `view-${name}`));
  document.querySelectorAll(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.view === name));
  const labels = { overview: "Panel principal", agents: "Agentes REA", tools: "Herramientas MCP", projects: "Proyectos" };
  $("#page-name").textContent = labels[name] || "Orbit Studio";
  if (name === "tools") loadTools();
  if (name === "agents") loadSkills();
}

async function health() {
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) throw new Error("Token incorrecto o ausente. Pulsa el botón de configuración para revisarlo.");
      throw new Error(data.error || `El servidor respondió con error HTTP ${response.status}.`);
    }
    const connected = Boolean(data.engine?.connected);
    setConnection(connected, connected
      ? `REA conectado · ${data.engine.toolCount || 0} herramientas`
      : "Servidor accesible, pero REA no inició");
    $("#tool-count").textContent = data.engine?.toolCount ?? "—";
    if (data.engine?.error) $("#engine-detail").textContent = data.engine.error.slice(0, 120);
    if (!connected && data.engine?.error) toast(data.engine.error);
  } catch (error) {
    setConnection(false, error.message || "No se pudo contactar el servidor.");
    $("#engine-detail").textContent = error.message || "Comprueba la conexión.";
    toast(error.message || "No se pudo conectar con Orbit Studio.");
  }
}

function renderTools() {
  const list = $("#tools-list");
  $("#tool-count").textContent = state.tools.length;
  if (!state.tools.length) {
    list.innerHTML = '<div class="empty-state">REA no publicó herramientas en esta conexión.</div>';
    return;
  }
  list.replaceChildren();
  for (const tool of state.tools) {
    const button = document.createElement("button");
    button.className = "tool-entry" + (state.selected?.name === tool.name ? " selected" : "");
    const title = document.createElement("strong");
    title.textContent = tool.name;
    const desc = document.createElement("small");
    desc.textContent = tool.description || "Sin descripción";
    button.append(title, desc);
    button.addEventListener("click", () => selectTool(tool));
    list.append(button);
  }
}

function selectTool(tool) {
  state.selected = tool;
  $("#selected-tool-title").textContent = tool.name;
  $("#selected-tool-description").textContent = tool.description || "Esta herramienta no incluye descripción.";
  $("#tool-args").value = JSON.stringify(tool.inputSchema?.properties ? Object.fromEntries(
    Object.entries(tool.inputSchema.properties).filter(([, value]) => value.default !== undefined).map(([key, value]) => [key, value.default])
  ) : {}, null, 2);
  $("#run-tool").disabled = false;
  $("#tool-result").textContent = "Listo para ejecutar. Revisa los argumentos antes de continuar.";
  renderTools();
}

async function loadSkills() {
  const grid = $("#skills-grid");
  if (!grid) return;
  grid.innerHTML = '<div class="empty-state">Leyendo skills reales del repositorio REA…</div>';
  try {
    const response = await fetch("/api/skills");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo leer el catálogo de skills.");
    state.skills = data.skills || [];
    grid.replaceChildren();
    for (const skill of state.skills) {
      const card = document.createElement("article");
      card.className = "agent-card";
      const icon = document.createElement("span");
      icon.className = "agent-icon purple";
      icon.textContent = "✳";
      const title = document.createElement("h3");
      title.textContent = skill.name;
      const description = document.createElement("p");
      description.textContent = skill.description;
      const label = document.createElement("span");
      label.className = "capability";
      label.textContent = "Skill REA real";
      card.append(icon, title, description, label);
      grid.append(card);
    }
    if (!state.skills.length) grid.textContent = "No se encontraron archivos SKILL.md.";
  } catch (error) {
    grid.textContent = error.message;
  }
}

async function loadTools() {
  $("#tools-list").innerHTML = '<div class="empty-state">Conectando con el servidor MCP REA…</div>';
  try {
    const response = await fetch("/api/tools");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo conectar con REA.");
    state.tools = data.tools || [];
    setConnection(true, "Motor REA conectado");
    renderTools();
  } catch (error) {
    state.tools = [];
    renderTools();
    setConnection(false, "Error de conexión REA");
    $("#tools-list").innerHTML = "";
    const errorBox = document.createElement("div");
    errorBox.className = "empty-state";
    errorBox.textContent = error.message + " Comprueba que REA esté compilado con npm run build:cached en la raíz del repositorio.";
    $("#tools-list").append(errorBox);
    toast("No se pudo conectar con el motor REA.");
  }
}

async function runSelectedTool() {
  if (!state.selected || state.busy) return;
  let args;
  try { args = JSON.parse($("#tool-args").value || "{}"); }
  catch { toast("Los argumentos no son JSON válido."); return; }
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    toast("Los argumentos deben ser un objeto JSON.");
    return;
  }
  state.busy = true;
  $("#run-tool").disabled = true;
  $("#run-tool").textContent = "Ejecutando…";
  $("#tool-result").textContent = "La herramienta está trabajando…";
  try {
    const response = await fetch("/api/tools/call", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: state.selected.name, arguments: args }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "La herramienta falló.");
    $("#tool-result").textContent = JSON.stringify(data.result, null, 2);
    toast("La herramienta REA terminó.");
  } catch (error) {
    $("#tool-result").textContent = error.message;
    toast("La ejecución no se completó.");
  } finally {
    state.busy = false;
    $("#run-tool").disabled = !state.selected;
    $("#run-tool").innerHTML = 'Ejecutar herramienta <span>→</span>';
  }
}

document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => showView(button.dataset.view)));
document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => showView(button.dataset.go)));
$("#refresh-tools").addEventListener("click", loadTools);
$("#reconfigure").addEventListener("click", () => {
  if (window.OrbitNative?.reconfigure) window.OrbitNative.reconfigure();
  else toast("La configuración del servidor se cambia desde la aplicación Android.");
});
$("#run-tool").addEventListener("click", runSelectedTool);
health();
