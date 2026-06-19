# Aprende Fácil — Constelación 3D de Aprendizaje

**CC451 — Interacción Humano Computadora | Laboratorio 06**

Aprende Fácil es una aplicación educativa experimental que utiliza una constelación 3D como navegación principal. El rediseño organiza el aprendizaje en tres etapas:

```text
Diagnostica → Refuerza → Demuestra
```

La interfaz está construida con Three.js y se complementa con un backend Express, persistencia SQLite y un servicio de IA que mantiene las claves y llamadas al proveedor fuera del navegador.

> El proyecto se encuentra en desarrollo incremental. La infraestructura de escena 3D, navegación de tres nodos, Gemini mediante backend y persistencia de sesiones ya está implementada. El flujo pedagógico completo de Diagnostica, Refuerza y Demuestra continúa desarrollándose por fases.

## Características actuales

- Constelación 3D creada con **Three.js**.
- Tres nodos principales con disposición horizontal:
  - **Diagnostica** — ámbar.
  - **Refuerza** — azul.
  - **Demuestra** — verde.
- Selección de nodos mediante mouse y alternativa DOM navegable por teclado.
- `<dialog>` accesible con cierre mediante `Escape` y restauración del foco.
- Escena 3D aislada en `js/scene/constellation.js`.
- Backend local con **Node.js**, **Express** y **SQLite**.
- Integración de Gemini exclusivamente mediante el backend.
- Fallback local cuando Gemini no está configurado o el proveedor falla.
- Migraciones SQLite aditivas mediante `PRAGMA user_version`.
- Sesiones de aprendizaje independientes para un mismo estudiante.
- Persistencia preparada para etapas, dominio por subtema, evaluaciones y flashcards.
- Conservación de las tablas y datos del prototipo anterior.

## Estado funcional

| Área | Estado |
|---|---|
| Escena Three.js y navegación de tres nodos | Implementada |
| Dialog accesible provisional | Implementado |
| Gemini mediante backend | Implementado |
| Fallback local de IA | Implementado |
| Migraciones y sesiones SQLite | Implementadas |
| Diagnostica completa | Pendiente |
| Puntos débiles dinámicos | Pendiente |
| Refuerza completo | Pendiente |
| Demuestra completo | Pendiente |
| Integración final de chat y voz en los dialogs | Pendiente |

El estado detallado de cada fase se mantiene en `docs/REDESIGN_PLAN.md`.

## Arquitectura

```text
Navegador
├── index.html
├── css/styles.css
├── js/main.js
├── js/data.js
├── js/llm-client.js
└── js/scene/constellation.js
        │
        │ HTTP / JSON
        ▼
Backend Express — http://localhost:3001
├── backend/server.js
├── backend/db.js
├── backend/services/gemini.js
├── backend/repositories/sessions.js
└── backend/migrations/001_structured_sessions.sql
        │
        ▼
SQLite
└── backend/aprende_facil.sqlite
```

El frontend se sirve por HTTP en el puerto `5500`. El backend se ejecuta por separado en el puerto `3001` y publica rutas bajo `/api`.

## Tecnologías

### Frontend

- HTML5.
- CSS3.
- JavaScript con módulos ES.
- Three.js.
- PDF.js.
- Web Speech API para funciones compatibles con el navegador.

### Backend

- Node.js 24.
- Express 5.
- SQLite mediante `better-sqlite3`.
- `dotenv` para variables de entorno.
- `cors` para comunicación local entre frontend y backend.

### Versiones probadas

```text
Node.js          24.17.0
npm              11.13.0
better-sqlite3   12.10.0
```

El repositorio incluye `.nvmrc` con la versión principal:

```text
24
```

## Requisitos

Instala antes de ejecutar el proyecto:

- Git.
- Node.js **24.x**.
- npm, incluido con Node.js.
- Python 3, utilizado para servir el frontend localmente.
- Un navegador moderno.

Chrome o Edge ofrecen normalmente mejor compatibilidad con reconocimiento de voz. Firefox puede ejecutar la aplicación, pero algunas capacidades de dictado dependen del navegador.

## Obtener el proyecto

