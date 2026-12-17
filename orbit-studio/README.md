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
npm run compile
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
- El backend no guarda credenciales; la app Android almacena la URL y el token localmente en las preferencias privadas del dispositivo.
- Los perfiles de agente son categorías de trabajo, no modelos de lenguaje autónomos.
- La conversación con un LLM, editor de archivos, administración de proyectos y compilación Gradle todavía no están integrados.

## Licencia

El motor REA mantiene su licencia MIT y avisos originales. Orbit Studio es una interfaz adicional dentro del fork; consulta también los avisos y licencias del repositorio.

## Aplicación Android

El proyecto Android está en `android/`. GitHub Actions compila un APK de depuración y lo publica como artefacto de la ejecución del workflow `Orbit Studio Android APK`.

La app Android es un cliente WebView local que carga la interfaz incluida y se conecta al backend REA por HTTPS. En el primer inicio solicita la URL HTTPS del backend y el token `ORBIT_API_TOKEN`. No se debe publicar el token ni compartir el APK con el token incorporado.

## Backend remoto

El archivo `render.yaml` define un servicio Node para el backend REA. Para desplegarlo, importa el Blueprint desde Render usando esta rama. Render genera `ORBIT_API_TOKEN`; consulta ese valor en la configuración privada del servicio y escríbelo en la app Android. El backend exige Bearer token en las rutas `/api/*` cuando esa variable está configurada. No uses HTTP público ni elimines la autenticación.

La compilación APK no incluye un motor REA autónomo dentro de Android: las herramientas reales se ejecutan en el backend Node conectado. El APK no será plenamente operativo hasta desplegar ese backend y configurar URL/token en el primer inicio.
