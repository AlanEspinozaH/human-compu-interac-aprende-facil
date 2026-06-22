# Instalación, configuración y pruebas de Aprende Fácil

## 1. Propósito

Este documento describe cómo preparar, configurar, ejecutar y comprobar **Aprende Fácil** en:

* Ubuntu;
* Windows 11;
* un entorno local de desarrollo.

También documenta:

* variables de entorno;
* frontend y backend;
* persistencia SQLite;
* migraciones;
* pruebas automatizadas;
* pruebas manuales;
* problemas frecuentes.

La arquitectura general se describe en `ARCHITECTURE.md`. Las decisiones de interacción, usabilidad, accesibilidad y voz se describen en `IHC.md`.

---

## 2. Componentes que deben ejecutarse

Aprende Fácil utiliza dos procesos locales independientes:

```text
Frontend estático
http://127.0.0.1:5500
        │
        │ HTTP / JSON
        ▼
Backend Express
http://localhost:3001
        │
        ▼
SQLite + Gemini opcional
```

El frontend se sirve mediante Python.

El backend se ejecuta mediante Node.js desde el directorio `backend/`.

No existe un `package.json` en la raíz del repositorio. Por ello, desde la raíz debe utilizarse:

```bash
npm --prefix backend run dev
```

No debe utilizarse:

```bash
npm run dev
```

desde la raíz, porque npm no encontrará el archivo `package.json`.

---

## 3. Requisitos

### 3.1. Requisitos generales

* Git.
* Node.js 24.x.
* npm.
* Python 3.
* Navegador moderno.
* Acceso a terminal.
* Clave de Gemini para trabajar con temas arbitrarios.

### 3.2. Versiones de referencia

```text
Node.js          24.x
npm              11.x
better-sqlite3   12.x
```

El repositorio contiene:

```text
.nvmrc
```

con la versión principal de Node recomendada.

### 3.3. Navegadores

Recomendados:

* Google Chrome;
* Microsoft Edge.

Firefox permite usar la interfaz general, pero el reconocimiento de voz puede no estar disponible o comportarse de forma diferente.

La síntesis mediante Web Speech API depende de las voces instaladas en el sistema operativo y el navegador.

---

## 4. Obtener el repositorio

```bash
git clone URL_DEL_REPOSITORIO
cd ihc-aprende-facil
```

En un repositorio ya clonado:

```bash
git pull
```

Antes de ejecutar cambios, comprueba la rama:

```bash
git branch --show-current
git status --short
```

---

# 5. Instalación en Ubuntu

## 5.1. Instalar herramientas básicas

```bash
sudo apt update
sudo apt install -y git curl python3 build-essential
```

`build-essential` es útil si `better-sqlite3` necesita compilar componentes nativos.

## 5.2. Instalar NVM

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.5/install.sh | bash
source ~/.bashrc
```

Comprueba:

```bash
nvm --version
```

## 5.3. Instalar Node.js

Desde la raíz del repositorio:

```bash
nvm install
nvm use
```

Si NVM no interpreta `.nvmrc`:

```bash
nvm install 24
nvm use 24
```

Verifica:

```bash
node -v
npm -v
which node
```

La versión de Node debe comenzar con:

```text
v24
```

## 5.4. Instalar dependencias

```bash
npm --prefix backend ci
```

Se recomienda `npm ci` porque utiliza las versiones registradas en `backend/package-lock.json`.

Si se necesita reconstruir completamente la instalación:

```bash
rm -rf backend/node_modules
npm --prefix backend ci
```

---

# 6. Instalación en Windows 11

## 6.1. Programas necesarios

Instala:

1. Git for Windows.
2. Node.js 24 o NVM for Windows.
3. Python 3.
4. Chrome o Edge.
5. Visual Studio Code, opcional.

Durante la instalación de Python activa:

```text
Add Python to PATH
```

## 6.2. Verificar herramientas

En PowerShell:

```powershell
git --version
node -v
npm -v
py --version
```

Si `py` no está disponible:

```powershell
python --version
```

## 6.3. Uso de NVM for Windows

```powershell
nvm install 24.17.0
nvm use 24.17.0
node -v
```

NVM for Windows puede no leer `.nvmrc` automáticamente.

## 6.4. Instalar dependencias

Desde la raíz del repositorio:

```powershell
npm --prefix backend ci
```

Si la instalación de `better-sqlite3` falla, instala Visual Studio Build Tools 2022 con:

```text
Desktop development with C++
```

Luego:

```powershell
Remove-Item -Recurse -Force backend\node_modules
npm --prefix backend ci
```

---

# 7. Configuración

## 7.1. Crear el archivo privado

Ubuntu:

```bash
cp backend/.env.example backend/.env
```

Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
```

