# Orbit Studio + REA en Android

Orbit Studio es la interfaz de control. REA es el motor MCP que publica las herramientas reales. En esta configuración el motor se ejecuta localmente en Android mediante Termux; no se necesita Render ni un token remoto.

## Requisitos en Android

- Android con Termux instalado desde F-Droid o el repositorio oficial de Termux.
- Espacio libre y conexión a Internet para descargar dependencias.
- La compilación de REA requiere Node.js compatible (el proyecto declara Node `^22.23.4 || ^24.22.1 || >=26.12.1`).

## Preparar REA en Termux

Abre Termux y ejecuta:

```sh
pkg update && pkg upgrade
pkg install git nodejs-lts python clang make pkg-config
git clone --branch orbit-studio https://github.com/Reiner955dev/rea.git
cd rea
npm ci
npm run build:termux
npm run compile:termux
```

Si `npm run compile:termux` no existe en la versión de la rama o una dependencia nativa no compila en tu dispositivo, detente y comparte el error exacto; no sustituyas el motor por respuestas simuladas.

## Iniciar el conector local

Desde la carpeta raíz del repositorio:

```sh
ORBIT_HOST=127.0.0.1 PORT=4173 node orbit-studio/server.mjs
```

Mantén Termux abierto mientras uses Orbit Studio. El conector solo escucha en el propio dispositivo. La app comprueba `/api/health` y exige que el motor MCP REA esté conectado antes de abrir el panel.

## Conectar la app Android

La app usa por defecto `http://127.0.0.1:4173`. Inicia primero el comando anterior en Termux y luego abre Orbit Studio. No se requiere URL de Render ni token para el modo local.

## Crear APK

El workflow **Orbit Studio Android APK** compila el APK de depuración cuando se actualiza `orbit-studio/**` en la rama `orbit-studio`. El artefacto se descarga desde la ejecución de GitHub Actions; no es una publicación de GitHub Releases.

## GitHub Pages

GitHub Pages puede servir la interfaz estática, pero no puede ejecutar el proceso REA. Para usar el motor desde Android, el conector local de Termux debe estar iniciado. La app Android empaqueta la misma interfaz y se conecta al conector local.

## Límites verificados

- La interfaz consulta las herramientas anunciadas por el servidor MCP REA.
- Las llamadas MCP se envían al motor real; no se presentan respuestas inventadas.
- Crear un proyecto todavía no equivale a generar y compilar una aplicación completa.
- El APK no contiene el motor REA: el motor se instala y ejecuta en Termux.
