# Orbit Studio

Interfaz local de Orbit Studio para operar el motor REA mediante su servidor MCP. Se mantiene en una rama separada para no modificar la rama principal del motor.

## Requisitos

- Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`.
- Dependencias del repositorio REA instaladas.
- Runtime compilado de REA (`dist/mcp/main.js`).

## Preparar y ejecutar

Desde la raíz del repositorio:

```bash
npm ci
npm run build:cached
cd orbit-studio
npm run check
npm start
```

Abre `http://127.0.0.1:4173`.

La interfaz inicia el proceso local `node scripts/rea.mjs mcp` cuando se consulta el catálogo de herramientas. El backend implementa una conexión MCP por stdio, consulta `tools/list` y permite ejecutar `tools/call` para herramientas que el servidor realmente publique.

## Seguridad y límites actuales

- El servidor escucha en `127.0.0.1` por defecto; no está expuesto a Internet.
- No existe endpoint para ejecutar comandos arbitrarios del sistema.
- Las llamadas se limitan a herramientas anunciadas por REA.
- No se guardan claves ni datos en la interfaz.
- Los perfiles de agente son categorías de trabajo, no modelos de lenguaje autónomos.
- La conversación con un LLM, editor de archivos, administración de proyectos y compilación Gradle todavía no están integrados.
- No se afirma que el sistema compile APKs hasta implementar y verificar esa etapa.

## Licencia

El motor REA mantiene su licencia MIT y avisos originales. Orbit Studio es una interfaz adicional dentro del fork; consulta también los avisos y licencias del repositorio.