Reemplaza `URL_DEL_REPOSITORIO` por la URL real del repositorio:

```bash
git clone URL_DEL_REPOSITORIO
cd ihc-aprende-facil
```

Si el proyecto ya existe localmente:

```bash
cd ruta/al/proyecto/ihc-aprende-facil
git pull
```

## Configuración del backend

### Instalar dependencias

Desde la raíz del repositorio:

```bash
npm --prefix backend ci
```

Se recomienda `npm ci` porque el repositorio contiene `backend/package-lock.json` y así se instalan exactamente las versiones registradas.

### Variables de entorno

Crea un archivo privado `backend/.env` tomando como base el ejemplo:

#### Ubuntu

```bash
cp backend/.env.example backend/.env
```

#### Windows PowerShell

```powershell
Copy-Item backend\.env.example backend\.env
```

Contenido principal:

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=
APRENDE_FACIL_DB_PATH=
```

- `GEMINI_API_KEY`: clave privada de Gemini. Es opcional durante el desarrollo.
- `GEMINI_MODEL`: modelo configurado en el backend.
- `APRENDE_FACIL_DB_PATH`: ruta opcional para utilizar otra base SQLite, especialmente en pruebas.

Si `GEMINI_API_KEY` está vacía, la aplicación utiliza un fallback local controlado.

> Nunca escribas una clave en `index.html`, JavaScript del frontend, `localStorage`, logs, SQLite o archivos versionados. `backend/.env` no debe subirse a Git.

---

# Ejecución en Ubuntu

## 1. Instalar herramientas del sistema

```bash
sudo apt update
sudo apt install -y git curl python3 build-essential
```

Para administrar Node 24 se recomienda NVM:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.5/install.sh | bash
source ~/.bashrc
```

Desde la raíz del proyecto:

```bash
nvm install 24
nvm use
```

Verifica:

```bash
node -v
npm -v
which node
python3 --version
```

`node -v` debe comenzar con `v24` y `which node` debe apuntar a una ruta dentro de `~/.nvm/`.

## 2. Instalar las dependencias

```bash
cd ~/Descargas/ihc-aprende-facil
nvm use
npm --prefix backend ci
```

## 3. Preparar el entorno

```bash
cp backend/.env.example backend/.env
nano backend/.env
```

La clave de Gemini es opcional. Guarda con `Ctrl+O`, confirma con `Enter` y sal con `Ctrl+X`.

## 4. Levantar el backend

En la primera terminal:

```bash
cd ~/Descargas/ihc-aprende-facil
nvm use
npm --prefix backend run dev
```

Salida esperada:

```text
Backend Aprende Fácil activo en http://localhost:3001
```

Mantén esta terminal abierta.

## 5. Comprobar el backend

En una segunda terminal:

```bash
curl -i http://localhost:3001/api/ai/status
```

Sin clave configurada se espera una respuesta similar a:

```json
{"ok":true,"configured":false}
```

También puede comprobarse un endpoint existente:

```bash
curl -i http://localhost:3001/api/voice-profiles
```

## 6. Levantar el frontend

En una tercera terminal:

```bash
cd ~/Descargas/ihc-aprende-facil
python3 -m http.server 5500 --bind 127.0.0.1
```

Abre:

```text
http://127.0.0.1:5500
```

Usa `http`, no `https`.

## 7. Detener los servidores

En cada terminal activa presiona:

```text
Ctrl+C
```

---

# Ejecución en Windows 11

## 1. Instalar programas

Instala:

1. **Git for Windows**.
2. **Node.js 24 LTS** desde el instalador oficial, o NVM for Windows.
3. **Python 3**.
4. Chrome o Edge.
5. Visual Studio Code, opcional.

Durante la instalación de Python selecciona:

```text
Add python.exe to PATH
```

Verifica en PowerShell:

```powershell
git --version
node -v
npm -v
py --version
```

La versión de Node debe comenzar con `v24`.

### Alternativa con NVM for Windows

Después de instalar NVM for Windows:

```powershell
nvm install 24.17.0
nvm use 24.17.0
node -v
```

NVM for Windows no siempre interpreta `.nvmrc` automáticamente; usa `nvm use 24.17.0` cuando sea necesario.