## 7.2. Variables principales

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash-lite
APRENDE_FACIL_DB_PATH=
```

### `GEMINI_API_KEY`

Clave privada utilizada por el backend para acceder a Gemini.

No debe escribirse en:

* `index.html`;
* archivos de `js/`;
* `localStorage`;
* SQLite;
* documentación pública;
* commits;
* capturas de pantalla.

### `GEMINI_MODEL`

Modelo utilizado por el servicio.

Valor de referencia:

```dotenv
GEMINI_MODEL=gemini-2.5-flash-lite
```

El modelo puede cambiar según disponibilidad y permisos de la cuenta.

### `APRENDE_FACIL_DB_PATH`

Ruta opcional para utilizar una base SQLite diferente.

Ejemplo Ubuntu:

```dotenv
APRENDE_FACIL_DB_PATH=/tmp/aprende-facil.sqlite
```

Ejemplo Windows:

```dotenv
APRENDE_FACIL_DB_PATH=C:\Temp\aprende-facil.sqlite
```

Si permanece vacío, se utiliza:

```text
backend/aprende_facil.sqlite
```

## 7.3. Configuración TTS

La lectura mediante navegador no requiere clave.

La integración con ElevenLabs es opcional y debe utilizar únicamente variables privadas definidas en el backend.

Los nombres exactos de las variables deben coincidir con la implementación actual de `backend/server.js` o del servicio TTS.

Nunca se deben versionar valores reales de:

* API keys;
* identificadores privados de voz;
* tokens;
* secretos del proveedor.

---

# 8. Ejecución en Ubuntu

## 8.1. Backend

Primera terminal:

```bash
cd ~/Descargas/ihc-aprende-facil
nvm use
npm --prefix backend run dev
```

Salida esperada:

```text
Backend Aprende Fácil activo en http://localhost:3001
```

## 8.2. Verificar backend

Segunda terminal:

```bash
curl -i http://localhost:3001/api/ai/status
```

Con Gemini configurado:

```json
{"ok":true,"configured":true}
```

Sin clave:

```json
{"ok":true,"configured":false}
```

## 8.3. Frontend

Tercera terminal:

```bash
cd ~/Descargas/ihc-aprende-facil
python3 -m http.server 5500 --bind 127.0.0.1
```

Abrir:

```text
http://127.0.0.1:5500
```

## 8.4. Detener procesos

En cada terminal:

```text
Ctrl+C
```

---

# 9. Ejecución en Windows 11

## 9.1. Backend

Primera ventana de PowerShell:

```powershell
cd C:\ruta\al\repositorio\ihc-aprende-facil
npm --prefix backend run dev
```

## 9.2. Verificación

Segunda ventana:

```powershell
Invoke-RestMethod http://localhost:3001/api/ai/status
```

También puede utilizarse:

```powershell
curl.exe -i http://localhost:3001/api/ai/status
```

## 9.3. Frontend

Tercera ventana:

```powershell
cd C:\ruta\al\repositorio\ihc-aprende-facil
py -m http.server 5500 --bind 127.0.0.1
```

Alternativa:

```powershell
python -m http.server 5500 --bind 127.0.0.1
```

Abrir:

```text
http://127.0.0.1:5500
```

---

# 10. Base de datos

## 10.1. Base predeterminada

```text
backend/aprende_facil.sqlite
```

La base se crea automáticamente al iniciar el backend.

No debe añadirse a Git.

## 10.2. Uso de una base temporal

Ubuntu:

```bash
APRENDE_FACIL_DB_PATH=/tmp/aprende-facil-test.sqlite \
npm --prefix backend run dev
```

Windows PowerShell:

```powershell
$env:APRENDE_FACIL_DB_PATH="$env:TEMP\aprende-facil-test.sqlite"
npm --prefix backend run dev
```

Al terminar:

```powershell
Remove-Item Env:APRENDE_FACIL_DB_PATH
```

## 10.3. Copia de seguridad

Ubuntu:

```bash
cp backend/aprende_facil.sqlite \
  "/tmp/aprende-facil-backup-$(date +%Y%m%d-%H%M%S).sqlite"
