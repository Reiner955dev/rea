import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const host = process.env.ORBIT_HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4173);
const staticFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/native-config.js", ["native-config.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/orbit-logo.svg", ["orbit-logo.svg", "image/svg+xml"]],
]);

class ReaMcpBridge {
  child = null;
  ready = false;
  nextId = 1;
  buffer = "";
  pending = new Map();
  tools = [];
  startup = null;
  lastError = null;

  async connect() {
    if (this.ready && this.child && this.child.exitCode === null) return;
    if (this.startup) return this.startup;
    this.startup = this.start().finally(() => { this.startup = null; });
    return this.startup;
  }

  async start() {
    const entry = path.join(repoRoot, "scripts", "rea.mjs");
    this.child = spawn(process.execPath, [entry, "mcp"], {
      cwd: repoRoot,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1" },
    });
    this.buffer = "";
    this.ready = false;
    this.lastError = null;

    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", chunk => this.onStdout(chunk));
    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", chunk => {
      this.lastError = (this.lastError || "") + chunk.slice(-1200);
      this.lastError = this.lastError.slice(-3000);
    });
    this.child.on("error", error => this.failAll(error));
    this.child.on("close", code => {
      this.ready = false;
      this.failAll(new Error(`El proceso REA terminó (código ${code}). ${this.lastError || ""}`));
      this.child = null;
    });

    try {
      const init = await this.request("initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "orbit-studio", version: "0.1.0" },
      }, 20000);
      if (!init?.protocolVersion) throw new Error("REA no devolvió una respuesta MCP válida.");
      this.notify("notifications/initialized", {});
      const result = await this.request("tools/list", {}, 20000);
      this.tools = Array.isArray(result?.tools) ? result.tools : [];
      this.ready = true;
      return this.tools;
    } catch (error) {
      this.lastError = error.message;
      this.stop();
      throw error;
    }
  }

  onStdout(chunk) {
    this.buffer += chunk;
    let newline;
    while ((newline = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (!line) continue;
      try {
        const message = JSON.parse(line);
        if (message.id === undefined) continue;
        const waiter = this.pending.get(message.id);
        if (!waiter) continue;
        this.pending.delete(message.id);
        clearTimeout(waiter.timer);
        if (message.error) waiter.reject(new Error(message.error.message || "Error MCP"));
        else waiter.resolve(message.result);
      } catch {
        this.lastError = "REA devolvió una línea que no se pudo interpretar como JSON-RPC.";
      }
    }
  }

  request(method, params = {}, timeoutMs = 30000) {
    if (!this.child || this.child.exitCode !== null) {
      return Promise.reject(new Error("El proceso REA no está disponible."));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Tiempo de espera agotado en ${method}.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n", error => {
        if (error) {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }

  notify(method, params = {}) {
    if (this.child && this.child.exitCode === null) {
      this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
    }
  }

  failAll(error) {
    for (const [id, waiter] of this.pending) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
      this.pending.delete(id);
    }
  }

  async listTools() {
    await this.connect();
    const result = await this.request("tools/list", {});
    this.tools = Array.isArray(result?.tools) ? result.tools : [];
    return this.tools;
  }

  async callTool(name, args) {
    await this.connect();
    if (!this.tools.some(tool => tool.name === name)) throw new Error("Herramienta REA desconocida.");
    return this.request("tools/call", { name, arguments: args }, 120000);
  }

  stop() {
    this.ready = false;
    if (this.child && this.child.exitCode === null) this.child.kill();
    this.child = null;
  }

  status() {
    return {
      connected: this.ready && Boolean(this.child) && this.child.exitCode === null,
      toolCount: this.tools.length,
      error: this.ready ? null : this.lastError,
    };
  }
}

const bridge = new ReaMcpBridge();

function sendJson(response, status, data) {
  response.writeHead(status, {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "Authorization, Content-Type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error("La solicitud supera el límite permitido.");
  }
  return body ? JSON.parse(body) : {};
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || "/", `http://${host}:${port}`);

  if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
    response.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "Authorization, Content-Type", "access-control-allow-methods": "GET, POST, OPTIONS" });
    return response.end();
  }
  if (request.method === "GET" && url.pathname === "/healthz") {
    return sendJson(response, 200, { status: "ok", app: "Orbit Studio" });
  }
  const apiToken = process.env.ORBIT_API_TOKEN;
  if (url.pathname.startsWith("/api/") && apiToken && request.headers.authorization !== `Bearer ${apiToken}`) {
    return sendJson(response, 401, { error: "Token de acceso ausente o incorrecto." });
  }

  if (request.method === "GET" && url.pathname === "/api/health") {
    try {
      // La comprobación inicial valida también el motor MCP, no solo el servidor HTTP.
      await bridge.connect();
      return sendJson(response, 200, {
        app: "Orbit Studio",
        version: "0.1.0",
        engine: bridge.status(),
        runtime: process.version,
      });
    } catch (error) {
      return sendJson(response, 503, {
        app: "Orbit Studio",
        error: error.message,
        engine: bridge.status(),
        runtime: process.version,
      });
    }
  }

  if (request.method === "GET" && url.pathname === "/api/skills") {
    try {
      const root = path.join(repoRoot, ".agents", "skills");
      const entries = await readdir(root, { withFileTypes: true });
      const skills = await Promise.all(entries.filter(entry => entry.isDirectory()).map(async entry => {
        try {
          const source = await readFile(path.join(root, entry.name, "SKILL.md"), "utf8");
          const name = source.match(/^name:\s*(.+)$/m)?.[1]?.trim() || entry.name;
          const description = source.match(/^description:\s*(.+)$/m)?.[1]?.trim() || "Skill disponible en el repositorio REA.";
          return { name, description };
        } catch {
          return null;
        }
      }));
      return sendJson(response, 200, { skills: skills.filter(Boolean) });
    } catch (error) {
      return sendJson(response, 500, { error: `No se pudo leer el catálogo de skills REA: ${error.message}` });
    }
  }

  if (request.method === "GET" && url.pathname === "/api/tools") {
    try {
      const tools = await bridge.listTools();
      return sendJson(response, 200, { tools, engine: bridge.status() });
    } catch (error) {
      return sendJson(response, 503, { error: error.message, engine: bridge.status() });
    }
  }

  if (request.method === "POST" && url.pathname === "/api/tools/call") {
    try {
      const body = await readJson(request);
      if (typeof body.name !== "string" || !body.name.trim()) {
        return sendJson(response, 400, { error: "Falta el nombre de la herramienta." });
      }
      if (!body.arguments || typeof body.arguments !== "object" || Array.isArray(body.arguments)) {
        return sendJson(response, 400, { error: "Los argumentos deben ser un objeto JSON." });
      }
      const result = await bridge.callTool(body.name, body.arguments);
      return sendJson(response, 200, { result });
    } catch (error) {
      return sendJson(response, 400, { error: error.message });
    }
  }

  if (request.method === "GET" && staticFiles.has(url.pathname)) {
    const [filename, contentType] = staticFiles.get(url.pathname);
    try {
      const content = await readFile(path.join(here, "public", filename));
      response.writeHead(200, {
        "content-type": contentType,
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:",
        "cache-control": "no-cache",
      });
      return response.end(content);
    } catch {
      return sendJson(response, 500, { error: "No se pudo cargar la interfaz." });
    }
  }

  return sendJson(response, 404, { error: "Ruta no encontrada." });
});

server.listen(port, host, () => {
  process.stdout.write(`Orbit Studio disponible en http://${host}:${port}\n`);
  process.stdout.write("El motor REA se inicializa al verificar la conexión de Orbit Studio.\n");
});

function shutdown() {
  bridge.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 3000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
