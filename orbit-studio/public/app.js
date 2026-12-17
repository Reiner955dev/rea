const $ = selector => document.querySelector(selector);
const state = { tools: [], skills: [], selected: null, busy: false, projects: loadProjects() };

function loadProjects() {
  try { return JSON.parse(localStorage.getItem("orbit.projects.v1") || "[]"); }
  catch { return []; }
}
function saveProjects() {
  try { localStorage.setItem("orbit.projects.v1", JSON.stringify(state.projects)); }
  catch { toast("No se pudo guardar el proyecto en este dispositivo."); }
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 3200);
}

const API_TOKEN_KEY = "orbit.api.token";

async function apiFetch(url, options = {}) {
  const send = () => {
    const headers = new Headers(options.headers || {});
    const token = localStorage.getItem(API_TOKEN_KEY);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(url, { ...options, headers, cache: options.cache || "no-store" });
  };

  let response = await send();
  if (response.status !== 401) return response;

  showSettings();
  setConnection(false, "Falta configurar el token de acceso");
  return response;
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
  if (name === "projects") { loadSkills(); loadTools(); renderProjects(); }
}

async function health() {
  try {
    const response = await apiFetch("/api/health", { cache: "no-store" });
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
    const response = await apiFetch("/api/skills");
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
    const response = await apiFetch("/api/tools");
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
    const response = await apiFetch("/api/tools/call", {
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


function renderProjects() {
  const list = $("#projects-list");
  const total = $("#project-total");
  if (!list || !total) return;
  total.textContent = `${state.projects.length} proyecto${state.projects.length === 1 ? "" : "s"}`;
  list.replaceChildren();
  if (!state.projects.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Todavía no hay proyectos. Describe tu primera aplicación arriba.";
    list.append(empty);
    return;
  }
  for (const project of state.projects) {
    const card = document.createElement("article");
    card.className = "project-card";
    const heading = document.createElement("h3");
    heading.textContent = project.name;
    const date = document.createElement("small");
    date.textContent = new Date(project.createdAt).toLocaleString();
    const description = document.createElement("p");
    description.textContent = project.prompt;
    const status = document.createElement("span");
    status.className = "pill";
    status.textContent = "Plan preparado · REA";
    const open = document.createElement("button");
    open.className = "subtle-button";
    open.textContent = "Ver análisis";
    open.addEventListener("click", () => analyzeProject(project));
    card.append(heading, date, description, status, open);
    list.append(card);
  }
}
function analyzeProject(project) {
  const words = (project.name + " " + project.prompt).toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/).filter(word => word.length > 2);
  const matches = state.tools.map(tool => {
    const haystack = (tool.name + " " + (tool.description || "")).toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const score = words.reduce((sum, word) => sum + (haystack.includes(word) ? 1 : 0), 0);
    return { tool, score };
  }).filter(item => item.score > 0).sort((a,b) => b.score-a.score).slice(0,8);
  const panel = $("#project-analysis");
  panel.hidden = false;
  panel.replaceChildren();
  const title = document.createElement("h2");
  title.textContent = "Análisis de capacidades REA";
  const intro = document.createElement("p");
  intro.textContent = state.tools.length
    ? "Estas son las herramientas reales del catálogo REA cuyas descripciones coinciden con tu solicitud. Selecciona una para revisar sus argumentos antes de ejecutarla."
    : "No se pudo obtener el catálogo de herramientas REA. Comprueba la conexión e inténtalo de nuevo.";
  panel.append(title,intro);
  if (!matches.length && state.tools.length) {
    const none = document.createElement("p");
    none.textContent = "No encontré una coincidencia clara en los nombres o descripciones de las herramientas disponibles. Revisa las skills REA y el catálogo MCP.";
    panel.append(none);
  }
  for (const item of matches) {
    const row = document.createElement("div");
    row.className = "project-tool-match";
    const info = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = item.tool.name;
    const desc = document.createElement("p");
    desc.textContent = item.tool.description || "Sin descripción publicada.";
    info.append(name,desc);
    const action = document.createElement("button");
    action.className = "subtle-button";
    action.textContent = "Revisar herramienta";
    action.addEventListener("click", () => {
      showView("tools");
      selectTool(item.tool);
      $("#tool-result").textContent = "Herramienta seleccionada desde el proyecto. Completa y verifica los argumentos antes de ejecutarla.";
    });
    row.append(info,action);
    panel.append(row);
  }
  const note = document.createElement("p");
  note.className = "project-disclaimer";
  note.textContent = "Nota: este análisis local relaciona palabras de tu descripción con las herramientas publicadas por REA; no es una respuesta generada por un modelo ni significa que la aplicación ya esté construida o compilada.";
  panel.append(note);
  $("#project-rea-status").textContent = state.tools.length ? `REA · ${state.tools.length} herramientas` : "REA no disponible";
}
async function createProject() {
  const name = $("#project-name").value.trim();
  const prompt = $("#project-prompt").value.trim();
  if (!name || !prompt) { toast("Escribe un nombre y describe la aplicación."); return; }
  const project = { id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), name, prompt, createdAt: new Date().toISOString() };
  state.projects.unshift(project);
  saveProjects();
  renderProjects();
  $("#project-rea-status").textContent = "Consultando REA…";
  await Promise.allSettled([loadSkills(),loadTools()]);
  analyzeProject(project);
  toast("Proyecto creado. Revisa las capacidades REA encontradas.");
}
const promptInput = $("#project-prompt");
if (promptInput) {
  promptInput.addEventListener("input", () => { $("#prompt-count").textContent = `${promptInput.value.length} / 6000`; });
  $("#create-project").addEventListener("click", createProject);
  renderProjects();
}

document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => showView(button.dataset.view)));
document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => showView(button.dataset.go)));
$("#refresh-tools").addEventListener("click", loadTools);
function showSettings() {
  $("#api-token").value = localStorage.getItem(API_TOKEN_KEY) || "";
  $("#connection-test").textContent = "Guarda el token y pulsa «Verificar conexión».";
  $("#settings-backdrop").hidden = false;
}
function hideSettings() { $("#settings-backdrop").hidden = true; }
async function verifyConnection() {
  const token = $("#api-token").value.trim();
  if (!token) {
    $("#connection-test").textContent = "Falta el token de Render.";
    return;
  }
  $("#connection-test").textContent = "Comprobando autenticación y motor REA…";
  const headers = { Authorization: `Bearer ${token}` };
  try {
    const response = await fetch("/api/health", { headers, cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      $("#connection-test").textContent = "Token rechazado (HTTP 401). Revisa ORBIT_API_TOKEN en Render.";
      return;
    }
    if (response.status === 503) {
      $("#connection-test").textContent = `Token aceptado; servidor accesible, pero REA no inició: ${data.error || "error MCP"}`;
      setConnection(false, "Servidor accesible · REA con error");
      return;
    }
    if (!response.ok || !data.engine) throw new Error(data.error || `HTTP ${response.status}`);
    if (data.engine.connected) {
      $("#connection-test").textContent = `Conexión correcta: servidor y REA activos · ${data.engine.toolCount} herramientas MCP.`;
      setConnection(true, `REA conectado · ${data.engine.toolCount} herramientas`);
    } else {
      $("#connection-test").textContent = `Token aceptado; servidor activo, pero REA no está conectado: ${data.engine.error || "sin detalles"}`;
      setConnection(false, "Servidor accesible · REA desconectado");
    }
  } catch (error) {
    $("#connection-test").textContent = `No se pudo verificar: ${error.message}`;
    setConnection(false, "No se pudo verificar la conexión");
  }
}
$("#reconfigure").addEventListener("click", () => {
  if (window.OrbitNative?.reconfigure) { window.OrbitNative.reconfigure(); return; }
  showSettings();
});
$("#settings-close").addEventListener("click", hideSettings);
$("#settings-backdrop").addEventListener("click", event => {
  if (event.target.id === "settings-backdrop") hideSettings();
});
$("#save-settings").addEventListener("click", async () => {
  const token = $("#api-token").value.trim();
  if (!token) { toast("Pega primero el token de Render."); return; }
  localStorage.setItem(API_TOKEN_KEY, token);
  $("#connection-test").textContent = "Configuración guardada en este navegador. Verificando…";
  await verifyConnection();
  if (!$("#connection-test").textContent.includes("rechazado") && !$("#connection-test").textContent.includes("No se pudo verificar")) {
    await health();
    if ($("#view-tools").classList.contains("active")) await loadTools();
    if ($("#view-projects").classList.contains("active")) await Promise.all([loadSkills(), loadTools()]);
  }
});
$("#test-connection").addEventListener("click", verifyConnection);
$("#clear-settings").addEventListener("click", () => {
  localStorage.removeItem(API_TOKEN_KEY);
  $("#api-token").value = "";
  $("#connection-test").textContent = "Token eliminado de este navegador.";
  setConnection(false, "Token eliminado");
});
$("#run-tool").addEventListener("click", runSelectedTool);
health();