```

Windows PowerShell:

```powershell
Copy-Item backend\aprende_facil.sqlite `
  "$env:TEMP\aprende-facil-backup.sqlite"
```

## 10.4. Migraciones

El backend utiliza:

```sql
PRAGMA user_version;
```

Las migraciones se ejecutan automáticamente al abrir la base.

No se debe:

* editar una migración ya aplicada para reparar una base;
* ejecutar `ALTER TABLE` manualmente sobre la base real sin respaldo;
* borrar la base para ocultar un problema de esquema.

Las reparaciones deben añadirse como una versión nueva.

---

# 11. Validación de sintaxis

## 11.1. Backend

```bash
node --check backend/server.js
node --check backend/db.js
node --check backend/services/gemini.js
node --check backend/services/diagnostic.js
node --check backend/services/reinforcement.js
node --check backend/services/assessment.js
node --check backend/services/tutor.js
```

## 11.2. Frontend

```bash
node --input-type=module --check < js/main.js
node --input-type=module --check < js/data.js
node --input-type=module --check < js/llm-client.js
node --input-type=module --check < js/state/store.js
node --input-type=module --check < js/scene/constellation.js
```

## 11.3. Espacios y conflictos

```bash
git diff --check
```

No debe aparecer salida.

Un mensaje como:

```text
trailing whitespace
```

indica espacios innecesarios al final de una línea.

---

# 12. Pruebas automatizadas

Desde la raíz:

```bash
node --test backend/tests/*.test.js
```

Resultado esperado:

```text
tests 22
pass 22
fail 0
```

La cantidad puede crecer cuando se añadan nuevas pruebas.

## 12.1. Pruebas individuales

Migraciones y Refuerza:

```bash
node --test backend/tests/reinforcement-phase7a.test.js
```

Flashcards y práctica:

```bash
node --test backend/tests/reinforcement-phase7b.test.js
```

Evaluación:

```bash
node --test backend/tests/assessment-phase8a.test.js
```

Tutor:

```bash
node --test backend/tests/tutor-context.test.js
```

## 12.2. Qué comprueban las pruebas

La suite actual cubre, entre otros aspectos:

* migraciones;
* preservación de datos;
* creación de Refuerzo inicial;
* idempotencia;
* concurrencia;
* JSON generado por Gemini;
* fallback local;
* flashcards;
* ejercicios;
* persistencia;
* intentos de Demuestra;
* corrección en backend;
* Refuerzo Delta;
* soporte recomendado;
* reportes;
* restricciones del Tutor durante Demuestra.

---

# 13. Pruebas manuales principales

## 13.1. Restauración de sesión

1. Iniciar una ruta.
2. Avanzar en Diagnostica.
3. Recargar el navegador.
4. Comprobar que la sesión se recupera.

## 13.2. Diagnostica

1. Escribir un tema.
2. Confirmar entre dos y cuatro subtemas.
3. Responder cuatro preguntas.
4. Comprobar fortalezas y debilidades.
5. Verificar que Refuerza se desbloquea.

## 13.3. Refuerza

1. Generar contenido inicial.
2. Abrir teoría.
3. Revisar ejemplo.
4. Completar al menos cinco flashcards.
5. Completar dos ejercicios.
6. Verificar que Demuestra queda disponible.

## 13.4. Demuestra aprobado

1. Responder correctamente al menos cuatro preguntas.
2. Comprobar puntuación mayor o igual a 80 %.
3. Verificar estado `completed`.
4. Comprobar mensaje de finalización.
5. Confirmar que los intentos anteriores permanecen guardados.

## 13.5. Demuestra desaprobado

1. Obtener menos del 80 %.
2. Comprobar que el intento queda guardado.
3. Abrir Refuerzo Delta.
4. Completar la Tutoría de errores.
5. Volver a Demuestra.
6. Comprobar que se crea un intento nuevo.

## 13.6. Tercer fallo

1. Fallar tres intentos consecutivos.
2. Verificar `support_recommended`.
3. Comprobar que no existe redirección automática.
4. Probar:

   * pausar;
   * reanudar;
   * copiar resumen;
   * intentar nuevamente;
   * comenzar otro tema.