## 2. Clonar y entrar al proyecto

```powershell
git clone URL_DEL_REPOSITORIO
cd ihc-aprende-facil
```

## 3. Instalar dependencias

```powershell
npm --prefix backend ci
```

## 4. Crear el archivo de entorno

```powershell
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

La clave de Gemini es opcional. No confirmes `backend/.env` en Git.

## 5. Levantar el backend

En la primera ventana de PowerShell:

```powershell
cd ruta\al\proyecto\ihc-aprende-facil
npm --prefix backend run dev
```

Salida esperada:

```text
Backend Aprende Fácil activo en http://localhost:3001
```

## 6. Comprobar el backend

En una segunda ventana de PowerShell:

```powershell
Invoke-RestMethod http://localhost:3001/api/ai/status
```

O utilizando curl real:

```powershell
curl.exe -i http://localhost:3001/api/voice-profiles
```

## 7. Levantar el frontend

En una tercera ventana de PowerShell:

```powershell
cd ruta\al\proyecto\ihc-aprende-facil
py -m http.server 5500 --bind 127.0.0.1
```

Si `py` no está disponible:

```powershell
python -m http.server 5500 --bind 127.0.0.1
```

Abre:

```text
http://127.0.0.1:5500
```

## 8. Detener los servidores

Presiona `Ctrl+C` en las terminales donde se ejecutan Node y Python.

---

## Base de datos y migraciones

La base predeterminada se crea en:

```text
backend/aprende_facil.sqlite
```

No debe versionarse en Git.

Las migraciones son aditivas y se controlan mediante:

```sql
PRAGMA user_version;
```

La primera migración estructurada crea soporte para:

- sesiones de aprendizaje;
- progreso por etapa;
- dominio por subtema;
- intentos de evaluación;
- preguntas y respuestas;
- flashcards;
- revisiones de flashcards.

Para pruebas aisladas puede usarse otra base.

### Ubuntu

```bash
APRENDE_FACIL_DB_PATH=/tmp/aprende-facil-test.sqlite npm --prefix backend run dev
```

### Windows PowerShell

```powershell
$env:APRENDE_FACIL_DB_PATH="$env:TEMP\aprende-facil-test.sqlite"
npm --prefix backend run dev
```

Al terminar una prueba en PowerShell:

```powershell
Remove-Item Env:APRENDE_FACIL_DB_PATH
```

## API principal

### IA

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/ai/status` | Indica si Gemini está configurado. |
| POST | `/api/ai/generate` | Genera texto mediante Gemini o fallback local. |

Ejemplo:

```bash
curl -X POST http://localhost:3001/api/ai/generate \
  -H "Content-Type: application/json" \
  -d '{"message":"Explica brevemente qué es la accesibilidad web."}'
```

### Sesiones

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/sessions` | Crea una sesión de aprendizaje. |
| GET | `/api/sessions/:sessionId` | Consulta una sesión. |
| PATCH | `/api/sessions/:sessionId` | Actualiza el estado estructurado permitido. |
| DELETE | `/api/sessions/:sessionId/progress` | Reinicia el progreso de una sesión sin eliminar otras. |

### Compatibilidad con el prototipo anterior

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/progress/:studentId` | Consulta progreso legado. |
| POST | `/api/progress/:studentId` | Guarda progreso legado. |
| GET | `/api/voice-profiles` | Devuelve perfiles de voz. |
| POST | `/api/tts` | Solicita síntesis de voz al backend. |

## Estructura del repositorio

```text
ihc-aprende-facil/
├── .nvmrc
├── AGENTS.md
├── README.md
├── index.html
├── css/
│   └── styles.css
├── js/
│   ├── data.js
│   ├── llm-client.js
│   ├── main.js
│   └── scene/
│       └── constellation.js
├── docs/
│   └── REDESIGN_PLAN.md
└── backend/
    ├── .env.example
    ├── db.js
    ├── package.json
    ├── package-lock.json
    ├── schema.sql
    ├── server.js
    ├── migrations/
    │   └── 001_structured_sessions.sql
    ├── repositories/
    │   └── sessions.js
    └── services/
        └── gemini.js
```