## 13.7. Tutor IA

1. Abrir el Tutor desde Diagnostica.
2. Realizar una pregunta.
3. Pulsar `Leer contenido`.
4. Confirmar que se lee la última respuesta del Tutor.
5. Abrir Tutor durante Demuestra.
6. Verificar que no revela respuestas correctas.

## 13.8. Accesibilidad

1. Navegar utilizando sólo `Tab`, `Shift+Tab`, `Enter` y `Escape`.
2. Comprobar visibilidad del foco.
3. Abrir y cerrar dialogs.
4. Verificar restauración del foco.
5. Activar reducción de movimiento en el sistema.
6. Comprobar que la interfaz sigue siendo utilizable sin depender del color.

---

# 14. Inspección de SQLite

Desde `backend/`:

```bash
node --input-type=module <<'NODE'
import Database from 'better-sqlite3';

const database = new Database('aprende_facil.sqlite', {
    readonly: true,
    fileMustExist: true
});

console.log(
    'user_version:',
    database.pragma('user_version', { simple: true })
);

console.table(database.pragma('foreign_key_check'));

database.close();
NODE
```

Resultado esperado:

* versión actual de esquema;
* ninguna fila en `foreign_key_check`.

---

# 15. Comprobaciones Git

```bash
git status --short
git diff --check
git diff --stat
```

Antes de confirmar:

```bash
git diff --cached --check
git diff --cached --stat
```

No se recomienda:

```bash
git add .
```

Añade únicamente los archivos relacionados con el cambio realizado.

Ejemplo:

```bash
git add \
  js/main.js \
  backend/services/gemini.js \
  backend/tests/archivo.test.js
```

---

# 16. Problemas frecuentes

## `npm run dev` no encuentra `package.json`

Causa:

```text
No existe package.json en la raíz.
```

Solución:

```bash
npm --prefix backend run dev
```

## Puerto 3001 ocupado

Ubuntu:

```bash
ss -ltnp | grep ':3001'
```

Windows:

```powershell
Get-NetTCPConnection -LocalPort 3001 -ErrorAction SilentlyContinue
```

## Puerto 5500 ocupado

Ubuntu:

```bash
ss -ltnp | grep ':5500'
```

Windows:

```powershell
Get-NetTCPConnection -LocalPort 5500 -ErrorAction SilentlyContinue
```

## `Cannot find package 'express'`

```bash
npm --prefix backend ci
```

## Error de `better-sqlite3`

Comprueba Node:

```bash
node -v
```

Reinstala:

```bash
rm -rf backend/node_modules
npm --prefix backend ci
```

## La IA aparece configurada pero falla

`configured: true` sólo confirma que existe una clave.

No garantiza:

* cuota;
* permisos;
* modelo válido;
* respuesta JSON correcta;
* ausencia de timeout.

Revisa la terminal del backend.

## La generación funciona después de varios intentos

Posibles causas:

* timeout;
* HTTP 429;
* HTTP 503;
* error temporal de red;
* JSON rechazado por el validador;
* respuesta incompleta.

No debe atribuirse automáticamente a SQLite.

## El frontend muestra archivos antiguos

Realiza una recarga forzada:

```text
Ctrl + Shift + R
```

En DevTools puede activarse temporalmente:

```text
Network → Disable cache
```

## `favicon.ico` devuelve 404

No afecta al funcionamiento principal.

Puede resolverse añadiendo un favicon o declarando uno en `index.html`.

---

# 17. Limpieza segura

Se pueden eliminar bases temporales:

```bash
rm -f /tmp/aprende-facil-*.sqlite
```

No elimines la base real sin respaldo:

```text
backend/aprende_facil.sqlite
```

Tampoco elimines migraciones ya aplicadas.

---

# 18. Criterio de entorno válido

Un entorno está correctamente configurado cuando:

* Node 24 está activo;
* `npm --prefix backend ci` termina correctamente;
* el backend inicia en el puerto 3001;
* `/api/ai/status` responde;
* el frontend carga en el puerto 5500;
* las migraciones terminan sin error;
* `foreign_key_check` está limpio;
* las pruebas automatizadas pasan;
* no existen secretos dentro de Git.