Los directorios `backend/node_modules/`, los archivos `.env` y las bases SQLite se generan localmente y no deben confirmarse.

## Seguridad

- La clave de Gemini sólo debe existir en `backend/.env`.
- El frontend no debe llamar directamente a los servidores de Gemini.
- No almacenar claves en `localStorage` ni `sessionStorage`.
- No imprimir secretos en la terminal, logs o respuestas HTTP.
- No subir archivos `.env`, SQLite, cachés de audio o `node_modules`.
- `backend/.env.example` debe contener únicamente nombres de variables y valores vacíos o seguros.

## Validaciones de desarrollo

### Backend

```bash
node --check backend/server.js
node --check backend/db.js
node --check backend/services/gemini.js
node --check backend/repositories/sessions.js
```

### Frontend

```bash
node --input-type=module --check < js/main.js
node --input-type=module --check < js/data.js
node --input-type=module --check < js/llm-client.js
node --input-type=module --check < js/scene/constellation.js
```

### Git

```bash
git status --short
git diff --check
git --no-pager diff --stat
```

No uses `git add .` de forma automática. Revisa y añade únicamente los archivos correspondientes a la fase implementada.

## Problemas frecuentes

### `better-sqlite3` no admite la versión de Node

Comprueba:

```bash
node -v
```

El proyecto requiere Node 24.x. En Ubuntu:

```bash
nvm use
rm -rf backend/node_modules
npm --prefix backend ci
```

En Windows selecciona Node 24 y reinstala dependencias:

```powershell
Remove-Item -Recurse -Force backend\node_modules
npm --prefix backend ci
```

### `Cannot find package 'express'`

```bash
npm --prefix backend ci
```

### `Failed to connect to localhost port 3001`

El backend no está activo. Inícialo:

```bash
npm --prefix backend run dev
```

### `Cannot GET /` en el puerto 3001

El backend no publica una página en `/`. Esta respuesta no implica que Express haya fallado. Prueba una ruta real:

```text
http://localhost:3001/api/ai/status
```

### `Cannot GET /api/health`

Actualmente no existe una ruta `/api/health`. Utiliza `/api/ai/status` o `/api/voice-profiles`.

### Respuesta `304` del servidor Python

`304 Not Modified` significa que el navegador reutilizó un recurso almacenado en caché. No es un error.

### El frontend abre pero la IA no responde

Comprueba que ambos procesos estén activos:

```text
Frontend: http://127.0.0.1:5500
Backend:  http://localhost:3001
```

Después consulta:

```bash
curl -i http://localhost:3001/api/ai/status
```

### Error compilando `better-sqlite3` en Ubuntu

```bash
sudo apt install -y build-essential python3
rm -rf backend/node_modules
npm --prefix backend ci
```

### Error compilando `better-sqlite3` en Windows 11

Node 24 suele descargar un binario precompilado. Si la instalación falla, instala **Visual Studio Build Tools 2022** con la carga de trabajo **Desktop development with C++**, abre una terminal nueva y ejecuta:

```powershell
Remove-Item -Recurse -Force backend\node_modules
npm --prefix backend ci
```

### Puerto ocupado

#### Ubuntu

```bash
ss -ltnp | grep ':3001\|:5500'
```

#### Windows PowerShell

```powershell
Get-NetTCPConnection -LocalPort 3001,5500 -ErrorAction SilentlyContinue
```

## Flujo de desarrollo por fases

El rediseño se implementa en fases pequeñas y comprobables. Cada fase debe finalizar con:

1. Validaciones.
2. Revisión del diff.
3. Prueba manual relevante.
4. Commit específico.
5. Árbol de trabajo limpio antes de la siguiente fase.

Consulta `AGENTS.md` y `docs/REDESIGN_PLAN.md` antes de iniciar una tarea con Codex.

## Diseño en Figma

[Prototipo de Aprende Fácil en Figma](https://www.figma.com/design/zF6fiMKpdjCsF3Wj7RTFZV/proyecto-de-ihc?node-id=98-48&t=5kSstqriQlQlm46X-1)

## Licencia

Consulta el archivo `LICENSE` incluido en el repositorio.
